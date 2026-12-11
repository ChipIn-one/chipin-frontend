// The drift rules the promote preflight applies (§6.2 promote step 1, "Drift check", review r3 S2/S4, N4, r4 S-1,
// r5 SF-1/SF-2, r6 SF-A/Nit 1, r7 SF-2/Nit 2): the anchor of each Worker, the history rule (the listing must reach
// back to and include the anchor) and the known-versions rule, plus the liveness of workers-drift.yml.

import {
    BASELINE_VARIABLE,
    DRIFT_LIVENESS_MS,
    DRIFT_WORKFLOW,
    PRODUCTION_WORKERS,
    REANCHOR_VARIABLE,
} from './config.mjs';
import { codeRuleOk, qualifyingRuns } from './github.mjs';
import { loadAppReceipts, validateReanchorEntry } from './receipts.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const parseVariable = (text, name) => {
    let value;
    try {
        value = JSON.parse(text);
    } catch {
        throw new Error(`The repository variable ${name} is not JSON`);
    }
    if (!isObject(value)) throw new Error(`The repository variable ${name} is not an object`);
    for (const worker of Object.keys(value)) {
        if (!PRODUCTION_WORKERS.includes(worker))
            throw new Error(`${name} names ${worker}, not a prod Worker`);
    }
    return value;
};

/** `WORKERS_DRIFT_BASELINE`: `{<worker>: {version_id, deployment_id}}` for all three Workers. */
export const parseBaseline = text => {
    const value = parseVariable(text, BASELINE_VARIABLE);
    for (const worker of PRODUCTION_WORKERS) {
        const entry = value[worker];
        if (
            !isObject(entry) ||
            Object.keys(entry).sort().join(',') !== 'deployment_id,version_id' ||
            !UUID.test(String(entry.version_id)) ||
            !UUID.test(String(entry.deployment_id))
        ) {
            throw new Error(`${BASELINE_VARIABLE} has no valid entry for ${worker}`);
        }
    }
    return value;
};

/** `WORKERS_DRIFT_REANCHOR`: `{<worker>: {deployment_id, set_at, incomplete, skipped}}`, any subset of Workers. */
export const parseReanchor = text => {
    const value = parseVariable(text, REANCHOR_VARIABLE);
    for (const [worker, entry] of Object.entries(value)) {
        validateReanchorEntry(entry, `${REANCHOR_VARIABLE} entry of ${worker}`);
    }
    return value;
};

/**
 * Everything the drift rules read from GitHub: the valid app receipts and the carry-forward receipt, the baseline
 * (only in the baseline phase: the variable exists and no valid app receipt does), the re-anchor entries, the
 * qualifying release.yml runs with their records (run and code rules), and the known versions per Worker.
 */
export const loadDriftState = async ctx => {
    const receipts = await loadAppReceipts(ctx);
    const baselineText = await ctx.github.variable(BASELINE_VARIABLE);
    const reanchorText = await ctx.github.variable(REANCHOR_VARIABLE);
    const baseline =
        baselineText !== null && receipts.carryForward === null
            ? parseBaseline(baselineText)
            : null;
    const reanchor = reanchorText === null ? {} : parseReanchor(reanchorText);
    const runs = [];
    for (const run of await qualifyingRuns(ctx.github)) {
        const entry = await ctx.runRecord(run);
        if (entry === null) continue;
        if (!(await codeRuleOk(ctx.deps, entry.record.tag, entry.record.sha))) continue;
        runs.push({ run, ...entry });
    }
    const known = Object.fromEntries(PRODUCTION_WORKERS.map(worker => [worker, new Set()]));
    for (const { record } of runs) {
        for (const [worker, versionId] of Object.entries(record.workers))
            known[worker].add(versionId);
    }
    for (const { payload } of receipts.valid) {
        for (const worker of PRODUCTION_WORKERS)
            known[worker].add(payload.workers[worker].version_id);
    }
    if (baseline) {
        for (const worker of PRODUCTION_WORKERS) known[worker].add(baseline[worker].version_id);
    }
    return { receipts, baseline, reanchor, runs, known };
};

/**
 * The anchor of a Worker (§6.2, review r6 Nit 1, SF-A): its `cloudflare_deployment_id` in the carry-forward receipt,
 * or in the baseline phase the baseline's deployment id; a re-anchor entry instead when Cloudflare created it later.
 * Every id is looked up among the Worker's own deployments; an id that is not there is ignored (fail closed).
 * Returns `{ anchor, source, missing }`: `anchor` is the deployment or null, `missing` the ids not found.
 */
export const findAnchor = (worker, deployments, state) => {
    const byId = new Map(deployments.map(deployment => [deployment.id, deployment]));
    const missing = [];
    let anchor = null;
    let source = null;
    const baseId = state.receipts.carryForward
        ? state.receipts.carryForward.payload.workers[worker].cloudflare_deployment_id
        : (state.baseline?.[worker]?.deployment_id ?? null);
    if (baseId !== null) {
        if (byId.has(baseId)) {
            anchor = byId.get(baseId);
            source = state.receipts.carryForward ? 'carry-forward receipt' : BASELINE_VARIABLE;
        } else missing.push(baseId);
    }
    const reanchorId = state.reanchor[worker]?.deployment_id ?? null;
    if (reanchorId !== null) {
        const entry = byId.get(reanchorId);
        if (!entry) missing.push(reanchorId);
        else if (anchor === null || entry.createdOn > anchor.createdOn) {
            anchor = entry;
            source = REANCHOR_VARIABLE;
        }
    }
    return { anchor, source, missing };
};

