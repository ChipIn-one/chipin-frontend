// The single `receipt` job of .github/workflows/release-after-promote.yml (chipin-frontend#1215,
// docs/architecture/workers-release-flow.md §6.2, review r2 NS4, r3 S1, r4 S-1/S-3, r5 SF-1/SF-2, r6 SF-A/SF-B,
// r7 SF-2/Nit 7, r8 SF-B). It verifies on Cloudflare (read token) that all three prod Workers serve what the owner's
// promote set, then writes the production receipts with GITHUB_TOKEN. Nothing is written unless every check passed:
//
// 1. Verify. The cited release.yml run passes the run rules and the code rules (B1). Every Worker is checked on every
//    run: a target must be active on a single version, at 100%, the recorded one; a non-target on the version of the
//    carry-forward receipt. The history since each Worker's anchor (the anchor included) uses known versions only.
//    The public hosts serve the expected index.html (bounded retry), and www.chipin.one answers 301 to the apex.
// 2. Receipts, in this order (review 1325 finding 2): the informational site / www receipts with another notice prefix
//    (untrusted, so a failure there is only a warning); then a fresh `Workers Production – chipin-app` receipt (the
//    registry receipt of PR G) whose payload holds the verified state of all three Workers, and exactly one
//    `Production receipt: deployment <id> for <sha>` notice; last, kind=rollback marks the carry-forward receipt's app
//    SHA inactive, only when it differs from this run's app SHA. Nothing that can fail runs between the notice and the
//    rollback marking.

import { createHash } from 'node:crypto';
import { appendFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { qualifiesRun } from './workers-release.mjs';
import { singleVersion } from '../tools/release-promote/cloudflare.mjs';
import {
    APP_RECEIPT_ENVIRONMENT,
    HOSTS,
    PRODUCTION_WORKERS,
    REANCHOR_VARIABLE,
    RECEIPT_TASK,
    RECEIPT_WORKFLOW_PATH,
    TAG_PATTERN,
    TARGET_WORKERS,
} from '../tools/release-promote/config.mjs';
import { checkHistory, loadDriftState } from '../tools/release-promote/drift.mjs';
import { codeRuleOk } from '../tools/release-promote/github.mjs';
import {
    createCloudflareRead,
    annotation,
    createContext,
    realDeps,
    variablesFromEnv,
} from './workers-production-context.mjs';

const RUN_ID = /^[1-9][0-9]{0,15}$/u;
const KINDS = ['release', 'rollback', 'cutover'];
/** Bounded retry of the public-host checks for edge propagation (review r5 N-2): three attempts within a minute. */
export const PUBLIC_ATTEMPTS = 3;
export const PUBLIC_RETRY_MS = 20_000;

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export const receiptEnvironment = worker => `Workers Production – ${worker}`;

/** Validates the dispatch inputs and the run context; returns them typed. */
export const readInputs = env => {
    const inputs = {
        tag: env.TAG ?? '',
        releaseRunId: env.RELEASE_RUN_ID ?? '',
        targets: env.TARGETS ?? '',
        kind: env.KIND ?? '',
        runId: env.GITHUB_RUN_ID ?? '',
        runAttempt: env.GITHUB_RUN_ATTEMPT ?? '',
    };
    if (env.GITHUB_REF !== 'refs/heads/master')
        throw new Error('Dispatch release-after-promote.yml on master');
    if (!TAG_PATTERN.test(inputs.tag)) throw new Error('tag must be vX.Y.Z');
    if (!RUN_ID.test(inputs.releaseRunId)) throw new Error('release_run_id must be a run id');
    if (!Object.hasOwn(TARGET_WORKERS, inputs.targets))
        throw new Error('targets must be app+site, app or site');
    if (!KINDS.includes(inputs.kind)) throw new Error('kind must be release, rollback or cutover');
    if (!RUN_ID.test(inputs.runId)) throw new Error('GITHUB_RUN_ID is not a run id');
    // A re-run attempt adds a second receipt notice to the same run and voids the receipt (S1): never write one.
    if (inputs.runAttempt !== '1') {
        throw new Error(
            'This is a re-run attempt: a receipt is written only by attempt 1. Dispatch the workflow again instead (S1)',
        );
    }
    return inputs;
};

/** One GET of a public host: status, Location and the SHA-256 of the body (no redirect is followed). */
const publicGet = async (deps, url) => {
    const response = await deps.fetch(url, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'Cache-Control': 'no-cache' },
    });
    const body = Buffer.from(await response.arrayBuffer());
    return {
        status: response.status,
        location: response.headers.get('Location'),
        hash: sha256(body),
    };
};

