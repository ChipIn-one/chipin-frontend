import { randomUUID } from 'node:crypto';
import { lstat, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { appEnvironmentNames, isAppEnvironment } from '../deployment-environments.mjs';
import {
    PIN_ORIGIN,
    PREVIEW_ENVIRONMENT,
    PREVIEW_VERSION_ORIGIN,
    RELEASE_OWNER,
    REPOSITORY,
    SLACK_USER_ID,
    MATRIX_PROFILES,
    TESTER_GUIDE_URL,
    assertConfiguration,
    assertFullSha,
    assertVersionId,
    buildChecklist,
    buildIssueBody,
    currentQaLogins,
    findQaIssue,
    formatInvalidationLine,
    formatMatrixLine,
    formatResultLine,
    hasGreenFrontendCiRun,
    isNearMissResult,
    isOwnerLogin,
    matrixRunUrl,
    parseMatrixResult,
    parseQaResult,
    renderMatrixBanner,
    renderMatrixChecks,
    renderMatrixTable,
    resultOutcome,
    slackCommitLink,
    slackIssueLink,
    slackLink,
    summarizeMatrix,
    validateDeployment,
    validatePreviewDeployment,
    verifyCi,
} from './core.mjs';
import {
    APP_PACKAGE_JSON,
    hasPackageFiles,
    mergePackageManifests,
    packageBuildChanges,
} from './ui-paths.mjs';

const API = 'https://api.github.com';
const REPO_PATH = `/repos/${REPOSITORY}`;
const AUTO_RUN_TITLE = 'QA prepare auto';
// How many recent master commits the zero-input resolver inspects before failing closed.
const RESOLVE_DEPTH = 20;
const API_HEADERS = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' };

export class GitHubApi {
    constructor(token, fetchImpl = fetch) {
        if (!token) throw new Error('GitHub token is required.');
        this.token = token;
        this.fetchImpl = fetchImpl;
    }

    request(path, { method = 'GET', body, allow404 = false } = {}) {
        return this.fetchImpl(`${API}${path}`, {
            method,
            headers: {
                ...API_HEADERS,
                Authorization: `Bearer ${this.token}`,
                ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
        }).then(response => {
            if (allow404 && response.status === 404) return null;
            if (!response.ok)
                throw new Error(`GitHub ${method} ${path} returned HTTP ${response.status}.`);
            return response.status === 204 ? null : response.json();
        });
    }

    list(path) {
        const collected = [];
        const separator = path.includes('?') ? '&' : '?';
        const next = page =>
            this.request(`${path}${separator}per_page=100&page=${page}`).then(batch => {
                if (!Array.isArray(batch)) throw new Error(`GitHub ${path} did not return a list.`);
                collected.push(...batch);
                return batch.length === 100 ? next(page + 1) : collected;
            });
        return next(1);
    }

    listObject(path, key) {
        const collected = [];
        const separator = path.includes('?') ? '&' : '?';
        const next = page =>
            this.request(`${path}${separator}per_page=100&page=${page}`).then(data => {
                if (!Array.isArray(data?.[key]) || !Number.isInteger(data.total_count))
                    throw new Error(`GitHub ${path} pagination is incomplete.`);
                collected.push(...data[key]);
                if (collected.length >= data.total_count) return collected;
                if (data[key].length !== 100)
                    throw new Error(
                        `GitHub ${path} returned only ${collected.length}/${data.total_count}.`,
                    );
                return next(page + 1);
            });
        return next(1);
    }

    // Raw file contents at a ref; null when the file does not exist there.
    raw(path) {
        return this.fetchImpl(`${API}${path}`, {
            headers: {
                ...API_HEADERS,
                Accept: 'application/vnd.github.raw+json',
                Authorization: `Bearer ${this.token}`,
            },
        }).then(response => {
            if (response.status === 404) return null;
            if (!response.ok)
                throw new Error(`GitHub GET ${path} returned HTTP ${response.status}.`);
            return response.text();
        });
    }

    graphql(query, variables) {
        return this.request('/graphql', { method: 'POST', body: { query, variables } }).then(
            data => {
                if (data.errors?.length)
                    throw new Error(`GitHub GraphQL returned ${data.errors.length} error(s).`);
                return data.data;
            },
        );
    }
}

export function assertAncestry(candidateToMaster, baselineToCandidate, candidateSha, baselineSha) {
    assertFullSha(candidateSha);
    assertFullSha(baselineSha, 'Production baseline SHA');
    if (!['ahead', 'identical'].includes(candidateToMaster?.status))
        throw new Error('Candidate is outside current master ancestry.');
    if (!['ahead', 'identical'].includes(baselineToCandidate?.status))
        throw new Error('Candidate does not contain the verified Production baseline.');
    return true;
}

function priorRunMayHaveStartedCreate(run) {
    if (run?.create_started === true) return true;
    if (run?.conclusion === 'success') return true;
    if (run?.status === 'in_progress' || run?.status === 'queued') return true;
    return false;
}

export function assertRetrySafe(runs, currentRunId, sha, existingIssue) {
    assertFullSha(sha);
    if (existingIssue) return true;
    if (!Number.isInteger(currentRunId) || currentRunId <= 0)
        throw new Error('Current GitHub run ID is required for create safety.');
    // A zero-input run's title carries no SHA. Treat it as same-SHA while it is still running, or when it
    // was dispatched on this SHA as master head (its usual resolution).
    const ambiguous = runs.some(
        run =>
            run.id !== currentRunId &&
            priorRunMayHaveStartedCreate(run) &&
            (run.display_title === `QA prepare ${sha}` ||
                (run.display_title === AUTO_RUN_TITLE &&
                    (run.head_sha === sha || run.status !== 'completed'))),
    );
    if (ambiguous) {
        throw new Error(
            'Earlier same-SHA QA preparation has ambiguous create outcome; locate its Issue/checkpoint manually before retrying.',
        );
    }
    return true;
}

export function chooseProductionBaseline(deployments, statusesFor) {
    const candidates = deployments.filter(
        item =>
            isAppEnvironment('Production', item.environment) &&
            item.creator?.login === 'vercel[bot]',
    );
    const next = index => {
        if (index >= candidates.length)
            throw new Error('No verified previous Production deployment exists.');
        const deployment = candidates[index];
        return statusesFor(deployment.id).then(statuses => {
            if (
                !Array.isArray(statuses) ||
                statuses.length === 0 ||
                statuses[0]?.state !== 'success'
            )
                return next(index + 1);
            const value = validateDeployment(deployment, statuses[0], 'Production');
            return value;
        });
    };
    return next(0);
}

// Handoff for a QA (slackId) or for the owner as QA (slackId null: nobody is mentioned). The QA Issue lists
// Issues without QA steps, so Slack does not repeat them.
// The browser matrix line, when the run has one, comes right after the headline.
export function formatHandoff({ slackId, issue, sha, url, fallbackNote = '', matrix = null }) {
    const headline = slackId
        ? `<@${slackId}> Релиз-кандидат ${slackCommitLink(sha)} — нужна проверка`
        : `Релиз-кандидат ${slackCommitLink(sha)} — проверяет владелец`;
    return [
        `${headline}${fallbackNote}`,
        ...(matrix ? [formatMatrixLine(matrix)] : []),
        slackLink(url, 'QA Build'),
        slackIssueLink(issue.html_url, issue.number),
        slackLink(TESTER_GUIDE_URL, 'QA Guide'),
    ].join('\n');
}

export function formatNoQaLine({ sha, url, fallbackNote = '', matrix = null }) {
    const matrixLine = matrix ? `\n${formatMatrixLine(matrix)}` : '';
    return `Релиз-кандидат ${slackCommitLink(sha)} — QA не нужен, UI не менялся${fallbackNote}${matrixLine}\n${slackLink(url, 'Build')}`;
}

// Slack is posted by the workflow step after the script, through the shared org action
// (ChipIn-one/.github automation/slack-notify-action); the script never holds the webhook. It returns the
// message text and the guidance printed as a warning when the delivery fails.
export const HANDOFF_FAILURE =
    'Slack delivery failed; retry the same SHA after checking webhook/channel.';
export const LINE_FAILURE = 'Slack delivery failed; check the webhook and channel.';

export function handoffMessage({ slackId, issue, sha, url, fallbackNote = '', matrix = null }) {
    return {
        text: formatHandoff({ slackId, issue, sha, url, fallbackNote, matrix }),
        failure: HANDOFF_FAILURE,
    };
}

const lineMessage = text => ({ text, failure: LINE_FAILURE });

// The result as printed to the public Actions log: the JSON never carries the Slack text, only whether a
// message will be posted. The text still reaches the log in the shared action's step header (its `with:`
// inputs and `env`), so `slackMasks` masks every Slack user ID it mentions before the text is written out.
export function loggedResult(result) {
    if (!result || typeof result !== 'object' || !('slack' in result))
        return JSON.stringify(result);
    return JSON.stringify({ ...result, slack: { post: Boolean(result.slack) } });
}

// `::add-mask::` lines for every `<@U…>` mention in the Slack text (the QA's ID in a handoff, the owner's mapped
// ID in a result or withdrawn line), matched with the same SLACK_USER_ID pattern the map validation uses.
export function slackMasks(slack) {
    if (!slack?.text) return '';
    const ids = [...String(slack.text).matchAll(/<@([^<>|\s]+)>/g)]
        .map(match => match[1])
        .filter(id => SLACK_USER_ID.test(id));
    return [...new Set(ids)].map(id => `::add-mask::${id}\n`).join('');
}

// Entry-script tail: masks first, then the redacted log line, then the step outputs for the Slack step and, for a
// ready QA Issue, its number (`qa_issue`, recorded with the app-preview pin by prepare-release-qa.yml).
export function emitResult(result, { write, output = null }) {
    write(slackMasks(result?.slack));
    write(`${loggedResult(result)}\n`);
    if (!output) return;
    output(slackOutputs(result?.slack));
    if (Number.isSafeInteger(result?.issueNumber) && result.issueNumber > 0)
        output(`qa_issue=${result.issueNumber}\n`);
}

// Step outputs for the Slack step: `slack_post`, and `slack_text` / `slack_failure` in heredoc form with a
// random delimiter. A result without a message (no `slack`) posts nothing.
export function slackOutputs(slack, delimiter = () => `ghadelimiter_${randomUUID()}`) {
    if (!slack) return 'slack_post=false\n';
    const block = (name, value) => {
        const end = delimiter();
        if (String(value).includes(end))
            throw new Error('The output value contains the delimiter.');
        return `${name}<<${end}\n${value}\n${end}\n`;
    };
    return `${block('slack_text', slack.text)}${block('slack_failure', slack.failure)}slack_post=true\n`;
}

// Workers version preview URLs are public (docs/architecture/workers-release-flow.md §5.2): no bypass secret.
export function probePublicPreview(url, fetchImpl = fetch) {
    return fetchImpl(url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
    })
        .then(response => {
            if (!response.ok || !/text\/html/i.test(response.headers.get('content-type') ?? '')) {
                throw new Error('Selected Preview URL is not publicly accessible as an HTML page.');
            }
            return true;
        })
        .catch(() => {
            throw new Error('Selected Preview URL is not publicly accessible as an HTML page.');
        });
}

// GitHub lists at most 300 files for a compare and at most 3000 (paginated) for one commit.
export const COMPARE_FILE_BOUND = 300;
export const COMMIT_FILE_BOUND = 3000;
const COMMIT_FILE_PAGE = 100;

function compare(api, base, head) {
    return api.request(`${REPO_PATH}/compare/${base}...${head}?per_page=1&page=1`);
}

// Reads every commit of the compare (paginated) and checks that the count equals total_commits.
function readCompareCommits(api, base, head, first) {
    const commits = [...first.commits];
    const next = page => {
        if (commits.length >= first.total_commits) return Promise.resolve(commits);
        return api
            .request(`${REPO_PATH}/compare/${base}...${head}?per_page=100&page=${page}`)
            .then(data => {
                if (!Array.isArray(data.commits) || data.commits.length === 0)
                    throw new Error('Compare commit pagination incomplete.');
                commits.push(...data.commits);
                return next(page + 1);
            });
    };
    return next(2).then(all => {
        const unique = new Set(all.map(item => item?.sha));
        if (all.length !== first.total_commits || unique.size !== first.total_commits)
            throw new Error(
                `Compare lists ${first.total_commits} commits but ${unique.size} distinct commits were read.`,
            );
        return all;
    });
}

// The release scope Production...candidate with a complete file list. Below the GitHub bound the compare
// file list is used as is. At or above it the list is rebuilt from each commit's own files, which is a
// superset of the net diff (a file changed and reverted still counts), so UI impact is never missed.
export function readReleaseScope(api, base, head) {
    return api.request(`${REPO_PATH}/compare/${base}...${head}?per_page=100&page=1`).then(first => {
        if (
            !Array.isArray(first?.commits) ||
            !Array.isArray(first.files) ||
            !Number.isInteger(first.total_commits)
        ) {
            throw new Error('Compare files/commits are unreadable; manual scope review required.');
        }
        return readCompareCommits(api, base, head, first).then(commits => {
            if (first.files.length < COMPARE_FILE_BOUND)
                return { ...first, commits, fileSource: 'compare' };
            return rebuildFilesFromCommits(api, commits).then(({ files, commitPaths }) => {
                if (commitPaths.size !== first.total_commits)
                    throw new Error(
                        `Compare lists ${first.total_commits} commits but files were read for ${commitPaths.size}.`,
                    );
                return { ...first, commits, files, commitPaths, fileSource: 'commits' };
            });
        });
    });
}

function rebuildFilesFromCommits(api, commits) {
    const byPath = new Map();
    const commitPaths = new Map();
    const next = index => {
        if (index === commits.length)
            return Promise.resolve({ files: [...byPath.values()], commitPaths });
        const { sha } = commits[index];
        return readCommitFileList(api, sha).then(files => {
            const paths = [];
            for (const item of files) {
                paths.push(item.filename);
                if (!byPath.has(item.filename))
                    byPath.set(item.filename, { filename: item.filename });
                if (item.previous_filename) {
                    paths.push(item.previous_filename);
                    if (!byPath.has(item.previous_filename))
                        byPath.set(item.previous_filename, { filename: item.previous_filename });
                }
            }
            commitPaths.set(sha, paths);
            return next(index + 1);
        });
    };
    return next(0);
}

function changedPaths(files) {
    return files.flatMap(item =>
        item.previous_filename ? [item.filename, item.previous_filename] : [item.filename],
    );
}

// Returns this repository's native closing Issues of a merged master PR. Anything other than exactly one
// is "unlinked": it blocks only when the PR touches UI-affecting paths (decided in buildChecklist).
function pullIssues(api, pull) {
    const query = `query($id: ID!) { node(id: $id) { ... on PullRequest { closingIssuesReferences(first: 100) { totalCount nodes { number repository { nameWithOwner } } } } } }`;
    return api.graphql(query, { id: pull.node_id }).then(data => {
        const refs = data?.node?.closingIssuesReferences;
        if (!refs || !Array.isArray(refs.nodes) || refs.totalCount !== refs.nodes.length) {
            throw new Error(`PR #${pull.number} closing Issue links are unreadable.`);
        }
        if (refs.nodes.some(node => node.repository?.nameWithOwner !== REPOSITORY)) return [];
        return refs.nodes.map(node => node.number);
    });
}

// Reads one commit's files page by page. A page shorter than the page size ends the list; reaching
// GitHub's per-commit bound means the list may be cut, so the run blocks.
function readCommitFileList(api, sha) {
    const files = [];
    const unreadable = () =>
        new Error(`Commit ${sha} files are unreadable or exceed complete evidence bounds.`);
    const next = page =>
        api
            .request(`${REPO_PATH}/commits/${sha}?per_page=${COMMIT_FILE_PAGE}&page=${page}`)
            .then(commit => {
                const chunk = commit?.files;
                if (
                    commit?.sha !== sha ||
                    !Array.isArray(chunk) ||
                    chunk.length > COMMIT_FILE_PAGE ||
                    chunk.some(item => typeof item?.filename !== 'string')
                )
                    throw unreadable();
                files.push(...chunk);
                if (files.length >= COMMIT_FILE_BOUND) throw unreadable();
                return chunk.length < COMMIT_FILE_PAGE ? files : next(page + 1);
            });
    return next(1);
}

function readCommitFiles(api, sha) {
    return readCommitFileList(api, sha).then(changedPaths);
}

const UNREADABLE_PACKAGES =
    'package.json/package-lock.json evidence is unreadable; treated as build-affecting';

function readJsonAt(api, file, ref) {
    return api
        .raw(`${REPO_PATH}/contents/${file}?ref=${ref}`)
        .then(text => (text == null ? null : JSON.parse(text)));
}

// Reads the root and apps/app package.json and package-lock.json at the Production baseline and the candidate. Unreadable
// evidence is treated as build-affecting (a QA round), never as a block.
export function readPackageBuildChanges(api, files, baseSha, headSha) {
    if (!hasPackageFiles(files)) return Promise.resolve([]);
    return Promise.resolve()
        .then(() =>
            Promise.all([
                readJsonAt(api, 'package.json', baseSha),
                readJsonAt(api, APP_PACKAGE_JSON, baseSha),
                readJsonAt(api, 'package-lock.json', baseSha),
                readJsonAt(api, 'package.json', headSha),
                readJsonAt(api, APP_PACKAGE_JSON, headSha),
                readJsonAt(api, 'package-lock.json', headSha),
            ]),
        )
        .then(([baseRoot, baseApp, baseLock, headRoot, headApp, headLock]) =>
            packageBuildChanges({
                files,
                base: { pkg: mergePackageManifests(baseRoot, baseApp), lock: baseLock },
                head: { pkg: mergePackageManifests(headRoot, headApp), lock: headLock },
            }),
        )
        .catch(() => [UNREADABLE_PACKAGES]);
}

function readIncludedWork(api, compared, baseSha, headSha) {
    const commits = compared.commits.map(item => item.sha);
    const files = changedPaths(compared.files);
    const pullMap = new Map();
    const commitFiles = {};
    const nextCommit = index => {
        if (index === commits.length) return Promise.resolve();
        const sha = commits[index];
        return api
            .list(`${REPO_PATH}/commits/${sha}/pulls`)
            .then(pulls => {
                const merged = pulls.filter(
                    pull => pull.node_id && pull.merged_at && pull.base?.ref === 'master',
                );
                if (merged.length !== 1) {
                    const known = compared.commitPaths?.get(sha);
                    const read = known ? Promise.resolve(known) : readCommitFiles(api, sha);
                    return read.then(paths => {
                        commitFiles[sha] = paths;
                    });
                }
                const pull = merged[0];
                const current = pullMap.get(pull.number) ?? { ...pull, commits: [] };
                current.commits.push(sha);
                pullMap.set(pull.number, current);
                return undefined;
            })
            .then(() => nextCommit(index + 1));
    };
    return nextCommit(0)
        .then(() => {
            const pulls = [...pullMap.values()];
            return Promise.all(
                pulls.map(pull =>
                    Promise.all([
                        pullIssues(api, pull),
                        api.list(`${REPO_PATH}/pulls/${pull.number}/files`),
                    ]).then(([issues, changed]) => {
                        if (changed.length === 0 || changed.length >= 3000)
                            throw new Error(`PR #${pull.number} files are unreadable.`);
                        return { ...pull, issues, files: changedPaths(changed) };
                    }),
                ),
            );
        })
        .then(pulls => {
            const issueNumbers = [
                ...new Set(
                    pulls.filter(pull => pull.issues.length === 1).map(pull => pull.issues[0]),
                ),
            ];
            return Promise.all(
                issueNumbers.map(number =>
                    api.request(`${REPO_PATH}/issues/${number}`).then(issue => {
                        if (issue.pull_request || issue.repository_url !== `${API}${REPO_PATH}`)
                            throw new Error(`Issue #${number} is not a canonical frontend Issue.`);
                        return issue;
                    }),
                ),
            ).then(issues =>
                readPackageBuildChanges(api, files, baseSha, headSha).then(buildChanges =>
                    buildChecklist({ files, commits, pulls, issues, commitFiles, buildChanges }),
                ),
            );
        });
}

function activeCiRule(api) {
    return api.request(`${REPO_PATH}/rules/branches/master`).then(rules => {
        if (!Array.isArray(rules)) throw new Error('Active master ruleset is unreadable.');
        const values = [];
        for (const rule of rules) {
            if (rule.type === 'required_status_checks')
                values.push(...(rule.parameters?.required_status_checks ?? []));
        }
        return { required_status_checks: values };
    });
}

// The app's deployments of `kind` under every name it has (scripts/deployment-environments.mjs), newest first. GitHub
// filters `environment` by exact name, so each name is one query.
export function listAppDeployments(api, kind, sha = null) {
    return Promise.all(
        appEnvironmentNames(kind).map(name =>
            api.list(
                `${REPO_PATH}/deployments?environment=${encodeURIComponent(name)}${sha ? `&sha=${sha}` : ''}`,
            ),
        ),
    ).then(lists => lists.flat().sort((left, right) => right.id - left.id));
}

// Build sources of a Workers preview payload ranked first: a `master` or maintainer-dispatched build always ran on a
// GitHub-hosted runner (scripts/workers-preview-pin.mjs ranks them the same way).
const PREFERRED_SOURCES = new Set(['master', 'dispatch']);

// The newest valid `Workers Preview – chipin-app` Deployment of `sha` (scripts/deployment-environments.mjs), a
// `master` or dispatched build first. A hint: `validatePreviewDeployment` checks it, the pin job verifies the version
// on Cloudflare.
function newestTrustedPreview(api, sha) {
    return api
        .list(
            `${REPO_PATH}/deployments?environment=${encodeURIComponent(PREVIEW_ENVIRONMENT)}&sha=${sha}`,
        )
        .then(deployments => {
            const rank = item => (PREFERRED_SOURCES.has(item.payload?.source) ? 0 : 1);
            const trusted = deployments
                .filter(item => item.sha === sha && item.environment === PREVIEW_ENVIRONMENT)
                .sort((a, b) => rank(a) - rank(b) || b.id - a.id);
            const next = index => {
                if (index >= trusted.length) return Promise.resolve(null);
                return api
                    .list(`${REPO_PATH}/deployments/${trusted[index].id}/statuses`)
                    .then(statuses => {
                        try {
                            return validatePreviewDeployment(trusted[index], statuses, sha);
                        } catch {
                            return next(index + 1);
                        }
                    });
            };
            return next(0);
        });
}

function readDeploymentSha(api, deploymentId) {
    return api
        .request(`${REPO_PATH}/deployments/${deploymentId}`)
        .then(deployment => assertFullSha(deployment?.sha, 'Deployment SHA'));
}

function parseDeploymentId(value) {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0)
        throw new Error('PREVIEW_DEPLOYMENT_ID must be a positive integer.');
    return id;
}

