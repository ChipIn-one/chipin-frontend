import { appendFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import {
    APP_PREVIEW_HOST,
    PREVIEW_PIN_ENVIRONMENT,
    WORKERS_PREVIEW_ENVIRONMENTS,
} from './deployment-environments.mjs';
import { PR_PATTERN, SHA_PATTERN, WORKERS, WORKERS_DEV_SUBDOMAIN } from './workers-artifact.mjs';
import { createGitHub } from './workers-preview-deploy.mjs';

// The pin of the fixed preview host app-preview.chipin.one (chipin-frontend#1215,
// docs/architecture/workers-release-flow.md §5.3, DEPLOYMENT.md "Workers previews"), run by
// .github/workflows/workers-preview-pin.yml from master. Node built-ins and git only.
//
// 1. Refuses a fork pull request and a SHA that is on no branch of this repository.
// 2. Resolves the SHA's `Workers Preview – chipin-app` Deployment (a hint) and verifies the version on Cloudflare: the
//    version exists on chipin-app-preview with the tag sha12 and a message naming the full SHA.
// 3. Refuses to replace an open release QA pin (an open QA Issue, or a prepare-release-qa.yml run still in progress)
//    unless `force` is set; a forced replace is logged in the QA Issue.
// 4. The workflow runs `wrangler versions deploy <version_id>@100 --env preview` (no rebuild).
// 5. Records a Deployment `Preview pin – app-preview.chipin.one`, so the pinned SHA shows on the repository page.

export const PIN_WORKER = WORKERS.app.preview;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
/** The immutable version preview URL of chipin-app-preview on the account's workers.dev subdomain. */
export const PIN_PREVIEW_URL = new RegExp(
    `^https://([0-9a-f]{8})-${PIN_WORKER}\\.${WORKERS_DEV_SUBDOMAIN}\\.workers\\.dev$`,
    'u',
);
/**
 * Payload sources ranked first (review L8): a `master` or dispatched build always ran on a GitHub-hosted runner; a
 * `pr` build (or one without a source) may have run on the self-hosted runner.
 */
const PREFERRED_SOURCES = new Set(['master', 'dispatch']);

const runGit = args =>
    execFileSync('git', args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });

/** The SHA to pin from the dispatch input (a PR number or a full SHA), after the fork and branch rules. */
export const resolveTarget = async ({ target, github, repository, git = runGit }) => {
    const value = String(target ?? '').trim();
    let sha;
    let pr = '';
    if (PR_PATTERN.test(value)) {
        const pull = await github.get(`/repos/${repository}/pulls/${value}`);
        if (pull?.head?.repo?.full_name !== repository) {
            throw new Error(
                `#${value} comes from a fork (or its head repository is gone); refusing`,
            );
        }
        sha = String(pull?.head?.sha ?? '');
        pr = value;
    } else if (SHA_PATTERN.test(value)) {
        sha = value;
    } else {
        throw new Error('target must be a pull request number or a full lowercase SHA');
    }
    if (!SHA_PATTERN.test(sha)) throw new Error('The resolved SHA is malformed');
    let branches = '';
    try {
        branches = git(['branch', '--remotes', '--contains', sha]).trim();
    } catch {
        branches = '';
    }
    if (!branches) throw new Error(`${sha} is on no branch of this repository; refusing`);
    return { sha, pr };
};

/**
 * The version id of the newest `success` Deployment `Workers Preview – chipin-app` of `sha` whose URL and payload
 * have the exact shape the deploy workflow writes, a payload source `master` or `dispatch` first. A hint only: the
 * caller verifies it on Cloudflare.
 */
