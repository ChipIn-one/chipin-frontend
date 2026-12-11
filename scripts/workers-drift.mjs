// The scheduled read-only drift check of the prod Workers, .github/workflows/workers-drift.yml (chipin-frontend#1215,
// docs/architecture/workers-release-flow.md §6.2 "Drift check", review r2 NS3, r3 S2–S4, N4, r4 S-1, Nit 6, r5 SF-1/
// SF-2, r6 SF-A/SF-B, r7 SF-2/SF-3/Nits 1–2, r8 SF-A/Nits 1, 3; r9 follow-ups). It detects; it does not prevent. A red
// run is the alert: GitHub mails it to the user who last changed the workflow's `schedule` line (review r3 N9).
//
// The expected state comes only from the carry-forward receipt (or, in the baseline phase, WORKERS_DRIFT_BASELINE),
// read with the same code as the owner's promote preflight (tools/release-promote/drift.mjs). Every problem is one
// `::error::` line and the run fails when there is any.

import { appendFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { singleVersion } from '../tools/release-promote/cloudflare.mjs';
import {
    APP_RECEIPT_ENVIRONMENT,
    BASELINE_VARIABLE,
    DRIFT_WORKFLOW,
    PRODUCTION_WORKERS,
    REANCHOR_VARIABLE,
    RECEIPT_NOTICE,
    RECEIPT_WORKFLOW,
} from '../tools/release-promote/config.mjs';
import {
    checkHistory,
    findAnchor,
    loadDriftState,
    parseBaseline,
    parseReanchor,
} from '../tools/release-promote/drift.mjs';
import { checkAppReceipt } from '../tools/release-promote/receipts.mjs';
import { VERCEL_APP_PRODUCTION_ENVIRONMENT, VERCEL_BOT } from './workers-release.mjs';
import {
    createCloudflareRead,
    createContext,
    realDeps,
    variablesFromEnv,
} from './workers-production-context.mjs';

/** A re-anchor fails this many scheduled drift runs after the receipt that records it (review r7 SF-3, r8 SF-A). */
export const REANCHOR_SCHEDULED_RUNS = 4;
/** A deployment newer than the anchor with no newer receipt after this long is an unfinished promote. */
export const UNFINISHED_MS = 6 * 60 * 60 * 1000;
const RUN_ID = /^[1-9][0-9]{0,15}$/u;

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** A Deployment payload read leniently (a forged one may be anything); null when it is not a JSON object. */
const lenientPayload = deployment => {
    let payload = deployment?.payload;
    if (typeof payload === 'string') {
        try {
            payload = JSON.parse(payload);
        } catch {
            return null;
        }
    }
    return isObject(payload) ? payload : null;
};

const citedRun = deployment => {
    const runId = lenientPayload(deployment)?.run_id;
    return RUN_ID.test(String(runId)) ? String(runId) : null;
};

const iso = time => new Date(time).toISOString();

/**
 * The values of a receipt run's records-only replay (recovery after a voided receipt, review r6 SF-B, r7 SF-1): tag and
 * release run from the targets' `workers.<target>` entry, not the top-level (app) tag (review r8 Nit 1).
 */
export const replayValues = payload => {
    const targets =
        isObject(payload) && typeof payload.targets === 'string' ? payload.targets : '?';
    const first = { app: 'chipin-app', site: 'chipin-site', 'app+site': 'chipin-app' }[targets];
    const entry = first && isObject(payload?.workers) ? payload.workers[first] : null;
    return {
        tag: isObject(entry) ? String(entry.tag) : '?',
        run: isObject(entry) ? String(entry.release_run_id) : '?',
        targets,
        kind: String(payload?.kind ?? '?'),
    };
};

/** The records-only replay command of a receipt payload. */
export const replayCommand = payload => {
    const { tag, run, targets, kind } = replayValues(payload);
    return [
        'npm run release:promote --',
        tag,
        '--run',
        run,
        '--verify --records',
        ...(targets === 'app+site' ? [] : ['--targets', targets]),
        ...(kind === 'cutover' ? [] : ['--kind', kind]),
    ].join(' ');
};

/** The receipt Deployment id named by the single notice of a receipt run, or null. */
const noticeOf = async (ctx, runId) => {
    const repo = ctx.github.repository;
    const jobs = await ctx.github
        .list(`/repos/${repo}/actions/runs/${runId}/jobs?filter=all`, 'jobs')
        .catch(() => []);
    for (const job of jobs) {
        const log = await ctx.github
            .text(`/repos/${repo}/actions/jobs/${job.id}/logs`)
            .catch(() => '');
        const notices = [...String(log).matchAll(RECEIPT_NOTICE)];
        if (notices.length === 1) return Number(notices[0][1]);
    }
    return null;
};

/**
 * The receipt checks that do not need Cloudflare: the newest app receipt under the full `verifyWorkflowRunReceipt`
 * rules (S1), the newest receipt across both kinds (r4 Nit 6), forged citations (r6 SF-B), the re-anchor window of
 * scheduled runs (r7 SF-3, r8 SF-A) and the leftover baseline (r7 Nit 2, r8 Nit 3).
 */
export const checkReceipts = async (ctx, { currentRunId, baselineSet }) => {
    const repo = ctx.github.repository;
    const problems = [];
    const deployments = await ctx.github.list(
        `/repos/${repo}/deployments?environment=${encodeURIComponent(APP_RECEIPT_ENVIRONMENT)}`,
    );
    const cited = new Map();
    for (const deployment of deployments) {
        const runId = citedRun(deployment);
        if (runId) cited.set(runId, [...(cited.get(runId) ?? []), deployment]);
    }
    const byTime = [...deployments].sort(
        (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id,
    );
    const counts = new Map([...cited].map(([runId, list]) => [runId, list.length]));

    // The newest app receipt under every rule of verifyWorkflowRunReceipt, "newest run" and "no other run" included.
    const newest = byTime[0] ?? null;
    let newestValid = newest === null;
    if (newest !== null) {
        const result = await checkAppReceipt(ctx, newest, counts);
        let reason = result.reason ?? null;
        if (reason === null) {
            const runs = await ctx.github.list(
                `/repos/${repo}/actions/workflows/${RECEIPT_WORKFLOW}/runs`,
                'workflow_runs',
            );
            const newestRun = runs.reduce(
                (top, run) => (top === null || run.id > top.id ? run : top),
                null,
            );
            if (newestRun?.id !== result.run.id) {
                reason = `run ${result.run.id} is not the newest ${RECEIPT_WORKFLOW} run (run ${String(newestRun?.id)} is ${String(newestRun?.status)} / ${String(newestRun?.conclusion)})`;
            } else if (runs.some(run => run.status !== 'completed')) {
                reason = `another ${RECEIPT_WORKFLOW} run is still running`;
            }
        }
        newestValid = reason === null;
        if (!newestValid) {
            problems.push(
                `Untrusted newest app receipt: Deployment ${newest.id} (${String(newest.creator?.login)}, ${String(newest.created_at)}): ${reason}. Every frontend Issue waits until the next good receipt run: replay the carry-forward receipt with --verify --records (§6.2)`,
            );
        }
    }

    // The newest receipt across Production – chipin-frontend and the app receipts: the one completion reads after PR G.
    const vercel = await ctx.github.api(
        `/repos/${repo}/deployments?environment=${encodeURIComponent(VERCEL_APP_PRODUCTION_ENVIRONMENT)}&per_page=10`,
    );
    const newestVercel = (Array.isArray(vercel) ? vercel : []).sort(
        (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id,
    )[0];
    if (
        newestVercel &&
        (newest === null || Date.parse(newestVercel.created_at) > Date.parse(newest.created_at)) &&
        newestVercel.creator?.login !== VERCEL_BOT
    ) {
        problems.push(
            `Forged ${VERCEL_APP_PRODUCTION_ENVIRONMENT} Deployment ${newestVercel.id} by ${String(newestVercel.creator?.login)} is the newest production receipt: completion stalls on it after PR G (r4 Nit 6)`,
        );
    }

    // Forged citations: a run cited by more than one receipt voids its receipt (one run id, one receipt).
    for (const [runId, list] of cited) {
        if (list.length < 2) continue;
        const own = await noticeOf(ctx, runId);
        const ownDeployment = list.find(deployment => deployment.id === own) ?? null;
        const others = list.filter(deployment => deployment !== ownDeployment);
        const payload = ownDeployment ? lenientPayload(ownDeployment) : null;
        const values = replayValues(payload);
        const voided = ownDeployment
            ? `its receipt ${ownDeployment.id} (tag ${values.tag}, release run ${values.run}, targets ${values.targets}, kind ${values.kind})`
            : 'its receipt (its own notice names none of them)';
        problems.push(
            `Forged citation: ${others.map(deployment => `Deployment ${deployment.id} (${String(deployment.creator?.login)})`).join(', ')} cites receipt run ${runId}, which voids ${voided}. Recover with: ${payload ? replayCommand(payload) : 'a records-only replay of that run'}`,
        );
    }

    // Re-anchor window (r7 SF-3, r8 SF-A): any app receipt Deployment with a non-empty `reanchored`, valid or not,
    // fails the first four scheduled drift runs that start after it; dispatched runs fail too but are not counted.
    const recorded = deployments.filter(deployment => {
        const reanchored = lenientPayload(deployment)?.reanchored;
        return isObject(reanchored) && Object.keys(reanchored).length > 0;
    });
    if (recorded.length > 0) {
        const scheduled = (
            await ctx.github.list(
                `/repos/${repo}/actions/workflows/${DRIFT_WORKFLOW}/runs?event=schedule&status=completed`,
                'workflow_runs',
            )
        ).filter(
            run =>
                run.event === 'schedule' &&
                run.status === 'completed' &&
                String(run.id) !== String(currentRunId),
        );
        for (const deployment of recorded) {
            const after = scheduled.filter(
                run => Date.parse(run.created_at) > Date.parse(deployment.created_at),
            ).length;
            if (after >= REANCHOR_SCHEDULED_RUNS) continue;
            const reanchored = lenientPayload(deployment).reanchored;
            const details = Object.entries(reanchored)
                .map(([worker, entry]) => {
                    const skipped = Array.isArray(entry?.skipped) ? entry.skipped : [];
                    return `${worker} on ${String(entry?.deployment_id)} (set ${String(entry?.set_at)}${entry?.incomplete === true ? ', INCOMPLETE listing' : ''}), skipped ${skipped.length}: ${skipped.map(item => `${String(item?.deployment_id)}/${String(item?.version_id)} by ${String(item?.author) || '-'}`).join(', ') || 'none'}`;
                })
                .join('; ');
            problems.push(
                `Re-anchored: receipt Deployment ${deployment.id}, created by ${String(deployment.creator?.login)} at ${String(deployment.created_at)}, records a re-anchor: ${details}. This alert stays for ${REANCHOR_SCHEDULED_RUNS - after} more scheduled drift run(s); if you did not run --reanchor, treat it as an incident`,
            );
        }
    }

    // Baseline left over: delete WORKERS_DRIFT_BASELINE once a release or rollback receipt exists, valid or not.
    if (baselineSet) {
        const normal = deployments.find(deployment =>
            ['release', 'rollback'].includes(lenientPayload(deployment)?.kind),
        );
        if (normal) {
            problems.push(
                `${BASELINE_VARIABLE} is left over: the ${lenientPayload(normal).kind} receipt Deployment ${normal.id} exists. Run: gh variable delete ${BASELINE_VARIABLE}`,
            );
        }
    }
    return problems;
};

const sameSkipped = (a, b) => {
    const key = list =>
        list
            .map(
                item =>
                    `${item.deployment_id} ${item.version_id} ${item.author} ${item.created_on}`,
            )
            .sort()
            .join('\n');
    return key(a) === key(b);
};

/**
 * The per-Worker checks: active state, history and known versions (the anchor included), unfinished promotes, the
 * re-anchor anchor and its skipped list, and the `workers_dev` / `preview_urls` settings.
 */
export const checkWorkers = async (ctx, state) => {
    const problems = [];
    const now = ctx.deps.now();
    const carryForward = state.receipts.carryForward;
    for (const worker of PRODUCTION_WORKERS) {
        const deployments = await ctx.cloudflare.deployments(worker);
        const active = deployments.at(-1) ?? null;
        const expected =
            carryForward?.payload.workers[worker].version_id ??
            state.baseline?.[worker]?.version_id ??
            null;
        const source = carryForward
            ? `the carry-forward receipt (run ${carryForward.run.id})`
            : BASELINE_VARIABLE;
        if (active === null) {
            problems.push(`${worker} has no deployment`);
        } else if (expected !== null && singleVersion(active) !== expected) {
            problems.push(
                `${worker}: the active deployment ${active.id} (${iso(active.createdOn)}, ${active.author || 'unknown author'}) is ${active.versions.map(version => `${version.id}@${version.percentage}`).join(' ')}, not ${expected}@100 of ${source}`,
            );
        }
        const history = checkHistory(worker, deployments, state, ctx.q14);
        problems.push(...history.problems);
        if (history.anchor !== null) {
            for (const deployment of history.history) {
                if (deployment.id === history.anchor.id) continue;
                if (now - deployment.createdOn > UNFINISHED_MS) {
                    problems.push(
                        `${worker}: deployment ${deployment.id} (${iso(deployment.createdOn)}) is newer than the anchor and no newer receipt followed within 6 hours: an unfinished promote? Run the promote tool again`,
                    );
                }
            }
        }
        const entry = state.reanchor[worker];
        if (history.source === REANCHOR_VARIABLE) {
            problems.push(
                `Re-anchored: ${worker} is anchored on ${REANCHOR_VARIABLE} deployment ${entry.deployment_id} (set ${entry.set_at}${entry.incomplete ? ', INCOMPLETE listing' : ''}); skipped: ${entry.skipped.map(item => `${item.deployment_id}/${item.version_id} by ${item.author || '-'}`).join(', ') || 'none'}. Write its receipt now (--verify --records); if you did not run --reanchor, treat it as an incident`,
            );
        }
        if (entry) {
            // The skipped list against Cloudflare, while the listing still reaches the previous anchor.
            const previous = findAnchor(worker, deployments, { ...state, reanchor: {} }).anchor;
            const target = deployments.find(deployment => deployment.id === entry.deployment_id);
            if (previous && target && !entry.incomplete && previous.createdOn < target.createdOn) {
                const skipped = deployments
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
                            created_on: iso(deployment.createdOn),
                        })),
                    );
                if (!sameSkipped(skipped, entry.skipped)) {
                    problems.push(
                        `Re-anchored: the ${REANCHOR_VARIABLE} entry of ${worker} lists ${entry.skipped.length} skipped deployment version(s), Cloudflare shows ${skipped.length} since ${previous.id}: the variable was not written by --reanchor`,
                    );
                }
            }
        }
        const settings = await ctx.cloudflare.settings(worker);
        if (settings.workersDev) problems.push(`${worker}: workers_dev is on`);
        if (settings.previewUrls) problems.push(`${worker}: preview_urls is on`);
    }
    return problems;
};