// Zero-input dispatch: walk master from its head and take the newest SHA that has a successful Workers Preview with
// an immutable version URL and a green frontend-ci push run. Explicit inputs override.
// Every trust check still runs on the result in prepareReleaseQa.
export function resolveCandidate({ api, sha = '', deploymentId = '' }) {
    if (sha && deploymentId) {
        return Promise.resolve().then(() => ({
            sha: assertFullSha(sha, 'Candidate SHA'),
            deploymentId: parseDeploymentId(deploymentId),
            fallback: false,
            skipped: [],
        }));
    }
    if (deploymentId) {
        return Promise.resolve()
            .then(() => parseDeploymentId(deploymentId))
            .then(id =>
                readDeploymentSha(api, id).then(resolved => ({
                    sha: resolved,
                    deploymentId: id,
                    fallback: false,
                    skipped: [],
                })),
            );
    }
    if (sha) {
        return Promise.resolve()
            .then(() => assertFullSha(sha, 'Candidate SHA'))
            .then(selected =>
                newestTrustedPreview(api, selected).then(preview => {
                    if (!preview)
                        throw new Error(
                            `No eligible successful ${PREVIEW_ENVIRONMENT} Deployment with an immutable version URL exists for ${selected}.`,
                        );
                    return {
                        sha: selected,
                        deploymentId: preview.id,
                        url: preview.url,
                        fallback: false,
                        skipped: [],
                    };
                }),
            );
    }
    return api
        .request(`${REPO_PATH}/commits?sha=master&per_page=${RESOLVE_DEPTH}`)
        .then(commits => {
            if (!Array.isArray(commits) || commits.length === 0)
                throw new Error('Current master commits are unreadable.');
            const shas = commits.map(commit => assertFullSha(commit.sha, 'Master commit SHA'));
            const skipped = [];
            const next = index => {
                if (index >= shas.length) {
                    throw new Error(
                        `No eligible successful ${PREVIEW_ENVIRONMENT} Deployment with green frontend-ci in the last ${shas.length} master commits.`,
                    );
                }
                const candidate = shas[index];
                return newestTrustedPreview(api, candidate).then(preview => {
                    if (!preview) {
                        skipped.push({
                            sha: candidate,
                            reason: `No successful ${PREVIEW_ENVIRONMENT} Deployment with an immutable version URL.`,
                        });
                        return next(index + 1);
                    }
                    return api
                        .listObject(
                            `${REPO_PATH}/actions/workflows/frontend-ci.yml/runs?head_sha=${candidate}&event=push`,
                            'workflow_runs',
                        )
                        .then(runs => {
                            if (!hasGreenFrontendCiRun(runs, candidate)) {
                                skipped.push({
                                    sha: candidate,
                                    reason: 'No green frontend-ci push run yet.',
                                });
                                return next(index + 1);
                            }
                            const headSkip = skipped.find(item => item.sha === shas[0]);
                            return {
                                sha: candidate,
                                deploymentId: preview.id,
                                url: preview.url,
                                head: shas[0],
                                headMissing: headSkip?.reason.includes('frontend-ci')
                                    ? 'CI'
                                    : 'Preview',
                                fallback: index > 0,
                                skipped,
                            };
                        });
                });
            };
            return next(0);
        });
}