export const findPreviewVersion = async ({ github, repository, sha }) => {
    const environment = encodeURIComponent(WORKERS_PREVIEW_ENVIRONMENTS.app);
    const deployments = await github.get(
        `/repos/${repository}/deployments?sha=${sha}&environment=${environment}&per_page=100`,
    );
    const rank = deployment => (PREFERRED_SOURCES.has(deployment?.payload?.source) ? 0 : 1);
    const sorted = (Array.isArray(deployments) ? deployments : []).sort(
        (left, right) =>
            rank(left) - rank(right) ||
            String(right?.created_at ?? '').localeCompare(String(left?.created_at ?? '')),
    );
    for (const deployment of sorted) {
        if (
            deployment?.sha !== sha ||
            deployment?.environment !== WORKERS_PREVIEW_ENVIRONMENTS.app
        ) {
            continue;
        }
        const versionId = deployment?.payload?.version_id;
        if (deployment?.payload?.worker !== PIN_WORKER || !UUID_PATTERN.test(String(versionId))) {
            continue;
        }
        const statuses = await github.get(
            `/repos/${repository}/deployments/${deployment.id}/statuses?per_page=1`,
        );
        const latest = Array.isArray(statuses) ? statuses[0] : undefined;
        const match = PIN_PREVIEW_URL.exec(String(latest?.environment_url ?? ''));
        if (latest?.state === 'success' && match && match[1] === versionId.slice(0, 8)) {
            return versionId;
        }
    }
    throw new Error(`No successful ${WORKERS_PREVIEW_ENVIRONMENTS.app} Deployment for ${sha}`);
};

/** Checks `wrangler versions view <id> --env preview --json`: the id, the tag sha12 and the full SHA in the message. */
export const verifyVersion = (text, { versionId, sha }) => {
    let version;
    try {
        version = JSON.parse(text);
    } catch {
        throw new Error('The version view is not JSON');
    }
    if (version?.id !== versionId) throw new Error(`Cloudflare has no version ${versionId}`);
    const tag = version?.annotations?.['workers/tag'];
    const message = String(version?.annotations?.['workers/message'] ?? '');
    if (tag !== sha.slice(0, 12)) {
        throw new Error(`Version ${versionId} has the tag ${String(tag)}, not ${sha.slice(0, 12)}`);
    }
    if (!new RegExp(`(^|\\s)${sha}(\\s|$)`, 'u').test(message)) {
        throw new Error(`The message of version ${versionId} does not name ${sha}`);
    }
    return version;
};

/** Only a workflow of this repository (GITHUB_TOKEN) writes the pin record; anything else is ignored. */
export const PIN_RECORD_CREATOR = 'github-actions[bot]';
/** The workflow that pins a release QA candidate; its in-progress run holds the lock before the QA Issue exists. */
export const RELEASE_QA_WORKFLOW_PATH = '.github/workflows/prepare-release-qa.yml';
const RUN_ID_PATTERN = /^[1-9][0-9]*$/u;

/** The newest `Preview pin` Deployments, newest first (GitHub lists Deployments by creation, newest first). */
export const pinRecordsPath = repository =>
    `/repos/${repository}/deployments?environment=${encodeURIComponent(PREVIEW_PIN_ENVIRONMENT)}&per_page=30`;

/**
 * A `Preview pin` Deployment written by `recordPin`: created by github-actions[bot] with the payload shape it writes
 * (the worker and a UUID version id). Records posted with a personal token or an app, or with another shape, are
 * skipped; a same-repository branch workflow can still post one as github-actions[bot] (the population spec §5.2
 * accepts).
 */
export const isPinRecord = deployment =>
    deployment?.creator?.login === PIN_RECORD_CREATOR &&
    deployment?.environment === PREVIEW_PIN_ENVIRONMENT &&
    SHA_PATTERN.test(String(deployment?.sha ?? '')) &&
    deployment?.payload?.worker === PIN_WORKER &&
    UUID_PATTERN.test(String(deployment?.payload?.version_id ?? ''));

/** The newest valid pin record of a `pinRecordsPath` listing, or undefined. */
export const newestPinRecord = deployments =>
    (Array.isArray(deployments) ? deployments : []).find(isPinRecord);