/**
 * The whole drift check. `variables` are the raw variable texts (null = unset). A variable that is not shaped as the
 * tool writes it is a problem, and the rules then run without it (fail closed: its anchors and versions do not count).
 */
export const runDrift = async (ctx, { currentRunId, variables }) => {
    const problems = [];
    const usable = { ...variables };
    if (variables[REANCHOR_VARIABLE] !== null) {
        try {
            parseReanchor(variables[REANCHOR_VARIABLE]);
        } catch (error) {
            problems.push(
                `Re-anchored: ${REANCHOR_VARIABLE} is not shaped as --reanchor writes it (${error.message}); its entries are ignored`,
            );
            usable[REANCHOR_VARIABLE] = null;
        }
    }
    if (variables[BASELINE_VARIABLE] !== null) {
        try {
            parseBaseline(variables[BASELINE_VARIABLE]);
        } catch (error) {
            problems.push(`${BASELINE_VARIABLE} is invalid (${error.message}); it is ignored`);
            usable[BASELINE_VARIABLE] = null;
        }
    }
    const github = { ...ctx.github, variable: async name => usable[name] ?? null };
    const scoped = { ...ctx, github };
    problems.push(
        ...(await checkReceipts(scoped, {
            currentRunId,
            baselineSet: variables[BASELINE_VARIABLE] !== null,
        })),
    );
    const state = await loadDriftState(scoped);
    problems.push(...(await checkWorkers(scoped, state)));
    return problems;
};