/**
 * The public-host check (review r4 S-3): `expected` maps the app and site hosts to the index.html hash each must
 * serve. Returns the list of problems.
 */
export const checkPublicHosts = async (deps, expected) => {
    const problems = [];
    const attempt = async (url, ok, describe) => {
        let last = null;
        for (let index = 1; index <= PUBLIC_ATTEMPTS; index += 1) {
            last = await publicGet(deps, url).catch(error => ({
                error: error instanceof Error ? error.message : String(error),
            }));
            if (!last.error && ok(last)) return;
            if (index < PUBLIC_ATTEMPTS) await deps.sleep(PUBLIC_RETRY_MS);
        }
        problems.push(describe(last));
    };
    for (const [worker, hash] of Object.entries(expected)) {
        const host = HOSTS.real[worker];
        await attempt(
            `https://${host}/`,
            response => response.status === 200 && response.hash === hash,
            response =>
                response.error
                    ? `${host}/: ${response.error}`
                    : `${host}/ answers HTTP ${response.status} with an index.html of SHA-256 ${response.hash}, expected ${hash} (the real host does not serve this Workers version)`,
        );
    }
    const www = HOSTS.real['chipin-www'];
    await attempt(
        `https://${www}/`,
        response =>
            response.status === 301 &&
            (response.location === 'https://chipin.one/' ||
                response.location === 'https://chipin.one'),
        response =>
            response.error
                ? `${www}/: ${response.error}`
                : `${www}/ answers HTTP ${response.status} to ${String(response.location)}, expected 301 to https://chipin.one/`,
    );
    return problems;
};

/**
 * Step 1, Verify. Returns `{ problems, payload, record, state }`; `payload` is the app receipt payload when there is
 * no problem.
 */
export const verify = async (ctx, inputs) => {
    const repo = ctx.github.repository;
    const problems = [];
    const state = await loadDriftState(ctx);
    const carryForward = state.receipts.carryForward;
    const targets = TARGET_WORKERS[inputs.targets];

    if (carryForward === null) {
        if (inputs.kind !== 'cutover')
            problems.push(
                `No valid app receipt exists yet: the first receipt is kind=cutover, not ${inputs.kind}`,
            );
        if (inputs.targets !== 'app+site')
            problems.push(
                'No carry-forward receipt exists: every Worker must be a target (targets=app+site)',
            );
    }
    // With a carry-forward receipt every kind is allowed: a records-only replay (a voided receipt, a re-anchor) takes
    // the kind of the run it replays, `cutover` included (review r8 SF-B).

    // The candidate: run rules and code rules (promote step 2, B1).
    const run = await ctx.github.apiOrNull(`/repos/${repo}/actions/runs/${inputs.releaseRunId}`);
    let entry = null;
    if (!run || !qualifiesRun(run, { owner: ctx.owner, repository: repo })) {
        problems.push(
            `release.yml run ${inputs.releaseRunId} fails the run rules (release.yml, workflow_dispatch, master, success, the owner)`,
        );
    } else {
        entry = await ctx.runRecord(run);
        if (!entry) {
            problems.push(
                `release.yml run ${inputs.releaseRunId} has no record of a successful attempt`,
            );
        } else if (entry.record.tag !== inputs.tag) {
            problems.push(
                `release.yml run ${inputs.releaseRunId} records ${entry.record.tag}, not ${inputs.tag}`,
            );
            entry = null;
        } else if (!(await codeRuleOk(ctx.deps, inputs.tag, entry.record.sha))) {
            problems.push(
                `The record names ${entry.record.sha}, which is not ${inputs.tag}'s commit on master (B1)`,
            );
            entry = null;
        } else {
            for (const worker of targets) {
                if (!Object.hasOwn(entry.record.workers, worker)) {
                    problems.push(
                        `release.yml run ${inputs.releaseRunId} did not upload ${worker}`,
                    );
                    entry = null;
                    break;
                }
            }
        }
    }

    // Cloudflare: all three Workers, on every run (review r4 S-1).
    const workers = {};
    const reanchored = {};
    const expectedIndex = {};
    for (const worker of PRODUCTION_WORKERS) {
        const deployments = await ctx.cloudflare.deployments(worker);
        const active = deployments.at(-1) ?? null;
        const isTarget = targets.includes(worker);
        const expected = isTarget
            ? (entry?.record.workers[worker] ?? null)
            : (carryForward?.payload.workers[worker].version_id ?? null);
        const actual = active ? singleVersion(active) : null;
        if (active === null) {
            problems.push(`${worker} has no deployment`);
        } else if (expected !== null && actual !== expected) {
            problems.push(
                `${worker}${isTarget ? '' : ' (not a target)'} is not a single version at 100% on ${expected}: active deployment ${active.id} has ${active.versions.map(version => `${version.id}@${version.percentage}`).join(' ')}`,
            );
        }
        if (
            active !== null &&
            ctx.q14.ownerAuthor !== null &&
            active.author !== ctx.q14.ownerAuthor
        ) {
            problems.push(
                `${worker}: the active deployment ${active.id} was not made with the owner's token (${active.author || 'unknown author'}); run the promote tool again (Q14, S-2)`,
            );
        }
        const history = checkHistory(worker, deployments, state, ctx.q14);
        problems.push(...history.problems);
        if (history.source === REANCHOR_VARIABLE) reanchored[worker] = state.reanchor[worker];
        if (active === null || expected === null) continue;
        if (isTarget && entry) {
            const index = worker === 'chipin-www' ? null : entry.manifests[worker]['index.html'];
            workers[worker] = {
                version_id: expected,
                tag: inputs.tag,
                sha: entry.record.sha,
                release_run_id: inputs.releaseRunId,
                cloudflare_deployment_id: active.id,
                index_sha256: index,
            };
        } else if (!isTarget && carryForward) {
            workers[worker] = {
                ...carryForward.payload.workers[worker],
                cloudflare_deployment_id: active.id,
            };
        }
        if (worker !== 'chipin-www' && workers[worker])
            expectedIndex[worker] = workers[worker].index_sha256;
    }

    // The public hosts gate the receipt (review r4 S-3): before the cut-over they serve Vercel's build.
    if (problems.length === 0) problems.push(...(await checkPublicHosts(ctx.deps, expectedIndex)));
    if (problems.length > 0) return { problems, payload: null, state };

    const app = workers['chipin-app'];
    const payload = {
        run_id: inputs.runId,
        path: RECEIPT_WORKFLOW_PATH,
        kind: inputs.kind,
        targets: inputs.targets,
        tag: app.tag,
        sha: app.sha,
        workers: Object.fromEntries(PRODUCTION_WORKERS.map(worker => [worker, workers[worker]])),
        reanchored,
    };
    return { problems, payload, state, record: entry?.record ?? null };
};