/**
 * The open release QA pin, if the current pin is one: the newest valid `Preview pin` record with payload source
 * `release-qa` and either an open QA Issue, or no Issue yet and its prepare-release-qa.yml run (`run_id`) still in
 * progress (the `pin` job records the pin in the pin concurrency group; `record-pin` adds the Issue at the end of the
 * run). Refuses to replace it unless `force`; returns the Issue number to log in (null when the round has none yet).
 */
export const checkReleaseQaPin = async ({ github, repository, force, warn = () => {} }) => {
    const current = newestPinRecord(await github.get(pinRecordsPath(repository)));
    if (current?.payload?.source !== 'release-qa') return null;
    const { issue, run_id: runId } = current.payload;
    if (issue !== undefined && issue !== null) {
        if (!Number.isInteger(issue) || issue < 1) return null;
        const qaIssue = await github.get(`/repos/${repository}/issues/${issue}`);
        if (qaIssue?.state !== 'open') return null;
        if (!force) {
            throw new Error(
                `app-preview.chipin.one is pinned for the open release QA Issue #${issue}; dispatch with force to replace it`,
            );
        }
        return issue;
    }
    if (!Number.isInteger(runId) || runId < 1) return null;
    const run = await github.get(`/repos/${repository}/actions/runs/${runId}`);
    if (run?.path !== RELEASE_QA_WORKFLOW_PATH || run?.status === 'completed') return null;
    if (!force) {
        throw new Error(
            `app-preview.chipin.one is pinned by the release QA round in progress (run ${runId}); dispatch with force to replace it`,
        );
    }
    warn(
        `Replacing the pin of the release QA round in progress (run ${runId}); it has no QA Issue yet, so its record-pin job will fail and the round must be pinned again.`,
    );
    return null;
};

/**
 * Records the pin as a Deployment `Preview pin – app-preview.chipin.one` of `sha`. `source` is `manual`
 * (workers-preview-pin.yml) or `release-qa` (prepare-release-qa.yml, with its run id in `runId`): the `pin` job
 * records it without an Issue right after the pin, and `record-pin` records it again with the QA Issue number in
 * `issue`, only while the newest pin record is still this run's pin of the same SHA and version. `checkReleaseQaPin`
 * reads both to protect the round's pin.
 */
export const recordPin = async ({
    github,
    repository,
    sha,
    pr,
    versionId,
    logUrl,
    source = 'manual',
    issue = '',
    runId = '',
}) => {
    let qaIssue = null;
    let qaRun = null;
    if (source === 'release-qa') {
        if (!RUN_ID_PATTERN.test(String(runId))) throw new Error('RUN_ID is malformed');
        qaRun = Number(runId);
        if (issue !== '' && !RUN_ID_PATTERN.test(String(issue))) {
            throw new Error('ISSUE is malformed');
        }
        qaIssue = issue === '' ? null : Number(issue);
    } else if (source !== 'manual') {
        throw new Error('SOURCE must be manual or release-qa');
    }
    if (!SHA_PATTERN.test(String(sha))) throw new Error('SHA is malformed');
    if (!UUID_PATTERN.test(String(versionId))) throw new Error('VERSION_ID is malformed');
    if (qaIssue) {
        const current = newestPinRecord(await github.get(pinRecordsPath(repository)));
        if (
            current?.payload?.source !== 'release-qa' ||
            current?.payload?.run_id !== qaRun ||
            current?.payload?.version_id !== versionId ||
            current?.sha !== sha
        ) {
            throw new Error(
                `app-preview.chipin.one was re-pinned during the round (newest pin ${String(current?.sha)}, version ${String(current?.payload?.version_id)}); QA Issue #${qaIssue} names a pin that is gone: pin the candidate again before testing`,
            );
        }
    }
    const deployment = await github.post(`/repos/${repository}/deployments`, {
        ref: sha,
        environment: PREVIEW_PIN_ENVIRONMENT,
        transient_environment: false,
        production_environment: false,
        required_contexts: [],
        auto_merge: false,
        description: `${PIN_WORKER} ${versionId}`,
        payload: {
            worker: PIN_WORKER,
            version_id: versionId,
            source,
            pr: pr || null,
            ...(qaRun ? { run_id: qaRun } : {}),
            ...(qaIssue ? { issue: qaIssue } : {}),
        },
    });
    if (!Number.isInteger(deployment?.id)) throw new Error('GitHub returned no Deployment id');
    await github.post(`/repos/${repository}/deployments/${deployment.id}/statuses`, {
        state: 'success',
        environment_url: `https://${APP_PREVIEW_HOST}`,
        log_url: logUrl,
        description: `Pinned ${sha.slice(0, 12)}`,
        auto_inactive: true,
    });
    return deployment.id;
};