const MATRIX_RESULT_MAX_BYTES = 4096;

// The result file of each known profile at its fixed path in the downloaded artifacts; a missing,
// oversized, non-regular or malformed file is no result. Paths never come from the artifacts.
export function readMatrixResults(dir, { lstatImpl = lstat, readImpl = readFile } = {}) {
    return Promise.all(
        MATRIX_PROFILES.map(({ id }) => {
            const file = join(dir, `e2e-result-${id}`, 'result.json');
            return lstatImpl(file)
                .then(info =>
                    info.isFile() && info.size <= MATRIX_RESULT_MAX_BYTES
                        ? readImpl(file, 'utf8').then(text => parseMatrixResult(text, id))
                        : null,
                )
                .catch(() => null)
                .then(result => [id, result]);
        }),
    ).then(Object.fromEntries);
}

// Re-reads of the jobs list (chipin-frontend#1187). `prepare` starts only after every matrix job
// has ended (`needs: e2e`), yet a read seconds later can still show a finished job as not completed
// (run 46949267563 reported a passed Firefox as no result), so an incomplete or unreadable list is
// read again after these waits. The last read stands, so the result still fails closed.
export const MATRIX_CONCLUSION_RETRY_DELAYS_MS = Object.freeze([5000, 10000, 15000]);

