import { execFile } from 'node:child_process';
import { appendFile, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { WORKERS_PREVIEW_ENVIRONMENTS } from './deployment-environments.mjs';
import { decideChanges, isProjectInput, runGit as runGitSync } from './deploy-scope.mjs';
import { WORKERS, WORKERS_DEV_SUBDOMAIN } from './workers-artifact.mjs';

// The `resolve` job of e2e-sw.yml (docs/e2e-tests.md "Service worker suite"). It runs from the
// workflow's own ref (`github.sha`; on a pull request that is its merge commit), never from a
// dispatched commit, and is the only place that holds the GitHub token. It picks the commit to test and finds the
// Workers preview version built from it (docs/architecture/workers-release-flow.md §5.2), then
// writes both as the step outputs `revision` and `url` (not `sha`: CodeQL reads a checkout `ref` from an output
// named like `*sha*`, `*head*` or `*commit*` as a pull request head checkout):
// - `pull_request`: the pull request head, read from the event payload (`GITHUB_EVENT_PATH`), not
//   passed in through a workflow expression. A Dependabot pull request is refused at once (`skip`):
//   it gets no Workers preview except by maintainer dispatch (§5.1); a fork's never reaches this job.
// - `workflow_dispatch`: a pull request number (its head must be in this repository) or a full SHA
//   (it must be reachable from a branch of this repository, so a fork's commit is refused, and have
//   an app preview: every `master` commit has one; a pull request commit has one when the pull
//   request changes an app input since its merge base, scripts/deploy-scope.mjs).
// .github/workflows/workers-preview-deploy.yml writes our GitHub Deployment `Workers Preview – chipin-app`
// (scripts/deployment-environments.mjs; creator `github-actions[bot]`) for the commit, with a `success` status whose
// `environment_url` is the immutable version preview URL `https://<version8>-chipin-app-preview.<sub>.workers.dev`
// (payload `version_id`), or a `failure` status when the upload failed. The Deployment is only a hint: its URL must
// match the exact version-host pattern and its version id. The step waits while no Deployment exists or GitHub
// answers with a transient error, and fails on any other GitHub error or when the wait runs out.
// The Workers build skips the app of a pull request that changes no app input (scripts/deploy-scope.mjs). For a
// pull request the step therefore first decides with the same rule whether the pull request as a whole (merge base
// to head) builds the app at all (`pullBuildsApp`); when it does not (only test files, or a Dependabot bump of
// packages the app build does not load) it writes `skip=true` and the suite does not run. When it does, the step
// also accepts the preview of an earlier commit of the pull request whose diff to the head has no app input
// (`previewCandidates`): the same app build, and the tests of that commit equal the head's (the suite's files are
// app inputs). Any error in that check falls through to the wait.
// A failed upload (our Deployment's newest status `failure` or `error`) refuses the candidate; when every
// candidate is refused the wait stops at once: a pull request run writes `skip=true` with a warning quoting the
// status description, a manual run fails.

const API = 'https://api.github.com';
const API_HEADERS = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
const ACTIONS_BOT = 'github-actions[bot]';
const DEPENDABOT = 'dependabot[bot]';
/** The app's Workers preview environment (U+2013 EN DASH, scripts/deployment-environments.mjs). */
export const PREVIEW_ENVIRONMENT = WORKERS_PREVIEW_ENVIRONMENTS.app;
/** The preview Worker whose versions the suite tests. */
export const PREVIEW_WORKER = WORKERS.app.preview;
const NO_DEPLOYMENT = `no ${PREVIEW_ENVIRONMENT} Deployment yet`;
const REFUSED_STATES = new Set(['failure', 'error']);

/** The build and the upload take about 5 to 10 minutes; the wait stops well before the job limit. */
export const DEFAULT_TIMEOUT_MS = 20 * 60_000;
export const DEFAULT_INTERVAL_MS = 20_000;
/** One GitHub request; a slower answer counts as a transient error. */
export const REQUEST_TIMEOUT_MS = 30_000;

const FULL_SHA = /^[0-9a-f]{40}$/;
const PULL_NUMBER = /^[1-9][0-9]{0,6}$/;
const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// The Workers hosts `resolveE2eTarget` (apps/app/e2e/support/config.ts) allows: a version or alias host of
// chipin-app-preview, one label; e2e-sw-resolve-preview.test.mjs checks that both agree.
const PREVIEW_HOSTNAME = new RegExp(
    `^[a-z0-9-]+-${PREVIEW_WORKER}\\.${WORKERS_DEV_SUBDOMAIN}\\.workers\\.dev$`,
);
/** The immutable version preview URL our Deployment carries: `https://<version8>-chipin-app-preview.<sub>.workers.dev`. */
const VERSION_URL = new RegExp(
    `^https://([0-9a-f]{8})-${PREVIEW_WORKER}\\.${WORKERS_DEV_SUBDOMAIN}\\.workers\\.dev/?$`,
);

/** A GitHub answer worth retrying at the next interval: a network error, a timeout, 429 or 5xx. */
export class TransientGitHubError extends Error {}

/** The upload of every candidate failed (our Deployment's newest status `failure` or `error`). */
export class PreviewRefusedError extends Error {}

/** Text safe inside a workflow command annotation: one line, no `%` escape, no `::`. */
export const annotationText = value =>
    String(value)
        .replace(/[\r\n]+/g, ' ')
        .replaceAll('%', '%25')
        .replaceAll('::', ': :');

/** How long a single read (the dispatched pull request) is retried after transient errors. */
export const READ_RETRY_TIMEOUT_MS = 2 * 60_000;

/** Runs `read`, retrying a `TransientGitHubError` every `intervalMs` until `timeoutMs` has passed. */
export const retryTransient = async (
    read,
    {
        timeoutMs = READ_RETRY_TIMEOUT_MS,
        intervalMs = DEFAULT_INTERVAL_MS,
        now = Date.now,
        sleep = delay,
        log = () => undefined,
    } = {},
) => {
    const deadline = now() + timeoutMs;
    for (;;) {
        try {
            return await read();
        } catch (error) {
            if (!(error instanceof TransientGitHubError) || now() + intervalMs > deadline) {
                throw error;
            }
            log(`Retrying: ${error.message}`);
            await sleep(intervalMs);
        }
    }
};

export const assertFullSha = (value, name = 'The commit SHA') => {
    if (typeof value !== 'string' || !FULL_SHA.test(value)) {
        throw new Error(`${name} must be a full 40-character lowercase commit SHA.`);
    }
    return value;
};

/** The preview origin, or an error when the URL is not a Workers version or alias host of chipin-app-preview. */
export const assertPreviewOrigin = value => {
    let url;
    try {
        url = new URL(value);
    } catch {
        throw new Error('The Preview URL is not an absolute URL.');
    }
    if (
        url.protocol !== 'https:' ||
        url.port !== '' ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash ||
        !PREVIEW_HOSTNAME.test(url.hostname)
    ) {
        throw new Error(
            `The Preview URL is not allowlisted (https://<label>-${PREVIEW_WORKER}.${WORKERS_DEV_SUBDOMAIN}.workers.dev/).`,
        );
    }
    return url.origin;
};

/**
 * The origin of a successful status of our Deployment when it is the version preview URL of the payload's version,
 * else undefined.
 */
const versionOrigin = (deployment, status) => {
    const match = VERSION_URL.exec(String(status?.environment_url ?? ''));
    const versionId = deployment?.payload?.version_id;
    if (!match || typeof versionId !== 'string' || match[1] !== versionId.slice(0, 8)) {
        return undefined;
    }
    return assertPreviewOrigin(status.environment_url);
};

/**
 * Decides from the commit's deployments, each with its statuses (newest first, as GitHub lists
 * them): `ready` with the newest successful preview of an exact version URL, `waiting` while none
 * exists yet, `refused` when every upload failed. Only our `Workers Preview – chipin-app`
 * Deployments of chipin-app-preview with a version id, and statuses, created by
 * `github-actions[bot]` count (a hint: the URL is checked against the version host).
 * @param {Array<{ deployment: object, statuses: Array<object> }>} entries
 * @param {string} sha
 */
export const pickPreview = (entries, sha) => {
    const trusted = entries
        .filter(
            ({ deployment }) =>
                deployment?.environment === PREVIEW_ENVIRONMENT &&
                deployment?.creator?.login === ACTIONS_BOT &&
                deployment?.sha === sha &&
                deployment?.payload?.worker === PREVIEW_WORKER &&
                Number.isInteger(deployment?.id),
        )
        .map(({ deployment, statuses }) => ({
            deployment,
            statuses: statuses.filter(status => status?.creator?.login === ACTIONS_BOT),
        }))
        .sort((left, right) => right.deployment.id - left.deployment.id);

    if (trusted.length === 0) {
        return { status: 'waiting', reason: NO_DEPLOYMENT, noDeployment: true };
    }

    for (const { deployment, statuses } of trusted) {
        const latest = statuses[0]?.state;
        // `inactive` after a success: a newer Deployment replaced it, its immutable URL still serves.
        const success =
            (latest === 'success' || latest === 'inactive') &&
            UUID.test(String(deployment?.payload?.version_id))
                ? statuses.find(status => status.state === 'success')
                : undefined;
        const url = success && versionOrigin(deployment, success);
        if (url) {
            return { status: 'ready', url };
        }
    }

    const latest = trusted.map(({ statuses }) => statuses[0]);
    const states = latest.map(status => status?.state ?? 'none');
    if (states.every(state => REFUSED_STATES.has(state))) {
        const description = String(latest[0]?.description ?? 'no description').replace(
            /[\r\n]+/g,
            ' ',
        );
        return {
            status: 'refused',
            reason: `${PREVIEW_ENVIRONMENT} ${states.join(', ')}: ${description}`,
        };
    }
    return { status: 'waiting', reason: `${PREVIEW_ENVIRONMENT} ${states.join(', ')}` };
};

export const createGitHubClient = ({ repository, token, fetchImpl = fetch }) => {
    if (typeof repository !== 'string' || !REPOSITORY.test(repository)) {
        throw new Error('GITHUB_REPOSITORY must be <owner>/<repo>.');
    }
    if (!token) {
        throw new Error('GITHUB_TOKEN is required.');
    }
    const get = path =>
        Promise.resolve()
            .then(() =>
                fetchImpl(`${API}/repos/${repository}${path}`, {
                    headers: { ...API_HEADERS, Authorization: `Bearer ${token}` },
                    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                }),
            )
            .catch(error => {
                // A network error or the request timeout; the message never holds the token.
                throw new TransientGitHubError(
                    `GitHub GET ${path} failed: ${error instanceof Error ? error.name : 'error'}.`,
                );
            })
            .then(response => {
                if (response.status === 429 || response.status >= 500) {
                    throw new TransientGitHubError(
                        `GitHub GET ${path} returned HTTP ${response.status}.`,
                    );
                }
                if (!response.ok) {
                    throw new Error(`GitHub GET ${path} returned HTTP ${response.status}.`);
                }
                return response.json();
            });
    const list = path =>
        get(path).then(value => {
            if (!Array.isArray(value)) {
                throw new Error(`GitHub GET ${path} did not return a list.`);
            }
            return value;
        });

    return {
        repository,
        readPull: number => get(`/pulls/${number}`),
        // GitHub lists a pull request's commits oldest first; one page of 100 covers the recent ones
        // of all but the longest pull requests (when the head is not on it there is no fallback).
        readPullCommits: number => list(`/pulls/${Number(number)}/commits?per_page=100`),
        compareFiles: (base, head) =>
            get(`/compare/${assertFullSha(base)}...${assertFullSha(head)}`).then(comparison => {
                const files = comparison?.files;
                if (!Array.isArray(files)) {
                    throw new Error(`GitHub compare ${base}...${head} returned no file list.`);
                }
                return {
                    // `base...head` compares from their merge base: only `ahead` or `identical`
                    // means `base` is an ancestor of `head` (no force-push in between).
                    status: comparison.status,
                    // GitHub returns at most 300 files; a longer list may hide an app input.
                    complete: files.length < COMPARE_FILE_LIMIT,
                    paths: files.flatMap(file =>
                        [file?.filename, file?.previous_filename].filter(
                            path => typeof path === 'string',
                        ),
                    ),
                };
            }),
        readDeployments: sha =>
            // One environment name (GitHub matches it exactly); one page of 100 covers a commit's
            // uploads (one per build of the commit).
            list(
                `/deployments?sha=${assertFullSha(sha)}&environment=${encodeURIComponent(PREVIEW_ENVIRONMENT)}&per_page=100`,
            ).then(deployments =>
                Promise.all(
                    deployments.map(deployment =>
                        list(`/deployments/${Number(deployment?.id)}/statuses?per_page=100`).then(
                            statuses => ({ deployment, statuses }),
                        ),
                    ),
                ),
            ),
    };
};

/**
 * The commit to test.
 * @param {object} options
 * @param {string} options.eventName `pull_request` or `workflow_dispatch`
 * @param {string} [options.prHeadSha] the pull request head (`pull_request`)
 * @param {string} [options.target] the dispatch input: a pull request number or a full SHA
 * @param {string} options.repository `<owner>/<repo>`
 * @param {(number: string) => Promise<object>} options.readPull
 * @param {(sha: string) => Promise<boolean>} options.isOnBranch
 */
export const resolveTargetSha = async ({
    eventName,
    prHeadSha,
    target,
    repository,
    readPull,
    isOnBranch,
}) => {
    if (eventName === 'pull_request') {
        return assertFullSha(prHeadSha, 'The pull request head');
    }
    if (eventName !== 'workflow_dispatch') {
        throw new Error(`Unsupported event ${String(eventName)}.`);
    }
    const value = typeof target === 'string' ? target.trim() : '';
    if (PULL_NUMBER.test(value)) {
        const pull = await readPull(value);
        if (pull?.head?.repo?.full_name !== repository) {
            throw new Error(`Pull request #${value} does not come from ${repository}.`);
        }
        return assertFullSha(pull.head.sha, `The head of pull request #${value}`);
    }
    if (FULL_SHA.test(value)) {
        if (!(await isOnBranch(value))) {
            throw new Error(`Commit ${value} is not reachable from a branch of ${repository}.`);
        }
        return value;
    }
    throw new Error(
        'target must be a pull request number or a full 40-character lowercase commit SHA.',
    );
};

const COMPARE_FILE_LIMIT = 300;
const ANCESTOR_STATUSES = new Set(['ahead', 'identical']);
const PULL_COMMITS_PAGE = 100;
/** The head and at most this many earlier commits are read on every poll. */
export const MAX_PREVIEW_CANDIDATES = 6;

/**
 * The commits whose app Preview serves the same app build as `head`: `head`, then the earlier
 * commits of the pull request, newest first, while their diff to `head` (GitHub compare) has no app
 * input (`isProjectInput('app', …)` of scripts/deploy-scope.mjs, the rule the Workers build skips by).
 * @param {object} options
 * @param {string} options.head
 * @param {Array<{ sha: string }>} options.commits the pull request's commits, oldest first
 * @param {(base: string, head: string) => Promise<{ status: string, complete: boolean, paths: string[] }>} options.compareFiles
 */
export const previewCandidates = async ({
    head,
    commits,
    compareFiles,
    max = MAX_PREVIEW_CANDIDATES,
}) => {
    assertFullSha(head);
    const shas = commits.map(commit => commit?.sha);
    const candidates = [head];
    for (
        let index = shas.lastIndexOf(head) - 1;
        index >= 0 && candidates.length < max;
        index -= 1
    ) {
        const sha = shas[index];
        if (typeof sha !== 'string' || !FULL_SHA.test(sha)) {
            break;
        }
        const { status, complete, paths } = await compareFiles(sha, head);
        if (
            !ANCESTOR_STATUSES.has(status) ||
            !complete ||
            paths.some(path => isProjectInput('app', path))
        ) {
            break;
        }
        candidates.push(sha);
    }
    return candidates;
};

/**
 * Polls until a candidate's preview is ready (the first candidate in order wins), every candidate
 * was refused (its upload failed), or `timeoutMs` has passed. Returns the commit and its preview.
 */
export const waitForCandidatePreview = async ({
    candidates,
    readDeployments,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    intervalMs = DEFAULT_INTERVAL_MS,
    now = Date.now,
    sleep = delay,
    log = () => undefined,
}) => {
    if (!Array.isArray(candidates) || candidates.length === 0) {
        throw new Error('No commit to find a Preview for.');
    }
    candidates.forEach(sha => assertFullSha(sha));
    const [head] = candidates;
    const label =
        candidates.length === 1
            ? head
            : `${head} or an earlier commit with the same app inputs (${candidates.slice(1).join(', ')})`;
    const deadline = now() + timeoutMs;

    for (;;) {
        const results = [];
        try {
            for (const sha of candidates) {
                const result = pickPreview(await readDeployments(sha), sha);
                if (result.status === 'ready') {
                    return { sha, url: result.url };
                }
                results.push(result);
            }
        } catch (error) {
            if (!(error instanceof TransientGitHubError)) {
                throw error;
            }
            results.push({ status: 'waiting', reason: error.message });
        }
        const reason = results.map(result => result.reason).join('; ');
        if (results.every(result => result.status === 'refused')) {
            throw new PreviewRefusedError(
                `The Workers preview upload of ${label} failed: ${reason}.`,
            );
        }
        if (now() + intervalMs > deadline) {
            throw new Error(
                `No successful Workers preview of ${label} after ${Math.round(timeoutMs / 60_000)} min (${reason}).`,
            );
        }
        log(`Waiting for the Workers preview of ${label}: ${reason}`);
        await sleep(intervalMs);
    }
};

/** Polls until the commit's Preview is ready, failed, or `timeoutMs` has passed. */
export const waitForPreview = async ({ sha, ...options }) => {
    assertFullSha(sha);
    const { url } = await waitForCandidatePreview({ ...options, candidates: [sha] });
    return url;
};

const execFileAsync = promisify(execFile);
const runGit = args => execFileAsync('git', args).then(({ stdout }) => stdout);

/**
 * True when a branch of the repository contains the commit. The workflow's own checkout has every
 * branch (`fetch-depth: 0`, history only); a commit that is on no branch, a fork's included, is
 * unknown there and makes `--contains` fail.
 */
export const createBranchCheck =
    (git = runGit) =>
    sha =>
        git(['branch', '--remotes', '--contains', assertFullSha(sha)]).then(
            branches => branches.trim() !== '',
            () => false,
        );

const readEventFile = async path => JSON.parse(await readFile(path, 'utf8'));

/**
 * The pull request whose earlier commits may stand in for a skipped head Preview: the event's on
 * `pull_request`, the dispatched number on `workflow_dispatch`, else undefined (a dispatched SHA).
 */
export const readPullNumber = async (env, readEvent = readEventFile) => {
    if (env.EVENT_NAME === 'pull_request') {
        const number = (await readEvent(env.GITHUB_EVENT_PATH))?.pull_request?.number;
        return Number.isInteger(number) && number > 0 ? String(number) : undefined;
    }
    const target = typeof env.INPUT_TARGET === 'string' ? env.INPUT_TARGET.trim() : '';
    return env.EVENT_NAME === 'workflow_dispatch' && PULL_NUMBER.test(target) ? target : undefined;
};

/** `previewCandidates` for the pull request, or only `sha` when it cannot be computed. */
const findCandidates = async ({ sha, pullNumber, github, sleep, log }) => {
    if (!pullNumber) {
        return [sha];
    }
    try {
        return await retryTransient(
            async () => {
                const commits = await github.readPullCommits(pullNumber);
                if (commits.length >= PULL_COMMITS_PAGE) {
                    log(
                        `::warning title=Long pull request::#${pullNumber} has ${PULL_COMMITS_PAGE} or more commits; only the first ${PULL_COMMITS_PAGE} are read, so an earlier Preview may not be found.`,
                    );
                }
                return previewCandidates({
                    head: sha,
                    commits,
                    compareFiles: github.compareFiles,
                });
            },
            { sleep, log },
        );
    } catch (error) {
        log(
            `::warning title=Only the head Preview::Earlier commits of #${pullNumber} were not checked: ${error instanceof Error ? error.message : 'error'}`,
        );
        return [sha];
    }
};

/**
 * The pull request's base SHA and head branch, for `pullBuildsApp`: from the event on
 * `pull_request`, from the API for a dispatched number, else undefined.
 */
export const readPullBase = async ({ env, readEvent = readEventFile, readPull }) => {
    let pull;
    if (env.EVENT_NAME === 'pull_request') {
        pull = (await readEvent(env.GITHUB_EVENT_PATH))?.pull_request;
    } else {
        const number = await readPullNumber(env, readEvent);
        pull = number ? await readPull(number) : undefined;
    }
    const baseSha = pull?.base?.sha;
    const headRef = pull?.head?.ref;
    return typeof baseSha === 'string' && FULL_SHA.test(baseSha) && typeof headRef === 'string'
        ? { baseSha, headRef }
        : undefined;
};

/**
 * Whether the pull request as a whole builds an app preview, by the rule the Workers build runs
 * (`decideChanges` of scripts/deploy-scope.mjs) from the merge base of `baseSha` and `head` to
 * `head` on the branch `headRef`, the head commit's `[preview build]` marker included. The checkout
 * has every branch's history (`fetch-depth: 0`); the Dependabot rule reads the lockfile blobs, which
 * the partial clone fetches on demand. An undecidable case builds (the caller then waits for the
 * preview).
 */
export const pullBuildsApp = ({ baseSha, head, headRef, git = runGitSync }) =>
    decideChanges({
        project: 'app',
        ref: headRef,
        base: assertFullSha(baseSha, 'The pull request base'),
        head: assertFullSha(head),
        git,
    });

/**
 * A Dependabot pull request gets no Workers preview except by maintainer dispatch (§5.1), so a
 * `pull_request` run refuses it at once instead of waiting: its author or its head branch.
 */
export const isDependabotPull = pull =>
    pull?.user?.login === DEPENDABOT || String(pull?.head?.ref ?? '').startsWith('dependabot/');

/** The pull request head SHA from the event payload of a `pull_request` run, else undefined. */
export const readPrHeadSha = async (env, readEvent = readEventFile) => {
    if (env.EVENT_NAME !== 'pull_request') {
        return undefined;
    }
    if (!env.GITHUB_EVENT_PATH) {
        throw new Error('GITHUB_EVENT_PATH is required on pull_request.');
    }
    const event = await readEvent(env.GITHUB_EVENT_PATH);
    const sha = event?.pull_request?.head?.sha;
    return typeof sha === 'string' ? sha : undefined;
};

export const main = async ({
    env = process.env,
    readEvent = readEventFile,
    fetchImpl = fetch,
    sleep = delay,
    git = runGit,
    gitSync = runGitSync,
    log = () => undefined,
} = {}) => {
    if (!env.GITHUB_OUTPUT) {
        throw new Error('GITHUB_OUTPUT is required.');
    }
    const github = createGitHubClient({
        repository: env.GITHUB_REPOSITORY,
        token: env.GITHUB_TOKEN,
        fetchImpl,
    });
    // One read per pull request: the target and the pull request check share it.
    const pulls = new Map();
    const readPull = number => {
        if (!pulls.has(number)) {
            pulls.set(
                number,
                retryTransient(() => github.readPull(number), { sleep, log }),
            );
        }
        return pulls.get(number);
    };
    const sha = await resolveTargetSha({
        eventName: env.EVENT_NAME,
        prHeadSha: await readPrHeadSha(env, readEvent),
        target: env.INPUT_TARGET,
        repository: github.repository,
        readPull,
        isOnBranch: createBranchCheck(git),
    });
    log(`Commit: ${sha}`);

    if (env.EVENT_NAME === 'pull_request') {
        const pull = (await readEvent(env.GITHUB_EVENT_PATH))?.pull_request;
        if (isDependabotPull(pull)) {
            log(
                '::notice title=No app preview::A Dependabot pull request gets a Workers preview only by maintainer dispatch (workers-preview.yml with pr and sha); dispatch e2e-sw with the head SHA after that.',
            );
            await appendFile(env.GITHUB_OUTPUT, `skip=true\nrevision=${sha}\nurl=\n`);
            return { sha, url: undefined, skipped: true };
        }
    }

    // A manual override, only on workflow_dispatch: allowlisted, but not tied to the commit.
    const override = env.EVENT_NAME === 'workflow_dispatch' ? env.PREVIEW_URL?.trim() : '';
    let revision = sha;
    let url;
    if (override) {
        url = assertPreviewOrigin(override);
        log(
            `::warning title=Preview not verified::${url} was given by hand and is not checked against ${sha}; the tests of ${sha} run against it.`,
        );
    } else {
        let decision;
        try {
            const pull = await readPullBase({ env, readEvent, readPull });
            decision = pull && pullBuildsApp({ ...pull, head: sha, git: gitSync });
        } catch (error) {
            log(
                `Could not decide whether the pull request builds the app, waiting for its Preview: ${error instanceof Error ? error.message : 'error'}`,
            );
        }
        if (decision && !decision.build) {
            log(
                `::notice title=No app Preview::No app input changed in this pull request (${decision.reason}); the Workers build makes no app preview, so e2e-sw has nothing to test.`,
            );
            await appendFile(env.GITHUB_OUTPUT, `skip=true\nrevision=${sha}\nurl=\n`);
            return { sha, url: undefined, skipped: true };
        }
        const candidates = await findCandidates({
            sha,
            pullNumber: await readPullNumber(env, readEvent),
            github,
            sleep,
            log,
        });
        try {
            ({ sha: revision, url } = await waitForCandidatePreview({
                candidates,
                readDeployments: github.readDeployments,
                sleep,
                log,
            }));
        } catch (error) {
            // A failed upload is not the pull request's fault; a manual run still fails.
            if (!(error instanceof PreviewRefusedError) || env.EVENT_NAME !== 'pull_request') {
                throw error;
            }
            log(
                `::warning title=No app Preview::${annotationText(error.message)} e2e-sw has nothing to test.`,
            );
            await appendFile(env.GITHUB_OUTPUT, `skip=true\nrevision=${sha}\nurl=\n`);
            return { sha, url: undefined, skipped: true };
        }
        if (revision !== sha) {
            log(
                `::notice title=Earlier Preview::${sha} changes no app input after ${revision}; testing ${revision} against ${url}.`,
            );
        }
    }
    await appendFile(env.GITHUB_OUTPUT, `skip=false\nrevision=${revision}\nurl=${url}\n`);
    return { sha: revision, url };
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main({ log: message => process.stdout.write(`${message}\n`) })
        .then(({ url, skipped }) => {
            process.stdout.write(skipped ? 'No app Preview to test.\n' : `Preview: ${url}\n`);
        })
        .catch(error => {
            process.stderr.write(
                `::error title=Preview not resolved::${annotationText(error instanceof Error ? error.message : 'Preview resolution failed.')}\n`,
            );
            process.exitCode = 1;
        });
}