const writeOutputs = (env, values) => {
    const text = Object.entries(values)
        .map(([key, value]) => `${key}=${value}\n`)
        .join('');
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, text);
    process.stdout.write(text);
};

export const main = async ({
    argv = process.argv.slice(2),
    env = process.env,
    github,
    git,
} = {}) => {
    const client =
        github ??
        createGitHub({ token: env.GITHUB_TOKEN ?? '', apiUrl: env.GITHUB_API_URL || undefined });
    const repository = env.REPOSITORY ?? '';
    const [command, ...args] = argv;
    switch (command) {
        case 'resolve': {
            const result = await resolveTarget({
                target: env.TARGET,
                github: client,
                repository,
                ...(git ? { git } : {}),
            });
            writeOutputs(env, { sha: result.sha, sha12: result.sha.slice(0, 12), pr: result.pr });
            return result;
        }
        case 'find': {
            const versionId = await findPreviewVersion({
                github: client,
                repository,
                sha: env.SHA,
            });
            writeOutputs(env, { version_id: versionId });
            return versionId;
        }
        case 'verify': {
            verifyVersion(readFileSync(args[0], 'utf8'), {
                versionId: env.VERSION_ID ?? '',
                sha: env.SHA ?? '',
            });
            return true;
        }
        case 'qa-pin': {
            const issue = await checkReleaseQaPin({
                github: client,
                repository,
                force: env.FORCE === 'true',
                warn: message => process.stderr.write(`::warning::${message}\n`),
            });
            writeOutputs(env, { qa_issue: issue ?? '' });
            return issue;
        }
        case 'log-force': {
            if (
                !/^[1-9][0-9]*$/u.test(String(env.QA_ISSUE)) ||
                !SHA_PATTERN.test(String(env.SHA))
            ) {
                throw new Error('QA_ISSUE or SHA is malformed');
            }
            await client.post(`/repos/${repository}/issues/${env.QA_ISSUE}/comments`, {
                body: `app-preview.chipin.one was re-pinned with \`force\` to \`${env.SHA}\` (version \`${env.VERSION_ID}\`) by ${env.ACTOR}: ${env.LOG_URL}. The release QA pin of this round is gone; pin the candidate again before testing.`,
            });
            return true;
        }
        case 'record': {
            const id = await recordPin({
                github: client,
                repository,
                sha: env.SHA ?? '',
                pr: env.PR ?? '',
                versionId: env.VERSION_ID ?? '',
                logUrl: env.LOG_URL ?? '',
                source: env.SOURCE || 'manual',
                issue: env.ISSUE ?? '',
                runId: env.RUN_ID ?? '',
            });
            writeOutputs(env, { deployment_id: id });
            return id;
        }
        default:
            throw new Error(`Unknown command ${String(command)}`);
    }
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main().catch(error => {
        process.stderr.write(
            `::error::${error instanceof Error ? error.message : String(error)}\n`,
        );
        process.exitCode = 1;
    });
}
