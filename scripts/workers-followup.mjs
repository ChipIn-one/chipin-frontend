// The follow-up of a production receipt, .github/workflows/release-followup.yml (chipin-frontend#1215,
// docs/architecture/workers-release-flow.md §6.2, review r4 Nit 5, r5 N-4). The promote tool dispatches it with the
// id of a successful release-after-promote.yml run; it runs separately so nothing here can change the receipt run's
// conclusion.
//
// `resolve` refuses unless the cited run is the newest successful release-after-promote.yml run on master and its app
// receipt is the newest valid one, so an old run cannot be replayed. Tag, kind and targets come from that receipt's
// payload (the runs API does not return workflow_dispatch inputs), never from an input. It also decides the notify:
// a marker keyed on (tag, kind), logged by the notify job after a post, suppresses a second notify of a resume while
// every app receipt written since the marker names the same tag and kind (review r5 N-4).
//
// `dispatch` sends the `frontend-production-deployed` repository_dispatch to ChipIn-one/.github (kind=release only),
// as forward-production-deployment.yml does for the Vercel receipts: a hint only, the sweep re-reads the receipt.

import { appendFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import {
    APP_RECEIPT_ENVIRONMENT,
    FOLLOWUP_WORKFLOW,
    RECEIPT_WORKFLOW,
    TAG_PATTERN as TAG,
} from '../tools/release-promote/config.mjs';
import { loadAppReceipts } from '../tools/release-promote/receipts.mjs';
import { DISPATCH_URL, EVENT_TYPE, TOKEN_ENV } from './forward-production-deployment.mjs';
import { annotation, createContext, realDeps } from './workers-production-context.mjs';

const RUN_ID = /^[1-9][0-9]{0,15}$/u;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const SHA = /^[0-9a-f]{40}$/u;
/** The notify job of release-followup.yml logs this after a successful post. */
export const NOTIFY_MARKER = /Release notify marker: (v\d+\.\d+\.\d+) (release|rollback)\b/u;
export const NOTIFY_JOB = 'notify';
/** How many earlier follow-up runs are searched for the newest marker. */
const MARKER_RUNS = 30;

export const markerLine = (tag, kind) => `Release notify marker: ${tag} ${kind}`;

/** The first target of a receipt payload: the Worker whose entry names the promoted tag. */
const firstTarget = payload => (payload.targets === 'site' ? 'chipin-site' : 'chipin-app');

/**
 * The promoted tag and SHA of a receipt: its first target's `workers.<target>` entry (the app's for `app` and
 * `app+site`, the site's for `site`); the top-level tag and sha are always the app's (review r8 Nit 1).
 */
export const promotedOf = payload => {
    const entry = payload.workers[firstTarget(payload)];
    return { tag: entry.tag, sha: entry.sha };
};

/**
 * The newest notify marker of an earlier follow-up run or of an earlier attempt of the current run: `{ tag, kind, at }`
 * or null. The current run is still in progress, so the `status=completed` listing never holds it; it is read
 * explicitly, and only its attempts before `currentAttempt` count, so "Re-run all jobs" does not post twice (review
 * 1325 finding 7).
 */
export const findMarker = async (ctx, currentRunId, currentAttempt = 1) => {
    const repo = ctx.github.repository;
    const current = RUN_ID.test(String(currentRunId)) ? Number(currentRunId) : null;
    const attempt = Number(currentAttempt);
    const runs = (
        await ctx.github.list(
            `/repos/${repo}/actions/workflows/${FOLLOWUP_WORKFLOW}/runs?branch=master&status=completed`,
            'workflow_runs',
        )
    )
        .filter(run => String(run.id) !== String(currentRunId))
        .sort((a, b) => b.id - a.id)
        .slice(0, MARKER_RUNS);
    if (current !== null && Number.isSafeInteger(attempt) && attempt > 1)
        runs.unshift({ id: current, current: true });
    for (const run of runs) {
        const jobs = await ctx.github.list(
            `/repos/${repo}/actions/runs/${run.id}/jobs?filter=all`,
            'jobs',
        );
        const job = jobs.find(
            entry =>
                entry.name === NOTIFY_JOB &&
                entry.conclusion === 'success' &&
                (!run.current || Number(entry.run_attempt) < attempt),
        );
        if (!job) continue;
        const log = await ctx.github
            .text(`/repos/${repo}/actions/jobs/${job.id}/logs`)
            .catch(() => '');
        const match = NOTIFY_MARKER.exec(String(log));
        if (match) return { tag: match[1], kind: match[2], at: job.completed_at };
    }
    return null;
};

/**
 * Whether to notify: kind=cutover never (Sentry deploy only); otherwise unless the newest marker names the same tag
 * and kind and every valid app receipt created since that marker names them too (review r5 N-4).
 */
export const shouldNotify = ({ payload, marker, valid }) => {
    if (payload.kind === 'cutover') return false;
    const { tag } = promotedOf(payload);
    if (marker === null || marker.tag !== tag || marker.kind !== payload.kind) return true;
    const since = valid.filter(
        receipt => Date.parse(receipt.deployment.created_at) > Date.parse(marker.at),
    );
    return !since.every(
        receipt => promotedOf(receipt.payload).tag === tag && receipt.payload.kind === payload.kind,
    );
};

/**
 * The bad release of a rollback, for the notify text only: the app receipt that this receipt run marked inactive
 * (its newest status cites this run), else the tag the previous valid receipt held for the first target of this one
 * (review 1325 finding 3: a site rollback names the site tag it replaced, not an app tag); '' when unknown.
 */
const badRelease = async (ctx, receipts) => {
    const repo = ctx.github.repository;
    const current = receipts.carryForward;
    const deployments = await ctx.github.list(
        `/repos/${repo}/deployments?environment=${encodeURIComponent(APP_RECEIPT_ENVIRONMENT)}`,
    );
    for (const deployment of deployments) {
        if (deployment.id === current.deployment.id) continue;
        const statuses = await ctx.github.api(
            `/repos/${repo}/deployments/${deployment.id}/statuses?per_page=1`,
        );
        const status = Array.isArray(statuses) ? statuses[0] : null;
        if (status?.state !== 'inactive' || status.log_url !== current.run.html_url) continue;
        let payload = deployment.payload;
        try {
            payload = typeof payload === 'string' ? JSON.parse(payload) : payload;
        } catch {
            payload = null;
        }
        const tag = isObject(payload?.workers?.['chipin-app'])
            ? payload.workers['chipin-app'].tag
            : null;
        if (TAG.test(String(tag)) && tag !== promotedOf(current.payload).tag) return tag;
    }
    const target = firstTarget(current.payload);
    const tag = current.payload.workers[target].tag;
    // `valid` is newest first; skipping equal tags passes over a records-only replay of the same rollback.
    return (
        receipts.valid
            .filter(receipt => receipt !== current)
            .map(receipt => receipt.payload.workers[target].tag)
            .find(previous => previous !== tag) ?? ''
    );
};

/** `resolve`: the receipt run, its app receipt and the follow-up plan. */
export const resolve = async (ctx, { receiptRunId, currentRunId, currentAttempt = 1 }) => {
    if (!RUN_ID.test(String(receiptRunId))) throw new Error('receipt_run_id must be a run id');
    const repo = ctx.github.repository;
    const runs = await ctx.github.list(
        `/repos/${repo}/actions/workflows/${RECEIPT_WORKFLOW}/runs?branch=master&event=workflow_dispatch&status=success`,
        'workflow_runs',
    );
    const newest = runs
        .filter(run => run.head_branch === 'master' && run.conclusion === 'success')
        .reduce((top, run) => (top === null || run.id > top.id ? run : top), null);
    if (String(newest?.id) !== String(receiptRunId)) {
        throw new Error(
            `Run ${receiptRunId} is not the newest successful ${RECEIPT_WORKFLOW} run on master (newest: ${String(newest?.id)}); an old receipt run is never followed up again`,
        );
    }
    const receipts = await loadAppReceipts(ctx);
    const current = receipts.carryForward;
    if (current === null || String(current.run.id) !== String(receiptRunId)) {
        throw new Error(
            `The app receipt of run ${receiptRunId} is not the newest valid one (newest valid: run ${String(current?.run.id)})`,
        );
    }
    const { payload, deployment } = current;
    const marker = await findMarker(ctx, currentRunId, currentAttempt);
    const rolledBackFrom = payload.kind === 'rollback' ? await badRelease(ctx, receipts) : '';
    const promoted = promotedOf(payload);
    return {
        tag: promoted.tag,
        sha: promoted.sha,
        kind: payload.kind,
        targets: payload.targets,
        app: payload.targets === 'site' ? 'false' : 'true',
        site: payload.targets === 'app' ? 'false' : 'true',
        deployment_id: String(deployment.id),
        receipt_sha: payload.sha,
        rolled_back_from: rolledBackFrom,
        notify: shouldNotify({ payload, marker, valid: receipts.valid }) ? 'true' : 'false',
        marker: marker ? `${marker.tag} ${marker.kind} at ${marker.at}` : 'none',
    };
};

/** The completion hint (kind=release): a missing token or a failed POST is a warning, the sweep schedule the fallback. */
export const dispatchCompletion = async ({ env, fetchImpl, deploymentId, sha }) => {
    if (!RUN_ID.test(String(deploymentId)) || !SHA.test(String(sha)))
        throw new Error('deployment_id and sha are required');
    const token = env[TOKEN_ENV];
    const hint = { deployment_id: Number(deploymentId), sha };
    if (!token)
        return {
            status: 'warning',
            reason: `${TOKEN_ENV} is not set, no dispatch sent; the org sweep schedule is the fallback.`,
        };
    try {
        const response = await fetchImpl(DISPATCH_URL, {
            method: 'POST',
            headers: {
                Accept: 'application/vnd.github+json',
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
                'X-GitHub-Api-Version': '2022-11-28',
            },
            body: JSON.stringify({ event_type: EVENT_TYPE, client_payload: hint }),
            signal: AbortSignal.timeout(15_000),
        });
        return response.status === 204
            ? { status: 'sent', reason: `Sent ${EVENT_TYPE} for receipt ${deploymentId} (${sha}).` }
            : {
                  status: 'warning',
                  reason: `Dispatch returned HTTP ${response.status}; the org sweep schedule is the fallback.`,
              };
    } catch (error) {
        return {
            status: 'warning',
            reason: `Dispatch request failed (${error instanceof Error ? error.name : 'request error'}); the org sweep schedule is the fallback.`,
        };
    }
};

export const main = async (argv = process.argv.slice(2), env = process.env) => {
    const [command] = argv;
    if (command === 'dispatch') {
        const result = await dispatchCompletion({
            env,
            fetchImpl: globalThis.fetch,
            deploymentId: env.DEPLOYMENT_ID,
            sha: env.DEPLOYED_SHA,
        });
        process.stdout.write(
            result.status === 'warning' ? `::warning::${result.reason}\n` : `${result.reason}\n`,
        );
        return result;
    }
    if (command !== 'resolve') throw new Error('Usage: workers-followup.mjs resolve|dispatch');
    if (env.GITHUB_REF !== 'refs/heads/master')
        throw new Error('Dispatch release-followup.yml on master');
    const deps = realDeps(env);
    try {
        // No Cloudflare client: the follow-up reads only GitHub.
        const ctx = createContext({ deps, cloudflare: null, variables: {} });
        const plan = await resolve(ctx, {
            receiptRunId: env.RECEIPT_RUN_ID,
            currentRunId: env.GITHUB_RUN_ID,
            currentAttempt: env.GITHUB_RUN_ATTEMPT ?? '1',
        });
        const lines = Object.entries(plan).map(([key, value]) => `${key}=${value}`);
        if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
        if (env.GITHUB_STEP_SUMMARY) {
            appendFileSync(
                env.GITHUB_STEP_SUMMARY,
                ['## release-followup', '', ...lines.map(line => `- \`${line}\``), ''].join('\n'),
            );
        }
        deps.log(lines.join('\n'));
        return plan;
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