const sleep = ms => new Promise(done => setTimeout(done, ms));

// One read of the jobs list: the conclusions, and for the profiles without one what the read showed
// (matched job count and status), for the notice when the list is read again.
function readMatrixConclusionsOnce(api, runId) {
    return api
        .listObject(`${REPO_PATH}/actions/runs/${runId}/jobs?filter=latest`, 'jobs')
        .then(jobs => {
            const conclusions = {};
            const gaps = [];
            for (const { id } of MATRIX_PROFILES) {
                const named = jobs.filter(job => job?.name === `e2e ${id} / run`);
                const complete = named.length === 1 && named[0].status === 'completed';
                conclusions[id] = complete ? named[0].conclusion : null;
                if (typeof conclusions[id] !== 'string')
                    gaps.push(
                        named.length === 1
                            ? `${id}: status ${named[0].status}, conclusion ${named[0].conclusion}`
                            : `${id}: ${named.length} jobs`,
                    );
            }
            return { conclusions, gaps };
        })
        .catch(error => ({ conclusions: {}, gaps: [`jobs list unreadable: ${error.message}`] }));
}

// The latest conclusion of each matrix job (`e2e <profile> / run`: the caller job `e2e <profile>`
// and the job `run` of the reusable e2e-run.yml it calls) of this run, from the GitHub API, all
// pages. `filter=latest` keeps, after "Re-run failed jobs", the newest attempt of every job, so a job
// that was not re-run keeps its earlier conclusion. A list that is unreadable or misses a finished
// job is read again (MATRIX_CONCLUSION_RETRY_DELAYS_MS), with a notice naming what each incomplete
// read showed; if the last read is still unreadable, every conclusion stays unknown, and an
// unfinished job stays unknown, so no such profile counts as passed.
export function readMatrixConclusions(
    api,
    runId,
    { wait = sleep, delays = MATRIX_CONCLUSION_RETRY_DELAYS_MS, notice = () => {} } = {},
) {
    const reads = delays.length + 1;
    const attempt = index =>
        readMatrixConclusionsOnce(api, runId).then(({ conclusions, gaps }) => {
            if (!gaps.length) return conclusions;
            const last = index >= delays.length;
            notice(
                `Browser matrix job conclusions, read ${index + 1}/${reads}, incomplete (${gaps.join('; ')}); ${last ? 'this last read stands.' : `reading again in ${delays[index] / 1000} s.`}`,
            );
            return last ? conclusions : wait(delays[index]).then(() => attempt(index + 1));
        });
    return attempt(0);
}

