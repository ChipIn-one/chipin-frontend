// Reader of the app receipts that release-after-promote.yml (PR 4c) writes (§6.2 "Valid and carry-forward app
// receipts", review r5 SF-2, r6 SF-B). A valid app receipt passes every rule of `verifyWorkflowRunReceipt` except
// "newest run" and "no other run still running"; the carry-forward receipt is the newest valid one, ordered by its
// run. Receipts are untrusted until these rules pass, so every field is parsed strictly.

import {
    APP_RECEIPT_ENVIRONMENT,
    PRODUCTION_WORKERS,
    RECEIPT_CREATOR,
    RECEIPT_JOB,
    RECEIPT_NOTICE,
    RECEIPT_TASK,
    RECEIPT_WORKFLOW_PATH,
    SHA_PATTERN,
    TAG_PATTERN,
    TARGET_WORKERS,
} from './config.mjs';
import { codeRuleOk, onMaster } from './github.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const RUN_ID = /^[1-9][0-9]{0,15}$/u;
const HEX64 = /^[0-9a-f]{64}$/u;
const KINDS = ['release', 'rollback', 'cutover'];

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const exactKeys = (value, keys, label) => {
    if (!isObject(value)) throw new Error(`${label} is not an object`);
    const actual = Object.keys(value).sort().join(',');
    if (actual !== [...keys].sort().join(',')) throw new Error(`${label} has keys ${actual}`);
};

/** Validates one `WORKERS_DRIFT_REANCHOR` entry, the shape `--reanchor` writes (§6.2 re-anchor step 4). */
export const validateReanchorEntry = (entry, label) => {
    exactKeys(entry, ['deployment_id', 'set_at', 'incomplete', 'skipped'], label);
    if (!UUID.test(String(entry.deployment_id)))
        throw new Error(`${label} deployment_id is not a UUID`);
    if (typeof entry.set_at !== 'string' || !Number.isFinite(Date.parse(entry.set_at))) {
        throw new Error(`${label} set_at is not a time`);
    }
    if (typeof entry.incomplete !== 'boolean')
        throw new Error(`${label} incomplete is not a boolean`);
    if (!Array.isArray(entry.skipped)) throw new Error(`${label} skipped is not a list`);
    for (const skipped of entry.skipped) {
        exactKeys(
            skipped,
            ['deployment_id', 'version_id', 'author', 'created_on'],
            `${label} skipped entry`,
        );
        if (!UUID.test(String(skipped.deployment_id)) || !UUID.test(String(skipped.version_id))) {
            throw new Error(`${label} skipped entry has an invalid id`);
        }
        if (typeof skipped.author !== 'string' || typeof skipped.created_on !== 'string') {
            throw new Error(`${label} skipped entry has an invalid author or time`);
        }
    }
    return entry;
};

/**
 * The app receipt payload (§6.2 Receipts):
 * `{run_id, path, kind, targets, tag, sha, workers: {<worker>: {version_id, tag, sha, release_run_id,
 * cloudflare_deployment_id, index_sha256}}, reanchored: {<worker>: <re-anchor entry>}}`. `chipin-www` has no
 * `index.html`, so its `index_sha256` is null.
 */
export const parseReceiptPayload = raw => {
    let payload = raw;
    if (typeof raw === 'string') {
        try {
            payload = JSON.parse(raw);
        } catch {
            throw new Error('The receipt payload is not JSON');
        }
    }
    exactKeys(
        payload,
        ['run_id', 'path', 'kind', 'targets', 'tag', 'sha', 'workers', 'reanchored'],
        'The receipt payload',
    );
    // Strings only, as the registry contract (`ChipIn-one/.github` PR G) requires (review L4).
    if (typeof payload.run_id !== 'string' || !RUN_ID.test(payload.run_id))
        throw new Error('The receipt run_id is not a run id string');
    if (payload.path !== RECEIPT_WORKFLOW_PATH)
        throw new Error(`The receipt path is ${String(payload.path)}`);
    if (!KINDS.includes(payload.kind))
        throw new Error(`The receipt kind is ${String(payload.kind)}`);
    if (!Object.hasOwn(TARGET_WORKERS, String(payload.targets))) {
        throw new Error(`The receipt targets are ${String(payload.targets)}`);
    }
    if (!TAG_PATTERN.test(String(payload.tag)) || !SHA_PATTERN.test(String(payload.sha))) {
        throw new Error('The receipt tag or sha is invalid');
    }
    exactKeys(payload.workers, PRODUCTION_WORKERS, 'The receipt workers');
    for (const worker of PRODUCTION_WORKERS) {
        const entry = payload.workers[worker];
        const label = `The receipt entry of ${worker}`;
        exactKeys(
            entry,
            [
                'version_id',
                'tag',
                'sha',
                'release_run_id',
                'cloudflare_deployment_id',
                'index_sha256',
            ],
            label,
        );
        if (
            !UUID.test(String(entry.version_id)) ||
            !UUID.test(String(entry.cloudflare_deployment_id))
        ) {
            throw new Error(`${label} has an invalid id`);
        }
        if (!TAG_PATTERN.test(String(entry.tag)) || !SHA_PATTERN.test(String(entry.sha))) {
            throw new Error(`${label} has an invalid tag or sha`);
        }
        if (typeof entry.release_run_id !== 'string' || !RUN_ID.test(entry.release_run_id))
            throw new Error(`${label} has an invalid release_run_id`);
        const indexOk =
            worker === 'chipin-www'
                ? entry.index_sha256 === null
                : HEX64.test(String(entry.index_sha256));
        if (!indexOk) throw new Error(`${label} has an invalid index_sha256`);
    }
    if (
        payload.tag !== payload.workers['chipin-app'].tag ||
        payload.sha !== payload.workers['chipin-app'].sha
    ) {
        throw new Error("The receipt's top-level tag and sha are not the app's");
    }
    if (!isObject(payload.reanchored)) throw new Error('The receipt reanchored is not an object');
    for (const [worker, entry] of Object.entries(payload.reanchored)) {
        if (!PRODUCTION_WORKERS.includes(worker))
            throw new Error(`The receipt reanchored names ${worker}`);
        validateReanchorEntry(entry, `The receipt reanchored entry of ${worker}`);
    }
    return payload;
};