const createReceipt = async (ctx, { environment, sha, payload, logUrl, host, description }) => {
    const repo = ctx.github.repository;
    const deployment = await ctx.github.post(`/repos/${repo}/deployments`, {
        ref: sha,
        task: RECEIPT_TASK,
        environment,
        description,
        payload,
        auto_merge: false,
        required_contexts: [],
        production_environment: true,
        transient_environment: false,
    });
    if (!Number.isSafeInteger(deployment?.id) || deployment.sha !== sha) {
        throw new Error(`GitHub did not create the ${environment} Deployment on ${sha}`);
    }
    await ctx.github.post(`/repos/${repo}/deployments/${deployment.id}/statuses`, {
        state: 'success',
        log_url: logUrl,
        environment_url: `https://${host}`,
        description,
        auto_inactive: false,
    });
    return deployment;
};

/**
 * Step 2, Receipts. Returns the created Deployments, the app receipt first. The informational receipts come first so
 * that a failed POST of one cannot void an app receipt already announced by its notice (review 1325 finding 2).
 */
export const writeReceipts = async (ctx, inputs, { payload, state }) => {
    const repo = ctx.github.repository;
    const run = await ctx.github.api(`/repos/${repo}/actions/runs/${inputs.runId}`);
    const logUrl = run.html_url;
    if (typeof logUrl !== 'string' || !logUrl.endsWith(`/actions/runs/${inputs.runId}`)) {
        throw new Error(`This run ${inputs.runId} has no html_url`);
    }
    const informational = [];
    for (const worker of TARGET_WORKERS[inputs.targets].filter(name => name !== 'chipin-app')) {
        const entry = payload.workers[worker];
        try {
            const deployment = await createReceipt(ctx, {
                environment: receiptEnvironment(worker),
                sha: entry.sha,
                payload: {
                    run_id: payload.run_id,
                    path: payload.path,
                    kind: payload.kind,
                    targets: payload.targets,
                    tag: entry.tag,
                    sha: entry.sha,
                    worker,
                    version_id: entry.version_id,
                    cloudflare_deployment_id: entry.cloudflare_deployment_id,
                },
                logUrl,
                host: HOSTS.real[worker],
                description: `${payload.kind} ${entry.tag} (informational)`,
            });
            ctx.deps.log(
                `::notice::Workers receipt: deployment ${deployment.id} for ${entry.sha} (${worker}, informational)`,
            );
            informational.push(deployment);
        } catch (error) {
            // Informational only: nothing reads it as a receipt, so the app receipt is still written.
            ctx.deps.log(
                annotation(
                    'warning',
                    `The informational ${worker} receipt was not written (${error instanceof Error ? error.message : String(error)}); the app receipt is the only registry receipt`,
                ),
            );
        }
    }
    const app = await createReceipt(ctx, {
        environment: APP_RECEIPT_ENVIRONMENT,
        sha: payload.sha,
        payload,
        logUrl,
        host: HOSTS.real['chipin-app'],
        description: `${payload.kind} ${payload.tag} (targets ${payload.targets})`,
    });
    // The one registry notice of this run (`verifyWorkflowRunReceipt`): exactly once, only for the app receipt.
    ctx.deps.log(`::notice::Production receipt: deployment ${app.id} for ${payload.sha}`);
    const created = [app, ...informational];
    // kind=rollback (review r8 SF-B): the bad release's app SHA is no longer in production. A records-only replay of
    // a rollback never marks the current SHA inactive.
    const previous = state.receipts.carryForward?.payload.sha ?? null;
    if (inputs.kind === 'rollback' && previous !== null && previous !== payload.sha) {
        const environment = encodeURIComponent(APP_RECEIPT_ENVIRONMENT);
        const deployments = await ctx.github.list(
            `/repos/${repo}/deployments?environment=${environment}&sha=${previous}`,
        );
        for (const deployment of deployments) {
            if (deployment.sha !== previous || deployment.id === app.id) continue;
            await ctx.github.post(`/repos/${repo}/deployments/${deployment.id}/statuses`, {
                state: 'inactive',
                log_url: logUrl,
                description: `rolled back to ${payload.tag}`,
                auto_inactive: false,
            });
            ctx.deps.log(`Marked Deployment ${deployment.id} (${previous}) inactive`);
        }
    }
    return created;
};