// The matrix result of this run, or null when the run has none (E2E_MATRIX_DIR unset).
export function readMatrix({ api, env, files, wait, notice }) {
    if (!env.E2E_MATRIX_DIR) return Promise.resolve(null);
    return Promise.resolve().then(() => {
        const runId = Number(env.GITHUB_RUN_ID);
        matrixRunUrl(runId);
        return Promise.all([
            readMatrixResults(env.E2E_MATRIX_DIR, files),
            readMatrixConclusions(api, runId, { wait, notice }),
        ]).then(([results, conclusions]) => summarizeMatrix({ results, conclusions, runId }));
    });
}

function readDeploymentEvidence(api, id, sha) {
    return api
        .request(`${REPO_PATH}/deployments/${id}`)
        .then(deployment =>
            api
                .list(`${REPO_PATH}/deployments/${id}/statuses`)
                .then(statuses => ({ deployment, statuses })),
        )
        .then(({ deployment, statuses }) => {
            if (statuses.length === 0) throw new Error('Preview deployment has no status.');
            return validatePreviewDeployment(deployment, statuses, sha);
        });
}

function readCandidate(api, id, sha, probe) {
    return readDeploymentEvidence(api, id, sha).then(preview =>
        probe(preview.url).then(() => preview),
    );
}

function readCi(api, sha) {
    return Promise.all([
        activeCiRule(api),
        api.listObject(`${REPO_PATH}/commits/${sha}/check-runs`, 'check_runs'),
        api.listObject(
            `${REPO_PATH}/actions/workflows/frontend-ci.yml/runs?head_sha=${sha}&event=push`,
            'workflow_runs',
        ),
        api
            .list(`${REPO_PATH}/commits/${sha}/statuses`)
            .then(statuses => statuses.map(status => ({ ...status, sha }))),
    ]).then(([rule, checks, runs, statuses]) => verifyCi(rule, checks, runs, sha, statuses));
}

function loadShared(root) {
    const dir = resolve(root, 'automation');
    return Promise.all([
        import(pathToFileURL(join(dir, 'issue-intake.mjs')).href),
        import(pathToFileURL(join(dir, 'issue-admission.mjs')).href),
        import(pathToFileURL(join(dir, 'github-metadata.mjs')).href),
        readFile(join(dir, 'metadata-migration.config.json'), 'utf8').then(JSON.parse),
    ]).then(([intake, admission, metadata, config]) => ({
        intake,
        admission,
        metadata,
        config,
        configPath: join(dir, 'metadata-migration.config.json'),
    }));
}

const DEPENDENCY_BLOCKER = 'BLOCKED_BY_DEPENDENCY: ';

function readIssueAdmission(shared, token, issueNumber) {
    return shared.admission
        .readAdmission({
            client: new shared.metadata.GitHubClient(token),
            config: shared.config,
            repository: REPOSITORY,
            number: issueNumber,
        })
        .then(result => result.receipt);
}

// The shared check names neither the Issue nor its blockers; the error carries both.
function checkReceipt(shared, checked, issue, reported = checked, label = 'Blockers') {
    try {
        shared.admission.assertFreshReceipt(checked, { issue });
    } catch (error) {
        const blockers = Array.isArray(reported?.blockers) ? reported.blockers : [];
        const listed = blockers.length ? ` ${label}: ${blockers.join('; ')}` : '';
        throw new Error(`${issue} admission failed: ${error.message}${listed}`, { cause: error });
    }
    return reported;
}

function admitQaIssue(shared, token, issueNumber) {
    const issue = `${REPOSITORY}#${issueNumber}`;
    return readIssueAdmission(shared, token, issueNumber).then(receipt =>
        checkReceipt(shared, receipt, issue),
    );
}

// chipin-frontend#1169: an included Issue is already merged work under QA, so an open native
// blocked_by edge (often a cross-repo dependency) must not stop the round. A receipt BLOCKED only
// by dependency blockers passes the same contract, identity and freshness checks as a clean one;
// any other blocker still fails. The Release QA Issue itself keeps the full gate (admitQaIssue).
// For such a receipt the shared readAdmission skips its second canonical read-back (the drift
// check); that is accepted here because the Issue is already merged work. Clearing status and
// blockers before assertFreshReceipt relies on the pinned ChipIn-one/.github 2a0eaa4 (v1.19.1)
// check (contract, status, identity, revision, freshness, blockers; re-verified on the bump from
// 7dbcfb2 in chipin-frontend#1187): revisit this on a pin bump.
function admitIncludedIssue(shared, token, issueNumber, notice) {
    const issue = `${REPOSITORY}#${issueNumber}`;
    return readIssueAdmission(shared, token, issueNumber).then(receipt => {
        const blockers = Array.isArray(receipt?.blockers) ? receipt.blockers : [];
        const dependencyOnly =
            receipt?.status === 'BLOCKED' &&
            blockers.length > 0 &&
            blockers.every(
                blocker => typeof blocker === 'string' && blocker.startsWith(DEPENDENCY_BLOCKER),
            );
        if (!dependencyOnly) return checkReceipt(shared, receipt, issue);
        checkReceipt(
            shared,
            { ...receipt, status: 'INTAKE_COMPLETE', blockers: [] },
            issue,
            receipt,
            'Accepted dependency blockers',
        );
        notice(
            `::notice title=Included Issue with open dependency::${escapeCommandData(
                `${issue} is accepted with open blocker(s): ${blockers.join('; ')}`,
            )}`,
        );
        return receipt;
    });
}

