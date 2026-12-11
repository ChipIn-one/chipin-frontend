import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { WORKERS_PREVIEW_ENVIRONMENTS } from './deployment-environments.mjs';
import { APPS, PR_PATTERN, SHA_PATTERN, WORKERS } from './workers-artifact.mjs';

// The token side of the Workers previews (chipin-frontend#1215, docs/architecture/workers-release-flow.md §5.1 and
// §6.1, DEPLOYMENT.md "Workers previews"). .github/workflows/workers-preview-deploy.yml runs the `master` copy of
// this file in its `workflow_run` jobs. Node built-ins only (no `npm ci` next to the token).
//
// Every value that names the build comes from the `workflow_run` event (passed through `env:`), never from the
// artifact: the SHA is `head_sha`, the PR number is `pull_requests[0].number` or the single open PR of the SHA in
// this repository. A fork PR gets no upload; the only path for it (and for Dependabot) is the maintainer dispatch of
// workers-preview.yml on `master`, whose `run-name` carries the PR and SHA into `display_title`.
//
// Deviation from spec §5.1 "every commit gets its version and its Deployment" (DEPLOYMENT.md "Workers previews"):
// the build of a pull request is cancelled by a newer push to it, and a run whose PR head has moved on is skipped
// with a notice; the newer commit's run uploads instead. master pushes and dispatches are never cancelled.

export const OWNER = 'syllik';
export const BUILD_WORKFLOW_PATH = '.github/workflows/workers-preview.yml';
export const DEPENDABOT = 'dependabot[bot]';
export const DEPENDABOT_BRANCH_PREFIX = 'dependabot/';
/** The build kinds of a Deployment payload `source` (review L8). */
export const SOURCES = Object.freeze(['pr', 'master', 'dispatch']);
export const DISPATCH_TITLE = /^preview-dispatch pr-([1-9][0-9]{0,6}) ([0-9a-f]{40})$/u;
const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;
const ALIAS_PATTERN = /^(?:master|pr-[1-9][0-9]{0,6})$/u;

// --- GitHub REST ---

