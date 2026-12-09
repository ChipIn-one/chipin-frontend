import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { WORKERS_PREVIEW_ENVIRONMENTS } from './deployment-environments.mjs';
import { PR_PATTERN, SHA_PATTERN } from './workers-artifact.mjs';

// The token side of the Workers previews (chipin-frontend#1215, docs/architecture/workers-release-flow.md §5.1 and
// §6.1, DEPLOYMENT.md "Workers previews"). .github/workflows/workers-preview-deploy.yml runs the `master` copy of
// this file in its `workflow_run` jobs. Node built-ins only (no `npm ci` next to the token).
//
// Every value that names the build comes from the `workflow_run` event (passed through `env:`), never from the
// artifact: the SHA is `head_sha`, the PR number is `pull_requests[0].number` or the single open PR of the SHA in
// this repository. A fork PR gets no upload; the only path for it (and for Dependabot) is the maintainer dispatch of
// workers-preview.yml on `master`, whose `run-name` carries the PR and SHA into `display_title`.

export const OWNER = 'syllik';
export const BUILD_WORKFLOW_PATH = '.github/workflows/workers-preview.yml';
export const DEPENDABOT = 'dependabot[bot]';
export const DISPATCH_TITLE = /^preview-dispatch pr-([1-9][0-9]{0,6}) ([0-9a-f]{40})$/u;
const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;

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
            throw new Error(`GitHub ${method} ${path}: HTTP ${response.status}`);
        }
        return response.status === 204 ? null : response.json();
    };
    return {
        get: path => request('GET', path),
        post: (path, body) => request('POST', path, body),
    };
};

/** The open pull requests of this repository whose head is `sha` in this repository. */
const sameRepositoryOpenPulls = (pulls, { sha, repository }) =>
    pulls.filter(
        pull =>
            pull?.state === 'open' &&
            pull?.head?.sha === sha &&
            pull?.head?.repo?.full_name === repository &&
            pull?.base?.repo?.full_name === repository,
    );

/**
 * The PR number of a same-repository `pull_request` run: `workflow_run.pull_requests` when it names exactly one PR
 * with that head, else the API lookup `GET /repos/{repo}/commits/{sha}/pulls` (open, head repository = this one).
 * More than one open PR with that head SHA is refused (review r2 N-g), none too.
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
        return number;
    }
    const pulls = await github.get(`/repos/${repository}/commits/${sha}/pulls?per_page=100`);
    const open = sameRepositoryOpenPulls(Array.isArray(pulls) ? pulls : [], { sha, repository });
    if (open.length > 1) {
        throw new Error(`More than one open pull request has the head ${sha}; refusing`);
    }
    if (open.length === 0) {
        throw new Error(`No open pull request of this repository has the head ${sha}`);
    }
    return String(open[0].number);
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
        throw new Error(`The run is of ${String(env.WORKFLOW_PATH)}, not ${BUILD_WORKFLOW_PATH}`);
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
    if (actors.includes(DEPENDABOT)) {
        return {
            kind: 'skip',
            reason: 'a Dependabot run; dispatch workers-preview.yml with pr and sha for a preview',
        };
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
        return { kind: 'master', sha: headSha, pr: '' };
    }
    if (event === 'pull_request') {
        let eventPulls = [];
        try {
            eventPulls = JSON.parse(env.PULL_REQUESTS || '[]');
        } catch {
            throw new Error('PULL_REQUESTS is not JSON');
        }
        const pr = await lookupPullRequest({ github, repository, sha: headSha, eventPulls });
        return { kind: 'pr', sha: headSha, pr };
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

// --- Ordering ---

/**
 * True when `liveSha` (what a traffic target serves now) is `sha` or one of its descendants: then the traffic step
 * is skipped, so an older run that finishes late never moves the target back (§5.1). Uses the compare API
 * (`GET /repos/{repo}/compare/{sha}...{liveSha}`: `ahead` or `identical`), the same answer as
 * `git merge-base --is-ancestor sha liveSha` without a history checkout next to the token.
 */
export const liveIsDescendant = async ({ github, repository, sha, liveSha }) => {
    if (!liveSha) return false;
    if (!SHA_PATTERN.test(sha) || !SHA_PATTERN.test(liveSha)) {
        throw new Error('The compared SHAs must be full SHAs');
    }
    if (liveSha === sha) return true;
    const comparison = await github.get(`/repos/${repository}/compare/${sha}...${liveSha}`);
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
}) => {
    const environment = WORKERS_PREVIEW_ENVIRONMENTS[app];
    if (!environment) throw new Error(`Unknown app ${String(app)}`);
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
        // alias-sha <versions-list.json> <alias>: the SHA of the newest move of the alias, or ''.
        case 'alias-sha': {
            const sha = aliasSha(readFileSync(args[0], 'utf8'), args[1]);
            writeOutputs(env, { live_sha: sha });
            return sha;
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