export const runReceipt = async (ctx, inputs) => {
    const result = await verify(ctx, inputs);
    if (result.problems.length > 0) {
        for (const problem of result.problems) ctx.deps.log(annotation('error', problem));
        throw new Error(
            `Verification failed (${result.problems.length} problem(s)); no receipt was written`,
        );
    }
    const created = await writeReceipts(ctx, inputs, result);
    return { payload: result.payload, created };
};

const summary = (inputs, outcome) =>
    [
        '## release-after-promote',
        '',
        `- tag \`${inputs.tag}\`, release run ${inputs.releaseRunId}, targets \`${inputs.targets}\`, kind \`${inputs.kind}\``,
        outcome,
        '',
    ].join('\n');

export const main = async (env = process.env) => {
    const inputs = readInputs(env);
    const deps = realDeps(env);
    try {
        const cloudflare = createCloudflareRead({
            fetchImpl: deps.fetch,
            token: env.CLOUDFLARE_API_TOKEN_READ,
            accountId: env.CLOUDFLARE_ACCOUNT_ID,
        });
        const ctx = createContext({ deps, cloudflare, variables: variablesFromEnv(env) });
        try {
            const { payload, created } = await runReceipt(ctx, inputs);
            if (env.GITHUB_STEP_SUMMARY)
                appendFileSync(
                    env.GITHUB_STEP_SUMMARY,
                    summary(
                        inputs,
                        `- receipts: ${created.map(deployment => deployment.id).join(', ')} (app SHA \`${payload.sha}\`)`,
                    ),
                );
        } catch (error) {
            if (env.GITHUB_STEP_SUMMARY)
                appendFileSync(
                    env.GITHUB_STEP_SUMMARY,
                    summary(inputs, `- **failed**: ${String(error?.message ?? error)}`),
                );
            throw error;
        }
    } finally {
        rmSync(deps.tmpRoot, { recursive: true, force: true });
    }
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main().catch(error => {
        process.stdout.write(
            `${annotation('error', error instanceof Error ? error.message : String(error))}\n`,
        );
        process.exitCode = 1;
    });
}