/**
 * The skipped list of a re-anchor of one Worker (§6.2 re-anchor step 4, review 1324 L3): every version of every
 * deployment strictly between `previous` (the receipt or baseline anchor, never an earlier re-anchor) and `target`
 * (the deployment the re-anchor names), oldest first. `--reanchor` writes it; workers-drift.yml (PR 4c) recomputes the
 * same range to check it and should call this function. A second `--reanchor` before a receipt still lists everything
 * since the receipt.
 */
export const skippedBetween = (deployments, previous, target) =>
    deployments
        .filter(
            deployment =>
                deployment.createdOn > previous.createdOn &&
                deployment.createdOn < target.createdOn,
        )
        .flatMap(deployment =>
            deployment.versions.map(version => ({
                deployment_id: deployment.id,
                version_id: version.id,
                author: deployment.author,
                created_on: new Date(deployment.createdOn).toISOString(),
            })),
        );

/** The anchor of a Worker from the carry-forward receipt or the baseline alone, ignoring any re-anchor entry. */
export const baseAnchor = (worker, deployments, state) =>
    findAnchor(worker, deployments, { ...state, reanchor: {} });

/**
 * The history rule and the known-versions rule for one Worker: the listing must include the anchor, and every
 * version of every deployment from the anchor on (the anchor included, at any percentage) must be known. With Q14
 * holding, a deployment authored by a CI token is a problem too. Returns `{ problems, history }`.
 */
export const checkHistory = (worker, deployments, state, q14) => {
    const { anchor, source, missing } = findAnchor(worker, deployments, state);
    const problems = [];
    if (anchor === null) {
        problems.push(
            missing.length > 0
                ? `${worker}: the deployment listing does not reach the anchor ${missing.join(' / ')}`
                : `${worker}: no anchor (no valid app receipt, no ${BASELINE_VARIABLE}, no re-anchor)`,
        );
        return { problems, history: deployments, anchor: null, source };
    }
    const history = deployments.filter(deployment => deployment.createdOn >= anchor.createdOn);
    for (const deployment of history) {
        for (const version of deployment.versions) {
            if (!state.known[worker].has(version.id)) {
                problems.push(
                    `${worker}: deployment ${deployment.id} (${new Date(deployment.createdOn).toISOString()}, ${deployment.author || 'unknown author'}) uses the unknown version ${version.id} at ${version.percentage}%`,
                );
            }
        }
        if (q14.ciAuthors.includes(deployment.author)) {
            problems.push(
                `${worker}: deployment ${deployment.id} was authored by a CI token (${deployment.author})`,
            );
        }
    }
    return { problems, history, anchor, source };
};

/**
 * workers-drift.yml must be enabled (never overridable, review r4 Nit 8) and must have completed a run, any
 * conclusion, within 12 hours (review r3 S2; `--accept-drift` overrides this one outside `--reanchor`).
 * Returns `{ fatal, problems }`.
 */
export const checkDriftWorkflow = async (ctx, now) => {
    const repo = ctx.github.repository;
    const workflow = await ctx.github.apiOrNull(
        `/repos/${repo}/actions/workflows/${DRIFT_WORKFLOW}`,
    );
    if (workflow === null || workflow.state !== 'active') {
        return {
            fatal: [
                `${DRIFT_WORKFLOW} is ${workflow === null ? 'missing' : workflow.state}. Run: gh workflow enable ${DRIFT_WORKFLOW} && gh workflow run ${DRIFT_WORKFLOW}`,
            ],
            problems: [],
        };
    }
    const data = await ctx.github.api(
        `/repos/${repo}/actions/workflows/${DRIFT_WORKFLOW}/runs?status=completed&per_page=1`,
    );
    const latest = Array.isArray(data?.workflow_runs) ? data.workflow_runs[0] : undefined;
    const completed = Date.parse(latest?.updated_at ?? '');
    if (!Number.isFinite(completed) || now - completed > DRIFT_LIVENESS_MS) {
        return {
            fatal: [],
            problems: [
                `${DRIFT_WORKFLOW} has completed no run in the last 12 hours (newest: ${latest?.updated_at ?? 'none'}). Run: gh workflow run ${DRIFT_WORKFLOW}`,
            ],
        };
    }
    return { fatal: [], problems: [] };
};

/**
 * Preflight (promote step 1) for all three prod Workers, not only the targets. Returns
 * `{ state, deployments, fatal, problems, histories }`; the caller refuses on `fatal`, and on `problems` unless
 * the owner accepts the drift after the report.
 */
export const preflight = async (ctx, { skipHistory = false } = {}) => {
    const workflow = await checkDriftWorkflow(ctx, ctx.deps.now());
    const state = await loadDriftState(ctx);
    const deployments = {};
    const histories = {};
    const problems = [...workflow.problems];
    for (const worker of PRODUCTION_WORKERS) {
        deployments[worker] = await ctx.cloudflare.deployments(worker);
        histories[worker] = checkHistory(worker, deployments[worker], state, ctx.q14);
        if (!skipHistory) problems.push(...histories[worker].problems);
    }
    return { state, deployments, histories, fatal: workflow.fatal, problems };
};