export const main = async (env = process.env) => {
    const deps = realDeps(env);
    try {
        const cloudflare = createCloudflareRead({
            fetchImpl: deps.fetch,
            token: env.CLOUDFLARE_API_TOKEN_READ,
            accountId: env.CLOUDFLARE_ACCOUNT_ID,
        });
        const variables = variablesFromEnv(env);
        const ctx = createContext({ deps, cloudflare, variables });
        const problems = await runDrift(ctx, { currentRunId: env.GITHUB_RUN_ID, variables });
        for (const problem of problems) deps.log(`::error::${problem}`);
        if (env.GITHUB_STEP_SUMMARY) {
            appendFileSync(
                env.GITHUB_STEP_SUMMARY,
                [
                    '## Workers drift check',
                    '',
                    ...(problems.length === 0
                        ? ['No drift: all three prod Workers match the carry-forward receipt.']
                        : problems.map(problem => `- ${problem}`)),
                    '',
                ].join('\n'),
            );
        }
        if (problems.length > 0) process.exitCode = 1;
        return problems;
    } finally {
        rmSync(deps.tmpRoot, { recursive: true, force: true });
    }
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main().catch(error => {
        process.stdout.write(
            `::error::${error instanceof Error ? error.message : String(error)}\n`,
        );
        process.exitCode = 1;
    });
}