const runIdOfUrl = url =>
    /\/actions\/runs\/([1-9][0-9]{0,15})(?:\/|$)/u.exec(String(url ?? ''))?.[1] ?? null;

const within = (time, start, end) => {
    const value = Date.parse(time);
    return Number.isFinite(value) && value >= Date.parse(start) && value <= Date.parse(end);
};

/**
 * Checks one app receipt Deployment; returns `{ deployment, payload, run }` when valid, or `{ reason }`. `cited`
 * counts the receipts in the environment that cite each run id (one run may be cited by one receipt only).
 */
export const checkAppReceipt = async ({ github, deps }, deployment, cited) => {
    const repo = github.repository;
    if (deployment?.creator?.login !== RECEIPT_CREATOR)
        return { reason: 'not created by github-actions[bot]' };
    if (deployment.task !== RECEIPT_TASK) return { reason: `task ${String(deployment.task)}` };
    let payload;
    try {
        payload = parseReceiptPayload(deployment.payload);
    } catch (error) {
        return { reason: error.message };
    }
    if (deployment.sha !== payload.sha)
        return { reason: 'the Deployment sha is not the payload sha' };
    const statuses = await github.api(
        `/repos/${repo}/deployments/${deployment.id}/statuses?per_page=1`,
    );
    const status = Array.isArray(statuses) ? statuses[0] : null;
    if (status?.state !== 'success') return { reason: 'the newest status is not success' };
    if (runIdOfUrl(status.log_url) !== String(payload.run_id))
        return { reason: 'log_url does not cite the payload run' };
    if ((cited.get(String(payload.run_id)) ?? 0) !== 1)
        return { reason: `run ${payload.run_id} is cited by another receipt` };
    const run = await github.apiOrNull(`/repos/${repo}/actions/runs/${payload.run_id}`);
    if (
        !run ||
        run.path !== RECEIPT_WORKFLOW_PATH ||
        run.event !== 'workflow_dispatch' ||
        run.head_branch !== 'master' ||
        run.status !== 'completed' ||
        run.conclusion !== 'success' ||
        run.run_attempt !== 1 ||
        run.head_repository?.full_name !== repo ||
        status.log_url !== run.html_url
    ) {
        return { reason: `run ${payload.run_id} fails the run rules` };
    }
    // `head_branch` is the ref name, so a run dispatched on a tag named `master` passes the check above; the commit
    // that ran must be on origin/master too, so the workflow file that ran is master's (review 1325 finding 1).
    if (typeof run.head_sha !== 'string' || !(await onMaster(deps, run.head_sha)))
        return { reason: `run ${payload.run_id} did not run a commit on origin/master` };
    if (!within(deployment.created_at, run.run_started_at, run.updated_at))
        return { reason: 'created outside the run' };
    const jobs = await github.list(`/repos/${repo}/actions/runs/${run.id}/jobs?filter=all`, 'jobs');
    if (jobs.length !== 1 || jobs[0].name !== RECEIPT_JOB || jobs[0].conclusion !== 'success') {
        return { reason: `run ${run.id} is not the single registry job` };
    }
    if (!within(deployment.created_at, jobs[0].started_at, jobs[0].completed_at))
        return { reason: 'created outside the job' };
    const log = await github.text(`/repos/${repo}/actions/jobs/${jobs[0].id}/logs`);
    const notices = [...String(log).matchAll(RECEIPT_NOTICE)];
    if (
        notices.length !== 1 ||
        notices[0][1] !== String(deployment.id) ||
        notices[0][2] !== payload.sha
    ) {
        return {
            reason: `run ${run.id} does not hold exactly one receipt notice for this Deployment`,
        };
    }
    for (const worker of PRODUCTION_WORKERS) {
        const entry = payload.workers[worker];
        if (!(await codeRuleOk(deps, entry.tag, entry.sha))) {
            return { reason: `${worker} ${entry.tag} fails the code rule` };
        }
    }
    return { deployment, payload, run };
};

/**
 * Every valid app receipt, newest run first, and the carry-forward receipt (the first of them, or null). `skipped`
 * lists the receipts that failed a rule, with the reason, for the report.
 */
export const loadAppReceipts = async ctx => {
    const environment = encodeURIComponent(APP_RECEIPT_ENVIRONMENT);
    const deployments = await ctx.github.list(
        `/repos/${ctx.github.repository}/deployments?environment=${environment}`,
    );
    const cited = new Map();
    for (const deployment of deployments) {
        let runId = null;
        try {
            const raw =
                typeof deployment.payload === 'string'
                    ? JSON.parse(deployment.payload)
                    : deployment.payload;
            runId = RUN_ID.test(String(raw?.run_id)) ? String(raw.run_id) : null;
        } catch {
            runId = null;
        }
        if (runId) cited.set(runId, (cited.get(runId) ?? 0) + 1);
    }
    const valid = [];
    const skipped = [];
    for (const deployment of deployments) {
        const result = await checkAppReceipt(ctx, deployment, cited);
        if (result.reason) skipped.push({ id: deployment?.id, reason: result.reason });
        else valid.push(result);
    }
    valid.sort((a, b) => b.run.id - a.run.id);
    return { valid, carryForward: valid[0] ?? null, skipped };
};