/** A minimal GitHub REST client over fetch. */
export const createGitHub = ({ token, apiUrl = 'https://api.github.com', fetchImpl = fetch }) => {
    const request = async (method, path, body) => {
        const response = await fetchImpl(`${apiUrl}${path}`, {
            method,
            headers: {
                accept: 'application/vnd.github+json',
                authorization: `Bearer ${token}`,
                'x-github-api-version': '2022-11-28',
                ...(body ? { 'content-type': 'application/json' } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
        });
        if (!response.ok) {
            const error = new Error(`GitHub ${method} ${path}: HTTP ${response.status}`);
            error.status = response.status;
            throw error;
        }
        return response.status === 204 ? null : response.json();
    };
    return {
        get: path => request('GET', path),
        post: (path, body) => request('POST', path, body),
    };
};

/** The open pull requests of this repository whose head repository is this one. */
const sameRepositoryOpenPulls = (pulls, { repository }) =>
    pulls.filter(
        pull =>
            pull?.state === 'open' &&
            pull?.head?.repo?.full_name === repository &&
            pull?.base?.repo?.full_name === repository,
    );

/**
 * The PR of a same-repository `pull_request` run: `workflow_run.pull_requests` when it names exactly one PR with that
 * head, else the API lookup `GET /repos/{repo}/commits/{sha}/pulls` (open, head repository = this one). Returns
 * `{ pr }`, or `{ skip }` when no open PR has that head any more (it moved on, or the PR was closed: the newer run
 * uploads, review L2). More than one open PR with that head SHA is refused (review r2 N-g).
 */
export const lookupPullRequest = async ({ github, repository, sha, eventPulls }) => {
    // workflow_run.pull_requests entries name repositories only by API URL.
    const own = url => typeof url === 'string' && url.endsWith(`/repos/${repository}`);
    const fromEvent = (Array.isArray(eventPulls) ? eventPulls : []).filter(
        pull => pull?.head?.sha === sha && own(pull?.head?.repo?.url) && own(pull?.base?.repo?.url),
    );
    if (fromEvent.length > 1) {
        throw new Error(`More than one pull request has the head ${sha}; refusing`);
    }
    if (fromEvent.length === 1) {
        const number = String(fromEvent[0].number);
        if (!PR_PATTERN.test(number)) throw new Error('The event PR number is malformed');
        return { pr: number };
    }
    const pulls = await github.get(`/repos/${repository}/commits/${sha}/pulls?per_page=100`);
    const open = sameRepositoryOpenPulls(Array.isArray(pulls) ? pulls : [], { repository });
    const exact = open.filter(pull => pull?.head?.sha === sha);
    if (exact.length > 1) {
        throw new Error(`More than one open pull request has the head ${sha}; refusing`);
    }
    if (exact.length === 1) {
        const number = String(exact[0].number);
        if (!PR_PATTERN.test(number)) throw new Error('The PR number is malformed');
        return { pr: number };
    }
    if (open.length > 0) {
        return {
            skip: `the head of ${open.map(pull => `#${pull.number}`).join(', ')} moved on from ${sha}; its newer run uploads`,
        };
    }
    return {
        skip: `no open pull request of this repository has the head ${sha} (closed or merged)`,
    };
};

/**
 * True when `sha` is on `master` of `repository`: the branch tip SHA comes from `git/ref/heads/master`, and compare
 * `<tip>...<sha>` is identical or behind. Never compares by the name `master`, which a tag of that name may shadow
 * (review r2 L1).
 */
export const isOnMaster = async ({ github, repository, sha }) => {
    const ref = await github.get(`/repos/${repository}/git/ref/heads/master`);
    const tip = ref?.object?.sha;
    if (ref?.ref !== 'refs/heads/master' || !SHA_PATTERN.test(String(tip))) {
        throw new Error('The master branch tip is not a full SHA');
    }
    try {
        const comparison = await github.get(`/repos/${repository}/compare/${tip}...${sha}`);
        return comparison?.status === 'identical' || comparison?.status === 'behind';
    } catch (error) {
        if (error?.status === 404 || error?.status === 422) return false;
        throw error;
    }
};

/**
 * Decides what the token job does for a `workflow_run` event. Returns `{ kind: 'skip', reason }` or
 * `{ kind: 'pr' | 'dispatch' | 'master', sha, pr }` (`pr` is '' for `master`). Throws when the event must fail the
 * run (a malformed value, an ambiguous PR, a dispatch that breaks a rule).
 * @param {object} options
 * @param {Record<string, string | undefined>} options.env the event values, set through `env:` in the workflow
 * @param {ReturnType<typeof createGitHub>} options.github
 */
export const resolveEvent = async ({ env, github }) => {
    const repository = env.REPOSITORY ?? '';
    if (!REPOSITORY_PATTERN.test(repository)) throw new Error('REPOSITORY is malformed');
    if (env.WORKFLOW_PATH !== BUILD_WORKFLOW_PATH) {
        // Any workflow named "Workers preview" (a fork's, a branch's) triggers this run: no upload, no red run.
        return {
            kind: 'skip',
            reason: `the run is of ${String(env.WORKFLOW_PATH)}, not ${BUILD_WORKFLOW_PATH}`,
        };
    }
    if (env.CONCLUSION !== 'success') {
        return { kind: 'skip', reason: `the build run concluded ${String(env.CONCLUSION)}` };
    }
    const headSha = env.HEAD_SHA ?? '';
    if (!SHA_PATTERN.test(headSha)) throw new Error('The event head SHA is not a full SHA');
    const sameRepository = env.HEAD_REPOSITORY === repository;
    const event = env.EVENT ?? '';
    const actors = [env.ACTOR, env.TRIGGERING_ACTOR];

    if (event === 'workflow_dispatch') {
        // The maintainer dispatch (review r2 N-j): only the owner, only on master of this repository.
        if (env.HEAD_BRANCH !== 'master' || !sameRepository) {
            throw new Error('A dispatched preview must run on master of this repository');
        }
        if (!actors.every(actor => actor === OWNER)) {
            throw new Error(`A dispatched preview must be started by ${OWNER}`);
        }
        const match = DISPATCH_TITLE.exec(env.DISPLAY_TITLE ?? '');
        if (!match)
            throw new Error('The dispatched run name is not "preview-dispatch pr-<pr> <sha>"');
        const [, pr, sha] = match;
        const pull = await github.get(`/repos/${repository}/pulls/${pr}`);
        if (pull?.state !== 'open') throw new Error(`Pull request #${pr} is not open`);
        if (pull?.base?.repo?.full_name !== repository) {
            throw new Error(`Pull request #${pr} does not target this repository`);
        }
        if (pull?.head?.sha !== sha) {
            throw new Error(`The head of #${pr} moved from ${sha} to ${String(pull?.head?.sha)}`);
        }
        const fork = pull?.head?.repo?.full_name;
        if (typeof fork !== 'string' || !REPOSITORY_PATTERN.test(fork)) {
            throw new Error(`The head repository of #${pr} is unknown`);
        }
        return { kind: 'dispatch', sha, pr, headRepository: fork };
    }

    // Dependabot: its runs get no secrets; the same is expected of a workflow_run chained from them (Q15). Its PRs
    // get a preview only by maintainer dispatch, whatever GitHub does.
    // A Dependabot branch counts even when a person pushed to it (review L6); its PR author is checked below.
    const dependabotSkip = {
        kind: 'skip',
        reason: 'a Dependabot pull request or run; dispatch workers-preview.yml with pr and sha for a preview',
    };
    if (
        actors.includes(DEPENDABOT) ||
        String(env.HEAD_BRANCH ?? '').startsWith(DEPENDABOT_BRANCH_PREFIX)
    ) {
        return dependabotSkip;
    }
    if (!sameRepository) {
        return {
            kind: 'skip',
            reason: 'a fork pull request; dispatch workers-preview.yml with pr and sha after reading the diff',
        };
    }
    if (event === 'push') {
        // master → chipin-*-dev only for a same-repository push to master (§6.1).
        if (env.HEAD_BRANCH !== 'master') {
            return { kind: 'skip', reason: `a push to ${String(env.HEAD_BRANCH)}, not master` };
        }
        // head_branch alone is not proof (a tag named master reports it too, review L7).
        if (!(await isOnMaster({ github, repository, sha: headSha }))) {
            return { kind: 'skip', reason: `${headSha} is not on master` };
        }
        return { kind: 'master', sha: headSha, pr: '' };
    }
    if (event === 'pull_request') {
        let eventPulls = [];
        try {
            eventPulls = JSON.parse(env.PULL_REQUESTS || '[]');
        } catch {
            throw new Error('PULL_REQUESTS is not JSON');
        }
        const found = await lookupPullRequest({ github, repository, sha: headSha, eventPulls });
        if (found.skip) return { kind: 'skip', reason: found.skip };
        const pull = await github.get(`/repos/${repository}/pulls/${found.pr}`);
        if (pull?.user?.login === DEPENDABOT) return dependabotSkip;
        if (pull?.state !== 'open' || pull?.head?.sha !== headSha) {
            return {
                kind: 'skip',
                reason: `the head of #${found.pr} moved on from ${headSha} (or it closed); its newer run uploads`,
            };
        }
        return { kind: 'pr', sha: headSha, pr: found.pr };
    }
    throw new Error(`Unexpected event ${event || '(none)'}`);
};

// --- Wrangler JSON outputs ---

const parseJson = (text, what) => {
    try {
        return JSON.parse(text);
    } catch {
        throw new Error(`${what} is not JSON`);
    }
};

const SHA_IN_TEXT = /\b([0-9a-f]{40})\b/u;

/** The full SHA named in a version's `workers/message` annotation, or ''. */
export const versionSha = version => {
    const message = version?.annotations?.['workers/message'];
    return typeof message === 'string' ? (SHA_IN_TEXT.exec(message)?.[1] ?? '') : '';
};

/** The version at 100% of `wrangler deployments status --json`, or '' (none, or a split). */
export const activeVersion = text => {
    const status = parseJson(text, 'The deployment status');
    const versions = Array.isArray(status?.versions) ? status.versions : [];
    return versions.length === 1 && versions[0]?.percentage === 100
        ? String(versions[0].version_id ?? '')
        : '';
};

// --- Deploy retry (chipin-frontend#1328) ---

/**
 * `wrangler versions deploy` of a version uploaded moments before may fail with Cloudflare error 100146 ("The
 * requested Worker version could not be found"): the API is eventually consistent right after an upload. The dev
 * deploy steps retry only that error, at most `attempts` times in all, `delaySeconds` apart; any other failure fails
 * the step at once.
 */
export const DEPLOY_RETRY = Object.freeze({ code: 100146, attempts: 3, delaySeconds: 10 });
const NOT_YET_VISIBLE = new RegExp(`\\bcode: ${DEPLOY_RETRY.code}\\b`, 'u');

/** Whether a failed `versions deploy` with combined output `output` on attempt `attempt` (1-based) is retried. */
export const deployRetry = (output, attempt) =>
    Number.isInteger(attempt) &&
    attempt >= 1 &&
    attempt < DEPLOY_RETRY.attempts &&
    NOT_YET_VISIBLE.test(String(output ?? ''));

/** The message suffix that marks the upload that moved `alias`. */
export const aliasMessage = (base, alias) => `${base} alias ${alias}`;

/**
 * The SHA of the newest version whose message marks a move of `alias` (from `wrangler versions list --json`), or ''
 * when none is listed (then the move goes ahead).
 */
export const aliasSha = (text, alias) => {
    const versions = parseJson(text, 'The version list');
    const marked = (Array.isArray(versions) ? versions : [])
        .filter(version =>
            String(version?.annotations?.['workers/message'] ?? '').endsWith(` alias ${alias}`),
        )
        .sort((left, right) =>
            String(right?.metadata?.created_on ?? '').localeCompare(
                String(left?.metadata?.created_on ?? ''),
            ),
        );
    return marked.length > 0 ? versionSha(marked[0]) : '';
};

/** The app of a preview Worker name, or throws. */
const previewApp = worker => {
    const app = APPS.find(name => WORKERS[name].preview === worker);
    if (!app) throw new Error(`${String(worker)} is not a preview Worker`);
    return app;
};

/**
 * The fallback when no version in the `versions list` window marks a move of `alias` (review L3: the list is
 * bounded): the SHA of the newest other successful upload for that alias, from our `Workers Preview – <app>`
 * Deployments (payload `alias_url` of this alias and Worker, a version id), or ''. It is only reported, never used to
 * skip (review r2 L2): an upload is not a move, and its own move may have been cancelled as a pending job of the
 * alias's concurrency group, so skipping on it could leave the alias stale. See `aliasLive`.
 */
export const aliasDeploymentSha = async ({ github, repository, worker, alias, sha }) => {
    const environment = WORKERS_PREVIEW_ENVIRONMENTS[previewApp(worker)];
    if (!ALIAS_PATTERN.test(String(alias))) throw new Error(`Malformed alias ${String(alias)}`);
    const deployments = await github.get(
        `/repos/${repository}/deployments?environment=${encodeURIComponent(environment)}&per_page=100`,
    );
    const prefix = `https://${alias}-${worker}.`;
    const newest = (Array.isArray(deployments) ? deployments : [])
        .filter(
            deployment =>
                deployment?.environment === environment &&
                SHA_PATTERN.test(String(deployment?.sha)) &&
                deployment.sha !== sha &&
                deployment?.payload?.worker === worker &&
                // The Deployment's status is not read: a failed upload is excluded only because
                // writePreviewDeployment records it with `version_id: null`.
                typeof deployment?.payload?.version_id === 'string' &&
                String(deployment?.payload?.alias_url ?? '').startsWith(prefix),
        )
        .sort((left, right) =>
            String(right?.created_at ?? '').localeCompare(String(left?.created_at ?? '')),
        );
    return newest.length > 0 ? newest[0].sha : '';
};

/**
 * What is live on `alias` for the descendant rule: `{ liveSha, fallbackSha }`. `liveSha` is the SHA of the newest
 * version marked as a move of the alias in `versions list` (the only source that may skip a move), else ''.
 * `fallbackSha` is the Deployments fallback (`aliasDeploymentSha`), looked up only when no marked move is listed and
 * only reported: with it the move goes ahead (review r2 L2).
 */
export const aliasLive = async ({ text, alias, github, repository, worker, sha }) => {
    const liveSha = aliasSha(text, alias);
    if (liveSha) return { liveSha, fallbackSha: '' };
    const fallbackSha = await aliasDeploymentSha({ github, repository, worker, alias, sha });
    return { liveSha: '', fallbackSha };
};

// --- Ordering ---

/**
 * True when `liveSha` (what a traffic target serves now) is `sha` or one of its descendants: then the traffic step
 * is skipped, so an older run that finishes late never moves the target back (§5.1). Uses the compare API
 * (`GET /repos/{repo}/compare/{sha}...{liveSha}`: `ahead` or `identical`), the same answer as
 * `git merge-base --is-ancestor sha liveSha` without a history checkout next to the token.
 */
export const liveIsDescendant = async ({
    github,
    repository,
    sha,
    liveSha,
    warn = message => process.stdout.write(`::warning::${message}\n`),
}) => {
    if (!liveSha) return false;
    if (!SHA_PATTERN.test(sha) || !SHA_PATTERN.test(liveSha)) {
        throw new Error('The compared SHAs must be full SHAs');
    }
    if (liveSha === sha) return true;
    let comparison;
    try {
        comparison = await github.get(`/repos/${repository}/compare/${sha}...${liveSha}`);
    } catch (error) {
        // A live SHA unknown to the repository (a manual deploy, a garbage-collected fork commit) must not block
        // every later move (review L4): not a descendant, so the move goes ahead.
        if (error?.status === 404 || error?.status === 422) {
            warn(`Cannot compare ${sha} with the live ${liveSha} (HTTP ${error.status}); moving`);
            return false;
        }
        throw error;
    }
    return comparison?.status === 'ahead' || comparison?.status === 'identical';
};

/** Which artifacts of the build run exist (a run whose scope built nothing has none). */
export const runArtifacts = async ({ github, repository, runId, sha }) => {
    if (!/^[1-9][0-9]*$/u.test(String(runId))) throw new Error('The run id is malformed');
    const response = await github.get(
        `/repos/${repository}/actions/runs/${runId}/artifacts?per_page=100`,
    );
    const names = (response?.artifacts ?? [])
        .filter(artifact => artifact?.expired !== true)
        .map(artifact => artifact?.name);
    return {
        preview: names.includes(`workers-preview-${sha}`),
        development: names.includes(`workers-development-${sha}`),
    };
};

// --- Deployments ---

/**
 * Writes our GitHub Deployment of a preview upload for the event's head SHA, then its status: `success` with the
 * immutable version preview URL, or `failure`.
 */
export const writePreviewDeployment = async ({
    github,
    repository,
    app,
    sha,
    worker,
    versionId,
    previewUrl,
    aliasUrl,
    state,
    logUrl,
    source,
}) => {
    const environment = WORKERS_PREVIEW_ENVIRONMENTS[app];
    if (!environment) throw new Error(`Unknown app ${String(app)}`);
    if (!SOURCES.includes(source)) throw new Error(`Unknown source ${String(source)}`);
    if (!SHA_PATTERN.test(sha)) throw new Error('The SHA is not a full SHA');
    if (state !== 'success' && state !== 'failure') throw new Error(`Unknown state ${state}`);
    const deployment = await github.post(`/repos/${repository}/deployments`, {
        ref: sha,
        environment,
        transient_environment: true,
        production_environment: false,
        required_contexts: [],
        auto_merge: false,
        description: `${worker} ${versionId || 'upload failed'}`.slice(0, 140),
        payload: {
            worker,
            version_id: versionId || null,
            alias_url: aliasUrl || null,
            source,
        },
    });
    if (!Number.isInteger(deployment?.id)) throw new Error('GitHub returned no Deployment id');
    await github.post(`/repos/${repository}/deployments/${deployment.id}/statuses`, {
        state,
        log_url: logUrl,
        ...(state === 'success' ? { environment_url: previewUrl } : {}),
        description: state === 'success' ? 'Workers version uploaded' : 'Workers upload failed',
    });
    return deployment.id;
};

// --- CLI ---

const writeOutputs = (env, values) => {
    const text = Object.entries(values)
        .map(([key, value]) => `${key}=${value}\n`)
        .join('');
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, text);
    process.stdout.write(text);
};

export const main = async ({ argv = process.argv.slice(2), env = process.env, github } = {}) => {
    const client =
        github ??
        createGitHub({ token: env.GITHUB_TOKEN ?? '', apiUrl: env.GITHUB_API_URL || undefined });
    const [command, ...args] = argv;
    switch (command) {
        case 'resolve': {
            const result = await resolveEvent({ env, github: client });
            if (result.kind === 'skip') {
                process.stdout.write(`::notice::No Workers upload: ${result.reason}\n`);
                writeOutputs(env, { kind: 'skip' });
                return result;
            }
            const message =
                result.kind === 'master'
                    ? `master ${result.sha}`
                    : `PR #${result.pr} ${result.sha}`;
            writeOutputs(env, {
                kind: result.kind,
                sha: result.sha,
                sha12: result.sha.slice(0, 12),
                pr: result.pr,
                alias: result.kind === 'master' ? 'master' : `pr-${result.pr}`,
                message,
            });
            return result;
        }
        case 'deployment': {
            const id = await writePreviewDeployment({
                github: client,
                repository: env.REPOSITORY ?? '',
                app: env.APP,
                sha: env.SHA ?? '',
                worker: env.WORKER ?? '',
                versionId: env.VERSION_ID ?? '',
                previewUrl: env.PREVIEW_URL ?? '',
                aliasUrl: env.ALIAS_URL ?? '',
                state: env.STATE ?? '',
                logUrl: env.LOG_URL ?? '',
                source: env.SOURCE,
            });
            writeOutputs(env, { deployment_id: id });
            return id;
        }
        case 'artifacts': {
            const found = await runArtifacts({
                github: client,
                repository: env.REPOSITORY ?? '',
                runId: env.RUN_ID ?? '',
                sha: env.SHA ?? '',
            });
            writeOutputs(env, {
                has_preview: String(found.preview),
                has_development: String(found.development),
            });
            return found;
        }
        case 'descendant': {
            const skip = await liveIsDescendant({
                github: client,
                repository: env.REPOSITORY ?? '',
                sha: env.SHA ?? '',
                liveSha: env.LIVE_SHA ?? '',
            });
            if (skip) {
                process.stdout.write(
                    `::notice::Skipped: ${env.LIVE_SHA} is already live there and descends from ${env.SHA}\n`,
                );
            }
            writeOutputs(env, { skip: String(skip) });
            return skip;
        }
        // version-sha <versions-view.json>: the full SHA named in the version's message, or ''.
        case 'version-sha': {
            const sha = versionSha(parseJson(readFileSync(args[0], 'utf8'), 'The version'));
            writeOutputs(env, { live_sha: sha });
            return sha;
        }
        // active-version <deployments-status.json>: the version at 100%, or ''.
        case 'active-version': {
            const id = activeVersion(readFileSync(args[0], 'utf8'));
            writeOutputs(env, { version_id: id });
            return id;
        }
        // alias-sha <versions-list.json> <alias>: the SHA of the newest move of the alias in the list, or ''. When
        // none is listed, the newest other upload for the alias from the Deployments (WORKER, SHA) is only reported
        // (fallback_sha) and the move goes ahead (review r2 L2).
        case 'alias-sha': {
            const { liveSha, fallbackSha } = await aliasLive({
                text: readFileSync(args[0], 'utf8'),
                alias: args[1],
                github: client,
                repository: env.REPOSITORY ?? '',
                worker: env.WORKER,
                sha: env.SHA ?? '',
            });
            if (fallbackSha) {
                process.stdout.write(
                    `::notice::No move of ${args[1]} in the version list; the newest upload for it is ${fallbackSha}, moving anyway\n`,
                );
            }
            writeOutputs(env, { live_sha: liveSha, fallback_sha: fallbackSha });
            return liveSha;
        }
        // deploy-retry <deploy-output.log> <attempt>: retry=true only for Cloudflare error 100146 before the last
        // attempt (DEPLOY_RETRY); the step fails at once on retry=false.
        case 'deploy-retry': {
            const retry = deployRetry(readFileSync(args[0], 'utf8'), Number(args[1]));
            writeOutputs(env, { retry: String(retry) });
            return retry;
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