// GitHub Actions workflow-command data escaping, so blocker text cannot end or inject a command.
function escapeCommandData(text) {
    return text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

// Two valid shapes: owner plus one other QA, or the owner alone when qa_login is the owner.
export function assignQa(readApi, writeApi, issue, qaLogin, reassign) {
    const ownerQa = isOwnerLogin(qaLogin);
    return readApi
        .request(`${REPO_PATH}/assignees/${encodeURIComponent(qaLogin)}`)
        .then(() => {
            const current = (issue.assignees ?? []).map(user => user.login);
            if (!current.includes(RELEASE_OWNER))
                throw new Error('Canonical QA Issue is missing required owner syllik.');
            const other = current.filter(
                login => login !== RELEASE_OWNER && login.toLowerCase() !== qaLogin.toLowerCase(),
            );
            if (other.length && !reassign)
                throw new Error('QA assignment changed; explicit owner reassignment is required.');
            const remove = other.length
                ? writeApi.request(`${REPO_PATH}/issues/${issue.number}/assignees`, {
                      method: 'DELETE',
                      body: { assignees: other },
                  })
                : Promise.resolve();
            return remove.then(() =>
                current.some(login => login.toLowerCase() === qaLogin.toLowerCase())
                    ? null
                    : writeApi.request(`${REPO_PATH}/issues/${issue.number}/assignees`, {
                          method: 'POST',
                          body: { assignees: [qaLogin] },
                      }),
            );
        })
        .then(() => readApi.request(`${REPO_PATH}/issues/${issue.number}`))
        .then(fresh => {
            const names = (fresh.assignees ?? []).map(user => user.login.toLowerCase());
            const confirmed = ownerQa
                ? names.length === 1 && names[0] === RELEASE_OWNER
                : names.includes(RELEASE_OWNER) &&
                  names.filter(name => name !== RELEASE_OWNER).length === 1 &&
                  names.includes(qaLogin.toLowerCase());
            if (!confirmed) {
                throw new Error(
                    ownerQa
                        ? 'QA assignment read-back did not confirm the owner as the only assignee.'
                        : 'QA assignment read-back did not confirm owner and one configured QA.',
                );
            }
            return fresh;
        });
}

function createCanonicalIssue(shared, env, body, sha, priority) {
    return mkdtemp(join(tmpdir(), 'chipin-release-qa-')).then(dir => {
        const bodyPath = join(dir, 'body.md');
        const args = [
            'apply',
            'create',
            REPOSITORY,
            '--title',
            `Release QA ${sha}`,
            '--body-file',
            bodyPath,
            '--type',
            'Task',
            '--priority',
            priority,
            '--severity',
            'none',
            '--state',
            join(dir, 'create-state.json'),
            '--output',
            join(dir, 'intake-result.json'),
            '--config',
            shared.configPath,
            '--activate',
            'issue-intake-v1',
        ];
        return writeFile(bodyPath, body, { mode: 0o600 })
            .then(() =>
                shared.intake.run(args, {
                    ...env,
                    GITHUB_TOKEN: env.CHIPIN_ISSUE_WRITE_TOKEN,
                    CHIPIN_ISSUE_WRITE: '1',
                }),
            )
            .then(result => {
                if (result.action !== 'complete' || result.receipt?.status !== 'INTAKE_COMPLETE') {
                    throw new Error(
                        `Canonical intake incomplete for ${sha}: ${result.blockers?.join('; ') || result.pending?.code || 'unknown read-back'}`,
                    );
                }
                return Number(result.issue.split('#')[1]);
            });
    });
}

// Labels a zero-input candidate that is not the master head, naming what the head is still missing.
export function fallbackNote(candidate) {
    if (!candidate?.fallback || !candidate.head) return '';
    const headSkip = candidate.skipped?.find(item => item.sha === candidate.head);
    const missing = ['CI', 'Preview'].includes(candidate.headMissing)
        ? candidate.headMissing
        : headSkip?.reason?.includes('frontend-ci')
          ? 'CI'
          : 'Preview';
    return ` (не последний коммит master ${assertFullSha(candidate.head, 'Master head SHA').slice(0, 7)}: ждёт ${missing})`;
}

function assertOwnerDispatch(env) {
    if (
        env.GITHUB_ACTOR !== 'syllik' ||
        env.GITHUB_TRIGGERING_ACTOR !== 'syllik' ||
        env.GITHUB_REF !== 'refs/heads/master'
    ) {
        throw new Error(
            'Only release owner syllik may select a candidate from trusted master workflow code.',
        );
    }
}

// The fallback of a candidate the `resolve` job chose (its outputs reach `prepare` as env), so the
// handoff still says the candidate is not the master head.
export function fallbackFromEnv(env) {
    const head = env.CANDIDATE_FALLBACK_HEAD ?? '';
    if (!head) return {};
    if (!['CI', 'Preview'].includes(env.CANDIDATE_FALLBACK_MISSING))
        throw new Error('CANDIDATE_FALLBACK_MISSING must be CI or Preview.');
    return {
        fallback: true,
        head: assertFullSha(head, 'Master head SHA'),
        headMissing: env.CANDIDATE_FALLBACK_MISSING,
    };
}

// The `resolve` job of prepare-release-qa.yml: the candidate and its immutable Preview, with every
// check the e2e matrix and the pin rely on (our Workers Preview Deployment of the exact SHA with the version URL of
// its version, public Preview, the SHA inside current master). `prepare` repeats the full trust checks on the same
// values; the `pin` job verifies the version on Cloudflare before it pins it.
export function resolveReleaseCandidate({ env, api, probe = null }) {
    const probeUrl = probe ?? (url => probePublicPreview(url, fetch));
    return Promise.resolve()
        .then(() => assertOwnerDispatch(env))
        .then(() =>
            resolveCandidate({
                api,
                sha: env.CANDIDATE_SHA ?? '',
                deploymentId: env.PREVIEW_DEPLOYMENT_ID ?? '',
            }),
        )
        .then(candidate =>
            Promise.all([
                readCandidate(api, candidate.deploymentId, candidate.sha, probeUrl),
                compare(api, candidate.sha, 'master'),
            ]).then(([preview, toMaster]) => {
                if (!['ahead', 'identical'].includes(toMaster?.status))
                    throw new Error('Candidate is outside current master ancestry.');
                return {
                    sha: candidate.sha,
                    deploymentId: preview.id,
                    url: preview.url,
                    versionId: preview.versionId,
                    fallbackHead: candidate.fallback ? candidate.head : '',
                    fallbackMissing: candidate.fallback ? candidate.headMissing : '',
                };
            }),
        );
}

// GITHUB_OUTPUT lines of the `resolve` job; every value is re-validated, so nothing else can reach
// the e2e job's checkout ref or target.
export function formatResolveOutputs(resolved) {
    const sha = assertFullSha(resolved.sha, 'Candidate SHA');
    if (!Number.isSafeInteger(resolved.deploymentId) || resolved.deploymentId <= 0)
        throw new Error('Resolved deployment ID must be a positive integer.');
    if (!PREVIEW_VERSION_ORIGIN.test(resolved.url ?? ''))
        throw new Error('Resolved Preview URL is not an immutable Preview origin.');
    const versionId = assertVersionId(resolved.versionId, 'Resolved version id');
    if (PREVIEW_VERSION_ORIGIN.exec(resolved.url)[1] !== versionId.slice(0, 8))
        throw new Error(
            'Resolved Preview URL is not the version preview URL of the resolved version.',
        );
    const fallback = fallbackFromEnv({
        CANDIDATE_FALLBACK_HEAD: resolved.fallbackHead,
        CANDIDATE_FALLBACK_MISSING: resolved.fallbackMissing,
    });
    return [
        `sha=${sha}`,
        `deployment_id=${resolved.deploymentId}`,
        `url=${resolved.url}`,
        `version_id=${versionId}`,
        `fallback_head=${fallback.head ?? ''}`,
        `fallback_missing=${fallback.headMissing ?? ''}`,
        '',
    ].join('\n');
}

// A same-SHA rerun's matrix result as an Issue comment, with the SMOKE-SHORT checks whose owner it
// changes. It never starts with `qa`, so the result reader ignores it.
export function formatMatrixComment(matrix, plan = null) {
    const checks = renderMatrixChecks(plan, matrix);
    return `${renderMatrixBanner(matrix)}\n\n${renderMatrixTable(matrix)}\n${checks ? `\n${checks}\n` : ''}`;
}

// The `pin` job of prepare-release-qa.yml pinned the candidate on app-preview.chipin.one after the Cloudflare check
// (its outputs reach `prepare` as PINNED_SHA and PINNED_VERSION_ID); the QA Issue names that pin.
export function assertPinned(env, preview) {
    const sha = assertFullSha(env.PINNED_SHA, 'PINNED_SHA');
    const versionId = assertVersionId(env.PINNED_VERSION_ID, 'PINNED_VERSION_ID');
    if (sha !== preview.sha || versionId !== preview.versionId)
        throw new Error(
            `${PIN_ORIGIN} is pinned to ${sha} (version ${versionId}), not the candidate ${preview.sha} (version ${preview.versionId}).`,
        );
    return true;
}

export function prepareReleaseQa({
    env,
    readApi,
    writeApi,
    sharedRoot,
    probe = null,
    matrixFiles,
    // The wait between jobs-list re-reads (readMatrixConclusions); tests pass an instant one.
    matrixWait,
    // stderr, so stdout (the logged result) and GITHUB_OUTPUT stay unchanged.
    notice = message => console.error(message),
}) {
    const probeUrl = probe ?? (url => probePublicPreview(url, fetch));
    const qaLogin = isOwnerLogin(env.QA_LOGIN) ? RELEASE_OWNER : env.QA_LOGIN || RELEASE_OWNER;
    const priority = env.QA_PRIORITY || 'P2';
    if (!['P0', 'P1', 'P2', 'P3'].includes(priority))
        throw new Error('QA_PRIORITY must be P0, P1, P2, or P3.');
    assertOwnerDispatch(env);
    const currentRunId = Number(env.GITHUB_RUN_ID);
    const resolvedFallback = fallbackFromEnv(env);
    let sha, deploymentId, candidate, preview, baseline, plan, matrix;
    return Promise.all([
        resolveCandidate({
            api: readApi,
            sha: env.CANDIDATE_SHA ?? '',
            deploymentId: env.PREVIEW_DEPLOYMENT_ID ?? '',
        }),
        readMatrix({ api: readApi, env, files: matrixFiles, wait: matrixWait, notice }),
    ])
        .then(([resolved, matrixResult]) => {
            candidate = { ...resolved, ...resolvedFallback };
            matrix = matrixResult;
            sha = resolved.sha;
            deploymentId = resolved.deploymentId;
            return Promise.all([
                readCandidate(readApi, deploymentId, sha, probeUrl),
                readCi(readApi, sha),
                listAppDeployments(readApi, 'Production').then(deployments =>
                    chooseProductionBaseline(deployments, id =>
                        readApi.list(`${REPO_PATH}/deployments/${id}/statuses`),
                    ),
                ),
                compare(readApi, sha, 'master'),
            ]);
        })
        .then(([selected, , production, candidateToMaster]) => {
            assertPinned(env, selected);
            preview = selected;
            baseline = production;
            candidate = { ...candidate, url: preview.url };
            return readReleaseScope(readApi, baseline.sha, sha).then(scope => {
                assertAncestry(candidateToMaster, scope, sha, baseline.sha);
                return readIncludedWork(readApi, scope, baseline.sha, sha);
            });
        })
        .then(included => {
            plan = included;
            if (plan.kind === 'none') {
                const text = formatNoQaLine({
                    sha,
                    url: preview.url,
                    fallbackNote: fallbackNote(candidate),
                    matrix,
                });
                return {
                    outcome: 'NO_MANUAL_QA_REQUIRED',
                    sha,
                    candidate,
                    baseline,
                    evidence: plan.evidence,
                    included: plan.included,
                    noQa: plan.noQa,
                    matrix,
                    slack: lineMessage(text),
                };
            }
            const { slackId } = assertConfiguration(env, qaLogin);
            if (!writeApi) throw new Error('CHIPIN_ISSUE_WRITE_TOKEN transport is required.');
            return Promise.all([
                readApi.list(`${REPO_PATH}/issues?state=all`),
                readApi.listObject(
                    `${REPO_PATH}/actions/workflows/prepare-release-qa.yml/runs?event=workflow_dispatch`,
                    'workflow_runs',
                ),
                loadShared(sharedRoot),
            ]).then(([issues, runs, shared]) =>
                Promise.all(
                    plan.included.map(item =>
                        admitIncludedIssue(shared, env.CHIPIN_DEV_READ_TOKEN, item.issue, notice),
                    ),
                ).then(() => {
                    const existing = findQaIssue(
                        issues.filter(item => !item.pull_request),
                        sha,
                        deploymentId,
                        preview.url,
                    );
                    assertRetrySafe(runs, currentRunId, sha, existing);
                    const body = buildIssueBody({
                        sha,
                        baselineSha: baseline.sha,
                        deploymentId,
                        url: preview.url,
                        versionId: preview.versionId,
                        plan,
                        matrix,
                    });
                    const obtain = existing
                        ? Promise.resolve(existing)
                        : createCanonicalIssue(shared, env, body, sha, priority).then(number =>
                              readApi.request(`${REPO_PATH}/issues/${number}`),
                          );
                    // A reused Issue keeps its body; this run's matrix result goes into a comment,
                    // posted before the tester is pinged.
                    const report = issue =>
                        existing && matrix
                            ? writeApi.request(`${REPO_PATH}/issues/${issue.number}/comments`, {
                                  method: 'POST',
                                  body: { body: formatMatrixComment(matrix, plan) },
                              })
                            : null;
                    return obtain.then(issue => {
                        return Promise.resolve(report(issue))
                            .then(() =>
                                admitQaIssue(shared, env.CHIPIN_ISSUE_WRITE_TOKEN, issue.number),
                            )
                            .then(() =>
                                assignQa(
                                    readApi,
                                    writeApi,
                                    issue,
                                    qaLogin,
                                    env.QA_REASSIGN === 'true',
                                ),
                            )
                            .then(assigned =>
                                admitQaIssue(
                                    shared,
                                    env.CHIPIN_ISSUE_WRITE_TOKEN,
                                    assigned.number,
                                ).then(() => ({
                                    outcome: 'QA_ISSUE_READY',
                                    issue: assigned.html_url,
                                    issueNumber: assigned.number,
                                    sha,
                                    candidate,
                                    baseline,
                                    preview,
                                    missingSteps: plan.missingSteps,
                                    noQa: plan.noQa,
                                    smoke: plan.smoke,
                                    matrix,
                                    slack: handoffMessage({
                                        slackId,
                                        issue: assigned,
                                        sha,
                                        // Manual QA (Google sign-in included) runs on the pinned host.
                                        url: PIN_ORIGIN,
                                        fallbackNote: fallbackNote(candidate),
                                        matrix,
                                    }),
                                })),
                            );
                    });
                }),
            );
        });
}

export function validateResultEvent({ event, api }) {
    if (
        !['created', 'edited', 'deleted'].includes(event?.action) ||
        event.repository?.full_name !== REPOSITORY ||
        event.issue?.pull_request ||
        !Number.isInteger(event.comment?.id) ||
        !Number.isInteger(event.issue?.number)
    ) {
        return Promise.resolve({ outcome: 'IGNORED' });
    }
    if (
        event.action === 'created' &&
        !resultOutcome(event.comment.body) &&
        !isNearMissResult(event.comment.body)
    ) {
        return Promise.resolve({ outcome: 'IGNORED' });
    }
    return Promise.all([
        api.request(`${REPO_PATH}/issues/${event.issue.number}`),
        api.request(`${REPO_PATH}/issues/comments/${event.comment.id}`, {
            allow404: event.action === 'deleted',
        }),
    ]).then(([issue, comment]) => {
        const marker = [
            ...(issue.body ?? '').matchAll(
                /<!-- chipin-release-qa:v1 repo=ChipIn-one\/chipin-frontend sha=([0-9a-f]{40}) deployment=([1-9]\d*) -->/g,
            ),
        ];
        // Only an open Issue with the canonical title and a single marker is a QA Issue.
        if (
            marker.length !== 1 ||
            issue.state !== 'open' ||
            issue.title !== `Release QA ${marker[0][1]}`
        )
            return { outcome: 'IGNORED' };
        if (
            comment &&
            (comment.id !== event.comment.id ||
                comment.issue_url !== `${API}${REPO_PATH}/issues/${issue.number}`)
        ) {
            throw new Error('Comment/QA Issue identity mismatch.');
        }
        // The owner counts as the QA only when he is the sole assignee.
        const currentQa = currentQaLogins(issue.assignees);
        if (event.action !== 'created') {
            const isQaResult = value => resultOutcome(value) !== null;
            const eventBody = event.comment?.body;
            const wasResult =
                isQaResult(event.changes?.body?.from) ||
                isQaResult(eventBody) ||
                isQaResult(comment?.body);
            const deletedBodyMissing = event.action === 'deleted' && !comment && eventBody == null;
            if (!wasResult && !deletedBodyMissing) return { outcome: 'IGNORED' };
            const author = (comment?.user?.login ?? event.comment?.user?.login ?? '').toLowerCase();
            // Only a previously valid result can be withdrawn: the body before an edit, or the deleted body.
            const previousBody = event.action === 'edited' ? event.changes?.body?.from : eventBody;
            const withdrewResult =
                isQaResult(previousBody) &&
                currentQa.length === 1 &&
                author === currentQa[0].toLowerCase();
            return {
                outcome: 'QA_RESULT_INVALIDATED',
                issue: issue.html_url,
                issueNumber: issue.number,
                sha: marker[0][1],
                withdrewResult,
                reason:
                    event.action === 'deleted' || !comment
                        ? 'QA result comment was deleted; prior validation is historical.'
                        : 'QA result comment was edited; submit a new unedited result comment.',
                currentQa: currentQa.length === 1 ? currentQa[0] : null,
            };
        }
        if (!comment) throw new Error('QA result comment is unreadable.');
        if (!resultOutcome(comment.body)) {
            const login = comment.user?.login?.toLowerCase() ?? '';
            const isSoleQa = currentQa.length === 1 && login === currentQa[0].toLowerCase();
            if (isSoleQa && isNearMissResult(comment.body)) {
                throw new Error(
                    'QA result first line must be exactly QA PASS, QA FAIL or QA BLOCKED.',
                );
            }
            return { outcome: 'IGNORED' };
        }
        if (Date.parse(comment.created_at) < Date.parse(issue.created_at))
            throw new Error('QA result comment predates the QA Issue.');
        const result = parseQaResult(comment, issue);
        return {
            outcome: 'VALID_QA_RESULT',
            issue: issue.html_url,
            issueNumber: issue.number,
            result,
        };
    });
}

// A Slack line is returned only for a validated result from the sole assigned QA (the owner only when he is the
// sole assignee), or when that QA edits or deletes a result. Lines are built from validated fields only. The
// workflow posts it; a Slack failure is a warning and never changes the outcome.
export function readResultAndNotify({ event, api, env }) {
    return validateResultEvent({ event, api }).then(value => {
        if (value.outcome === 'QA_RESULT_INVALIDATED' && value.withdrewResult) {
            const text = formatInvalidationLine({
                sha: value.sha,
                issueUrl: value.issue,
                issueNumber: value.issueNumber,
                userMap: env.SLACK_USER_MAP,
            });
            return { ...value, slack: lineMessage(text) };
        }
        if (value.outcome !== 'VALID_QA_RESULT') return value;
        const text = formatResultLine({
            result: value.result,
            issueUrl: value.issue,
            issueNumber: value.issueNumber,
            userMap: env.SLACK_USER_MAP,
        });
        return { ...value, slack: lineMessage(text) };
    });
}
