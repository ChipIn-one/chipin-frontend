// The owner's promote tool (chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2, D7):
//   npm run release:promote -- <tag> [--run <id>] [--targets app|site]
//       [--rehearsal | --cutover | --verify | --reanchor app|site|www] [--records]
//       [--kind release|rollback] [--accept-drift]
// It always runs from the `master` tip (never from the tag's code), with Node built-ins and the pinned `wrangler` of
// tools/release-promote/package-lock.json (`npm ci --ignore-scripts` in this folder only). The owner's Cloudflare
// token is read at start and passed only into the environment of the `wrangler` child processes.
// Rollback is the same command with an older tag.

import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

import { qualifiesRun } from '../../scripts/workers-release.mjs';
import { nonTargets, parseArgs } from './args.mjs';
import {
    createCloudflare,
    needsOwnerRedeploy,
    singleVersion,
    versionAuthorOk,
} from './cloudflare.mjs';
import {
    APP_RECEIPT_ENVIRONMENT,
    FOLLOWUP_WORKFLOW,
    HOSTS,
    KEYCHAIN_SERVICE,
    PRODUCTION_WORKERS,
    Q14,
    REANCHOR_VARIABLE,
    RECEIPT_WORKFLOW,
    RELEASE_OWNER,
    TAG_PATTERN,
    WORKER_CONFIG,
} from './config.mjs';
import { baseAnchor, parseReanchor, preflight, skippedBetween } from './drift.mjs';
import { createGitHub, onMaster, qualifyingRuns, readRunRecord, tagCommit } from './github.mjs';
import { smokeWorker, smokeWorkersDev } from './smoke.mjs';

const SMOKE_ATTEMPTS = 3;
const SMOKE_RETRY_MS = 10_000;
const RECEIPT_POLL_MS = 15_000;
const RECEIPT_POLLS = 120;

class Stop extends Error {}

const errorText = error => (error instanceof Error ? error.message : String(error));

/** The manual command for a revert or rollback the tool could not do (review M3). */
const manualDeploy = (worker, versionId) =>
    `(cd tools/release-promote && CLOUDFLARE_API_TOKEN="$(security find-generic-password -s ${KEYCHAIN_SERVICE} -w)" node_modules/.bin/wrangler versions deploy ${versionId}@100 --config ../../${WORKER_CONFIG[worker]} --env production --yes), or the Cloudflare dashboard: Workers > ${worker} > Deployments`;

const semver = tag => TAG_PATTERN.exec(tag).slice(1).map(Number);
const olderThan = (a, b) => {
    const [x, y] = [semver(a), semver(b)];
    for (let index = 0; index < 3; index += 1)
        if (x[index] !== y[index]) return x[index] < y[index];
    return false;
};

// --- trusted code (§6.2 "Trusted code") ---

const checkTrustedCode = async deps => {
    if ((await deps.git(['status', '--porcelain', '--untracked-files=all'])).trim() !== '') {
        throw new Stop(
            'The checkout is not clean; run the tool from a clean checkout of the master tip',
        );
    }
    await deps.git(['fetch', '--quiet', '--force', '--tags', 'origin', 'master']);
    const head = (await deps.git(['rev-parse', 'HEAD'])).trim();
    const master = (await deps.git(['rev-parse', 'origin/master'])).trim();
    if (head !== master)
        throw new Stop(
            `HEAD ${head} is not the fetched origin/master ${master}; check out the master tip`,
        );
};

// --- the candidate (promote step 2: run rules, code rules, Cloudflare, duplicate tag) ---

export const findCandidate = async (ctx, { tag, run: runId, targets }) => {
    const repo = ctx.github.repository;
    let entry = null;
    if (runId) {
        const run = await ctx.github.apiOrNull(`/repos/${repo}/actions/runs/${runId}`);
        if (!run || !qualifiesRun(run, { owner: ctx.owner, repository: repo })) {
            throw new Stop(
                `release.yml run ${runId} fails the run rules (release.yml, workflow_dispatch, master, success, the owner)`,
            );
        }
        const record = await ctx.runRecord(run);
        if (!record)
            throw new Stop(`release.yml run ${runId} has no record of a successful attempt`);
        entry = { run, ...record };
    } else {
        for (const run of await qualifyingRuns(ctx.github, ctx.owner)) {
            const record = await ctx.runRecord(run);
            if (record?.record.tag === tag) {
                entry = { run, ...record };
                break;
            }
        }
        if (!entry) {
            throw new Stop(
                `No qualifying release.yml run records ${tag}; dispatch release.yml with mode=deploy_existing_tag and tag ${tag} first`,
            );
        }
    }
    const { record } = entry;
    if (record.tag !== tag)
        throw new Stop(`release.yml run ${entry.run.id} records ${record.tag}, not ${tag}`);
    const commit = await tagCommit(ctx.deps, tag);
    if (commit !== record.sha)
        throw new Stop(
            `The record names ${record.sha}, but ${tag} is ${String(commit)}: refused (B1)`,
        );
    if (!(await onMaster(ctx.deps, record.sha)))
        throw new Stop(`${record.sha} is not on origin/master: refused (B1)`);
    for (const worker of targets) {
        if (!Object.hasOwn(record.workers, worker)) {
            throw new Stop(
                `release.yml run ${entry.run.id} did not upload ${worker}; use --targets or another run`,
            );
        }
    }
    const sha12 = record.sha.slice(0, 12);
    for (const worker of targets) {
        const versionId = record.workers[worker];
        const version = await ctx.cloudflare.version(worker, versionId);
        if (!version)
            throw new Stop(
                `Cloudflare has no version ${versionId} on ${worker} (retention?): run release.yml mode=deploy_existing_tag`,
            );
        if (version.tag !== sha12 || version.message !== `${tag} ${record.sha}`) {
            throw new Stop(
                `${worker} version ${versionId} has tag ${version.tag} / message "${version.message}", not ${sha12} / "${tag} ${record.sha}"`,
            );
        }
        if (!versionAuthorOk(version, ctx.q14))
            throw new Stop(
                `${worker} version ${versionId} was not uploaded by the release token (Q14)`,
            );
        if (!runId) {
            const same = (await ctx.cloudflare.versions(worker)).filter(
                candidate => candidate.tag === sha12,
            );
            if (same.length > 1) {
                throw new Stop(
                    `${worker} holds ${same.length} versions tagged ${sha12}; name the release.yml run with --run <id>`,
                );
            }
            // `wrangler versions list` returns only the most recent versions (review L6).
            ctx.deps.log(
                `${worker}: no other recent version tagged ${sha12} (wrangler lists only the most recent versions, so an older duplicate upload is not seen; --run <id> pins the run)`,
            );
        }
    }
    return entry;
};

// --- smoke with a short bounded retry (edge propagation) ---

const smoke = async (ctx, { worker, host, override, manifest }) => {
    let failures = [];
    for (let attempt = 1; attempt <= SMOKE_ATTEMPTS; attempt += 1) {
        failures = [
            ...(await smokeWorker(ctx.deps.fetch, {
                worker,
                host,
                override,
                manifest: manifest ?? null,
            })),
            ...(await smokeWorkersDev(ctx.deps.fetch, [worker])),
        ];
        if (failures.length === 0) return [];
        if (attempt < SMOKE_ATTEMPTS) await ctx.deps.sleep(SMOKE_RETRY_MS);
    }
    return failures;
};

/** The smoke, where an exception inside it counts as a failed smoke, so it never skips a revert (review M3). */
const safeSmoke = async (ctx, options) => {
    try {
        return await smoke(ctx, options);
    } catch (error) {
        return [`the smoke itself failed: ${errorText(error)}`];
    }
};

/**
 * Deploys `<to>@100` after a failed smoke. When that deploy fails, it stops with a message that names the Worker,
 * what is live and the manual command (review M3); `stranded` says what stays live.
 */
const revert = async (ctx, { worker, to, message, progress, reason, failures, stranded }) => {
    try {
        await ctx.cloudflare.deploy(worker, [[to, 100]], message);
    } catch (error) {
        progress[worker] = `${reason}; REVERT FAILED: ${stranded}`;
        throw new Stop(
            `${worker}: ${reason}, and the revert to ${to} FAILED (${errorText(error)}): ${stranded}. Revert it by hand now: ${manualDeploy(worker, to)}\n  ${failures.join('\n  ')}`,
        );
    }
};

// --- one Worker: steps 3-6, with the resume and Q14 rules (§6.2 "Order, failure and resume") ---

/** A known `<previous>` for the two-step owner re-deploy (review r6 Nit 3, r7 Nit 4), or null. */
const knownPrevious = async (ctx, state, worker, active) => {
    const receiptVersion = state.receipts.carryForward?.payload.workers[worker].version_id;
    if (receiptVersion && receiptVersion !== active) return receiptVersion;
    for (const { record } of state.runs) {
        const versionId = record.workers[worker];
        if (versionId && versionId !== active && (await ctx.cloudflare.version(worker, versionId)))
            return versionId;
    }
    return null;
};

const promoteWorker = async (ctx, { worker, newId, host, manifest, tag, state, progress }) => {
    const log = ctx.deps.log;
    const message = `release:promote ${tag}`;
    const status = await ctx.cloudflare.status(worker);
    const single = singleVersion(status);
    // The two-step owner re-deploy interrupted between its steps leaves `<new>@100 <previous>@0`: traffic is already
    // at 100% on the new version, so the re-run finishes the second step (review L2).
    const halfway =
        single === null &&
        status.versions.length === 2 &&
        status.versions.some(version => version.id === newId && version.percentage === 100);
    if (single === newId || halfway) {
        if (single === newId && !needsOwnerRedeploy(status, ctx.q14)) {
            log(`${worker}: already at 100% on ${newId}; steps 3-6 skipped`);
            progress[worker] = 'already active';
            return null;
        }
        if (halfway) {
            log(
                `${worker}: resuming the owner re-deploy: ${newId} at 100% next to a version at 0%; deploying ${newId}@100`,
            );
            await ctx.cloudflare.deploy(worker, [[newId, 100]], message);
        } else {
            // Q14 holds and the active deployment is not the owner's (break-glass, dashboard, CI token): re-deploy the
            // same version with the owner's token, smoke it, and do not revert on failure (review r4 S-2, r5 N-3).
            log(
                `${worker}: active deployment by ${status.author || 'unknown'}, not the owner's token; re-deploying ${newId}`,
            );
            if (ctx.q14.sameVersionDeployIsNew) {
                await ctx.cloudflare.deploy(worker, [[newId, 100]], message);
            } else {
                const previous = await knownPrevious(ctx, state, worker, newId);
                if (!previous) {
                    throw new Stop(
                        `${worker}: no known previous version for the two-step re-deploy; dispatch release.yml mode=deploy_existing_tag of any released tag, then run this again`,
                    );
                }
                await ctx.cloudflare.deploy(
                    worker,
                    [
                        [newId, 100],
                        [previous, 0],
                    ],
                    message,
                );
                await ctx.cloudflare.deploy(worker, [[newId, 100]], message);
            }
        }
        const failures = await safeSmoke(ctx, { worker, host, override: null, manifest });
        if (failures.length > 0)
            throw new Stop(
                `${worker}: post-promote smoke failed after the owner re-deploy (no revert):\n  ${failures.join('\n  ')}`,
            );
        progress[worker] = 're-deployed by the owner';
        return null;
    }
    let current;
    if (single !== null) {
        current = single;
        await ctx.cloudflare.deploy(
            worker,
            [
                [current, 100],
                [newId, 0],
            ],
            message,
        );
        log(`${worker}: ${newId} added at 0% next to ${current}`);
    } else {
        const atZero = status.versions.find(
            version => version.id === newId && version.percentage === 0,
        );
        const full = status.versions.find(version => version.percentage === 100);
        if (status.versions.length !== 2 || !atZero || !full) {
            throw new Stop(
                `${worker}: the active deployment ${status.id} is a split (${status.versions.map(v => `${v.id}@${v.percentage}`).join(' ')}); fix it by hand first`,
            );
        }
        current = full.id;
        log(`${worker}: resuming with ${newId} already at 0% next to ${current}`);
    }
    progress[worker] = `at 0% (previous ${current})`;
    const before = await safeSmoke(ctx, { worker, host, override: newId, manifest });
    if (before.length > 0) {
        await revert(ctx, {
            worker,
            to: current,
            message,
            progress,
            reason: 'override smoke failed',
            failures: before,
            stranded: `${newId} stays at 0% next to ${current}@100 (no traffic on it)`,
        });
        progress[worker] = `smoke failed, back on ${current}`;
        throw new Stop(
            `${worker}: override smoke failed; the version is back to 0%:\n  ${before.join('\n  ')}`,
        );
    }
    await ctx.cloudflare.deploy(worker, [[newId, 100]], message);
    progress[worker] = `promoted (previous ${current})`;
    // From here on every failure reverts: safeSmoke turns an exception into a failed smoke (review M3).
    const after = await safeSmoke(ctx, { worker, host, override: null, manifest });
    if (after.length > 0) {
        await revert(ctx, {
            worker,
            to: current,
            message,
            progress,
            reason: 'post-promote smoke failed',
            failures: after,
            stranded: `${newId}@100 LIVE, not reverted`,
        });
        progress[worker] = `post-promote smoke failed, reverted to ${current}`;
        throw new Stop(
            `${worker}: post-promote smoke failed; reverted to ${current}:\n  ${after.join('\n  ')}`,
        );
    }
    log(`${worker}: ${newId} at 100%, smokes passed`);
    return current;
};

// --- records (promote step 7, --verify --records) ---

const receiptRuns = async ctx => {
    const data = await ctx.github.api(
        `/repos/${ctx.github.repository}/actions/workflows/${RECEIPT_WORKFLOW}/runs?event=workflow_dispatch&branch=master&per_page=20`,
    );
    return Array.isArray(data?.workflow_runs) ? data.workflow_runs : [];
};

const dispatchRecords = async (ctx, { tag, runId, targets, kind }) => {
    // The dispatch returns no run id, so the run is the one that did not exist before it (review L1): every run listed
    // before the dispatch, and every older id, is dropped; more than one new owner run means a concurrent dispatch.
    // release-after-promote.yml (PR 4c) echoes no nonce in its run-name, so a nonce is not used.
    const existing = await receiptRuns(ctx);
    const seen = new Set(existing.map(candidate => candidate.id));
    const newest = Math.max(0, ...seen);
    await ctx.github.dispatch(RECEIPT_WORKFLOW, {
        tag,
        release_run_id: String(runId),
        targets,
        kind,
    });
    ctx.deps.log(
        `Dispatched ${RECEIPT_WORKFLOW} (tag ${tag}, release run ${runId}, targets ${targets}, kind ${kind})`,
    );
    let run = null;
    for (let poll = 0; poll < RECEIPT_POLLS; poll += 1) {
        await ctx.deps.sleep(RECEIPT_POLL_MS);
        const fresh = (await receiptRuns(ctx)).filter(
            candidate =>
                !seen.has(candidate.id) &&
                candidate.id > newest &&
                candidate.actor?.login === ctx.owner,
        );
        if (fresh.length > 1) {
            throw new Stop(
                `${fresh.length} new ${RECEIPT_WORKFLOW} runs appeared (${fresh.map(candidate => candidate.id).join(', ')}): another dispatch ran at the same time. Check them, then run this command again`,
            );
        }
        run = fresh[0] ?? null;
        if (run?.status === 'completed') break;
    }
    if (run?.status !== 'completed')
        throw new Stop(
            `${RECEIPT_WORKFLOW} did not complete in time${run ? ` (run ${run.id} is ${run.status})` : ' (no new run seen)'}; check it, then run this command again`,
        );
    ctx.deps.log(`${RECEIPT_WORKFLOW} run ${run.id}: ${run.conclusion} ${run.html_url ?? ''}`);
    if (run.conclusion !== 'success') {
        throw new Stop(
            `${RECEIPT_WORKFLOW} run ${run.id} concluded ${run.conclusion}; fix the cause and run this command again (a new dispatch, never GitHub's Re-run)`,
        );
    }
    await ctx.github.dispatch(FOLLOWUP_WORKFLOW, { receipt_run_id: String(run.id) });
    ctx.deps.log(`Dispatched ${FOLLOWUP_WORKFLOW} for receipt run ${run.id}`);
    return run;
};

/** The next step after a stopped promote (review L9): the tool wrote no records for this run. */
const nextStep = (args, state) => {
    const lines = [
        'Next: no records were written for this run. Fix the cause and run the same command again; it resumes where it stopped.',
    ];
    const receipt = state.receipts.carryForward?.payload;
    if (args.mode === 'promote' && receipt) {
        const shortTargets = receipt.targets === 'site' ? 'site' : 'app';
        const entry = receipt.workers[shortTargets === 'site' ? 'chipin-site' : 'chipin-app'];
        const targetsFlag = receipt.targets === 'app+site' ? '' : ` --targets ${receipt.targets}`;
        lines.push(
            `If production stays on the receipted release instead, record that state with a records-only run, or workers-drift.yml reports an unfinished promote after 6 hours: npm run release:promote -- ${entry.tag} --run ${entry.release_run_id} --verify --records${targetsFlag} --kind ${receipt.kind}`,
        );
    }
    return lines.join('\n');
};

// --- preflight with its report and --accept-drift (promote step 1) ---

const runPreflight = async (ctx, args) => {
    const reanchor = args.mode === 'reanchor';
    const result = await preflight(ctx, { skipHistory: reanchor });
    const log = ctx.deps.log;
    for (const worker of PRODUCTION_WORKERS) {
        const { anchor, source, history } = result.histories[worker];
        log(
            `${worker}: anchor ${anchor ? `${anchor.id} (${source})` : 'none'}; ${history.length} deployment(s) checked`,
        );
    }
    if (result.fatal.length > 0)
        throw new Stop(`Preflight refused (not overridable):\n  ${result.fatal.join('\n  ')}`);
    if (result.problems.length > 0) {
        const report = `Preflight found drift:\n  ${result.problems.join('\n  ')}`;
        if (reanchor || !args.acceptDrift)
            throw new Stop(
                `${report}${reanchor ? '' : '\nRe-run with --accept-drift to override after reading this report.'}`,
            );
        log(report);
        const answer = await ctx.deps.prompt('Type ACCEPT DRIFT to continue despite this report: ');
        if (answer.trim() !== 'ACCEPT DRIFT') throw new Stop('Drift not accepted; nothing changed');
    }
    return result;
};

// --- modes ---

const checkSingleAtRecorded = (status, versionId) => singleVersion(status) === versionId;

const verifyTargets = async (ctx, { args, entry, hosts }) => {
    const problems = [];
    for (const worker of args.targets) {
        const status = await ctx.cloudflare.status(worker);
        if (!checkSingleAtRecorded(status, entry.record.workers[worker])) {
            problems.push(
                `${worker} is not a single version at 100% on the recorded ${entry.record.workers[worker]}`,
            );
            continue;
        }
        const failures = await smoke(ctx, {
            worker,
            host: hosts[worker],
            override: null,
            manifest: entry.manifests[worker],
        });
        problems.push(...failures);
    }
    return problems;
};

const recordsKind = (args, state) => {
    if (state.receipts.carryForward === null) {
        if (args.explicitTargets)
            throw new Stop(
                'No valid app receipt exists yet (cut-over records): every Worker must be a target; drop --targets',
            );
        if (args.kind && args.kind !== 'cutover')
            throw new Stop(
                `No valid app receipt exists yet, so the kind is cutover, not ${args.kind}`,
            );
        return 'cutover';
    }
    if (!args.kind)
        throw new Stop('--verify --records needs --kind: the kind of the run being replayed');
    return args.kind;
};

const promoteKind = (args, state) => {
    if (args.kind) return args.kind;
    const current = state.receipts.carryForward?.payload.workers[args.targets[0]].tag;
    if (current && olderThan(args.tag, current)) {
        throw new Stop(
            `${args.tag} is older than the receipted ${current}: pass --kind rollback (or --kind release)`,
        );
    }
    return 'release';
};

const reanchorMode = async (ctx, args, pre) => {
    const worker = args.reanchor;
    const { state } = pre;
    const status = await ctx.cloudflare.status(worker);
    const active = singleVersion(status);
    if (active === null)
        throw new Stop(
            `${worker} is not at a single version at 100%; restore a known version first (promote or rollback with --accept-drift)`,
        );
    let known = state.receipts.carryForward?.payload.workers[worker].version_id === active;
    if (!known) {
        const entry = await findCandidate(ctx, { tag: args.tag, run: args.run, targets: [worker] });
        known = entry.record.workers[worker] === active;
    }
    if (!known)
        throw new Stop(
            `${worker} is active on ${active}, which is neither the carry-forward receipt's nor ${args.tag}'s recorded version`,
        );
    // The skipped list runs from the receipt or baseline anchor, never from an earlier re-anchor entry: the range
    // workers-drift.yml (PR 4c) recomputes to check it (review L3).
    const deployments = pre.deployments[worker];
    const { anchor, source } = baseAnchor(worker, deployments, state);
    const target = deployments.find(deployment => deployment.id === status.id) ?? status;
    const incomplete = anchor === null;
    const skipped = skippedBetween(
        deployments.filter(deployment => deployment.id !== status.id),
        incomplete ? { createdOn: Number.NEGATIVE_INFINITY } : anchor,
        incomplete ? { createdOn: Number.POSITIVE_INFINITY } : target,
    );
    const log = ctx.deps.log;
    log(
        incomplete
            ? `${worker}: the listing does not reach the receipt or baseline anchor; it shows:`
            : `${worker}: deployments since the anchor ${anchor.id} (${source}) that will be skipped:`,
    );
    for (const entry of skipped) {
        const mark = state.known[worker].has(entry.version_id) ? '' : '  UNKNOWN';
        log(
            `  ${entry.deployment_id} ${entry.version_id} ${entry.author || '-'} ${entry.created_on}${mark}`,
        );
    }
    const count = new Set(skipped.map(entry => entry.deployment_id)).size;
    const expected = `${worker} ${incomplete ? 'INCOMPLETE' : count}`;
    const answer = await ctx.deps.prompt(
        `Type "${expected}" to re-anchor ${worker} on ${status.id}: `,
    );
    if (answer.trim() !== expected) throw new Stop('Not confirmed; nothing changed');
    const again = await ctx.cloudflare.status(worker);
    if (again.id !== status.id)
        throw new Stop(`${worker}'s active deployment changed since the check; nothing written`);
    const currentText = await ctx.github.variable(REANCHOR_VARIABLE);
    const value = currentText === null ? {} : parseReanchor(currentText);
    value[worker] = {
        deployment_id: status.id,
        set_at: new Date(ctx.deps.now()).toISOString(),
        incomplete,
        skipped,
    };
    await ctx.github.setVariable(REANCHOR_VARIABLE, JSON.stringify(value));
    const kind = state.receipts.carryForward?.payload.kind ?? 'cutover';
    log(
        `${REANCHOR_VARIABLE} written for ${worker}. Now write the receipt with a records-only run of the active release, --kind ${kind}:`,
    );
    log(
        `  npm run release:promote -- <active tag> --run <its release.yml run> --verify --records --kind ${kind}`,
    );
};

/** Runs the tool. `deps` holds every side effect (tests inject fakes); returns a summary object. */
export const run = async (argv, deps) => {
    const args = parseArgs(argv);
    await checkTrustedCode(deps);
    await deps.readToken();
    const github = createGitHub(deps, deps.repository);
    const records = new Map();
    // A fresh directory per run for the untrusted record artifacts (§6.2, review r3 N9).
    const downloads = mkdtempSync(join(deps.tmpRoot, 'records-'));
    const ctx = {
        deps,
        github,
        cloudflare: createCloudflare(deps),
        q14: deps.q14 ?? Q14,
        owner: deps.owner ?? RELEASE_OWNER,
        runRecord: run => {
            if (!records.has(run.id)) records.set(run.id, readRunRecord(github, run, downloads));
            return records.get(run.id);
        },
    };
    const pre = await runPreflight(ctx, args);
    if (args.mode === 'rehearsal' || args.mode === 'cutover') {
        // Both run the full promote on the prod Workers; once a receipt Deployment exists they are production, so
        // these cut-over-only modes are refused (review M1).
        const { carryForward, valid, skipped } = pre.state.receipts;
        const count = valid.length + skipped.length;
        if (carryForward !== null || count > 0) {
            throw new Stop(
                `--${args.mode} is only for the cut-over, and the Workers are production: the environment ${APP_RECEIPT_ENVIRONMENT} holds ${count} Deployment(s). Use a normal promote`,
            );
        }
    }
    if (args.mode === 'reanchor') {
        await reanchorMode(ctx, args, pre);
        return { mode: 'reanchor' };
    }
    const entry = await findCandidate(ctx, args);
    const hosts = args.mode === 'rehearsal' || args.mode === 'cutover' ? HOSTS.cutover : HOSTS.real;
    deps.log(
        `Candidate: ${args.tag} (${entry.record.sha}) from release.yml run ${entry.run.id}, attempt ${entry.record.run_attempt}`,
    );

    if (args.mode === 'verify') {
        const kind = args.records ? recordsKind(args, pre.state) : null;
        const problems = await verifyTargets(ctx, { args, entry, hosts });
        if (args.records) {
            for (const worker of nonTargets(args.targets)) {
                const expected =
                    pre.state.receipts.carryForward?.payload.workers[worker].version_id;
                if (!checkSingleAtRecorded(await ctx.cloudflare.status(worker), expected)) {
                    problems.push(
                        `${worker} (not a target) is not a single version at 100% on the carry-forward receipt's ${String(expected)}`,
                    );
                }
            }
            if (problems.length > 0)
                throw new Stop(
                    `Records refused (no traffic is changed in this mode):\n  ${problems.join('\n  ')}`,
                );
            await dispatchRecords(ctx, {
                tag: args.tag,
                runId: entry.run.id,
                targets: args.targetsInput,
                kind,
            });
            return { mode: 'records', kind };
        }
        if (problems.length > 0) throw new Stop(`Verify failed:\n  ${problems.join('\n  ')}`);
        deps.log('Verify passed');
        return { mode: 'verify' };
    }

    const kind = args.mode === 'promote' ? promoteKind(args, pre.state) : null;
    const progress = {};
    const previous = {};
    try {
        for (const worker of args.targets) {
            previous[worker] = await promoteWorker(ctx, {
                worker,
                newId: entry.record.workers[worker],
                host: hosts[worker],
                manifest: entry.manifests[worker],
                tag: args.tag,
                state: pre.state,
                progress,
            });
        }
    } catch (error) {
        for (const worker of PRODUCTION_WORKERS) {
            const status = await ctx.cloudflare.status(worker).catch(() => null);
            deps.log(
                `${worker}: ${status ? status.versions.map(v => `${v.id}@${v.percentage}`).join(' ') : 'unknown'}; ${progress[worker] ?? 'not started'}`,
            );
        }
        const done = Object.keys(previous).filter(worker => previous[worker]);
        const rollbackFailures = [];
        if (
            args.targets.includes('chipin-app') &&
            args.targets.includes('chipin-site') &&
            done.length > 0
        ) {
            const answer = await deps.prompt(
                `Roll back ${done.join(', ')} too (the release changed what app and site share)? [y/N] `,
            );
            if (answer.trim().toLowerCase() === 'y') {
                for (const worker of [...done].reverse()) {
                    // A failed rollback never replaces the original error, nor stops the other rollbacks (review M3).
                    try {
                        await ctx.cloudflare.deploy(
                            worker,
                            [[previous[worker], 100]],
                            `release:promote ${args.tag} rollback`,
                        );
                        deps.log(`${worker}: rolled back to ${previous[worker]}`);
                    } catch (rollbackError) {
                        rollbackFailures.push(
                            `${worker}: the rollback to ${previous[worker]} FAILED (${errorText(rollbackError)}): ${entry.record.workers[worker]}@100 LIVE, not rolled back. Roll it back by hand: ${manualDeploy(worker, previous[worker])}`,
                        );
                    }
                }
            } else {
                deps.log(`Not rolled back: ${done.join(', ')} stay(s) on ${args.tag}`);
            }
        }
        throw new Stop(
            [errorText(error), ...rollbackFailures, nextStep(args, pre.state)].join('\n'),
        );
    }
    if (args.mode === 'rehearsal') {
        const baseline = {};
        for (const worker of PRODUCTION_WORKERS) {
            const status = await ctx.cloudflare.status(worker);
            const versionId = singleVersion(status);
            // parseBaseline refuses a null version id, so a split is never printed as a baseline (review L7).
            if (versionId === null)
                throw new Stop(
                    `${worker} is not at a single version at 100%; no baseline printed, fix it first`,
                );
            baseline[worker] = { version_id: versionId, deployment_id: status.id };
        }
        deps.log(`New WORKERS_DRIFT_BASELINE (the owner sets it):\n${JSON.stringify(baseline)}`);
        return { mode: 'rehearsal', baseline };
    }
    if (args.mode === 'cutover') {
        deps.log(
            'Cut-over promote done; no records until --verify --records (section 9.2 step 4b)',
        );
        return { mode: 'cutover' };
    }
    await dispatchRecords(ctx, {
        tag: args.tag,
        runId: entry.run.id,
        targets: args.targetsInput,
        kind,
    });
    return { mode: 'promote', kind };
};

// --- real side effects ---

const REPO_ROOT = resolve(import.meta.dirname, '../..');
const TOOL_DIR = import.meta.dirname;

/** The only API wrangler may call with the owner's token, set explicitly in its environment (review M2). */
export const CLOUDFLARE_API_BASE_URL = 'https://api.cloudflare.com/client/v4';

const withoutPrefixes = (env, prefixes) =>
    Object.fromEntries(
        Object.entries(env).filter(([key]) => !prefixes.some(prefix => key.startsWith(prefix))),
    );

/** `env` without any Cloudflare value (`CLOUDFLARE_*` and the deprecated `CF_*`): git and gh never see the token. */
export const cleanEnv = env => withoutPrefixes(env, ['CLOUDFLARE_', 'CF_']);

/**
 * The environment of a `wrangler` child, the only one that holds the token: the shell's Cloudflare and Wrangler
 * values are dropped, the API base URL is pinned, and the cache lives in the run's temp dir (review M2).
 */
export const wranglerEnv = (env, { token, accountId, cacheDir }) => {
    if (!token || !accountId) throw new Error('wrangler needs the token and the account id');
    return {
        ...withoutPrefixes(env, ['CLOUDFLARE_', 'CF_', 'WRANGLER_']),
        CLOUDFLARE_API_TOKEN: token,
        CLOUDFLARE_ACCOUNT_ID: accountId,
        CLOUDFLARE_API_BASE_URL,
        WRANGLER_CACHE_DIR: cacheDir,
        WRANGLER_SEND_METRICS: 'false',
    };
};

/**
 * The argv of a `wrangler` child, which runs with its cwd in the run's temp dir: the `--config` path made absolute,
 * and an empty `--env-file` last, so wrangler loads no `.env*` file (it would otherwise read `.env`, `.env.local`,
 * `.env.production`, `.env.production.local` from its cwd; gitignored, so the clean-checkout check misses them).
 */
export const wranglerArgv = (args, { repoRoot, envFile }) => {
    const index = args.indexOf('--config');
    if (index < 0 || index + 1 >= args.length) throw new Error('A wrangler call without --config');
    const argv = [...args];
    argv[index + 1] = resolve(repoRoot, args[index + 1]);
    return [...argv, '--env-file', envFile];
};

/**
 * The token and account checks (§6.2 "Token"): an exported token is refused, the pinned wrangler must be installed,
 * the account id comes from the shell or the repository variable, the token from the macOS Keychain or a hidden
 * prompt. `exec` runs git/gh/security with the clean environment. Returns `{ token, accountId }`.
 */
export const createTokenReader =
    ({ env, platform, exec, readFile, prompt: ask, toolDir }) =>
    async () => {
        for (const name of ['CLOUDFLARE_API_TOKEN', 'CF_API_TOKEN']) {
            if (env[name]) {
                throw new Stop(
                    `${name} is set in the shell; unset it, the tool reads the token itself (keychain or prompt)`,
                );
            }
        }
        const pinned = JSON.parse(readFile(join(toolDir, 'package.json'), 'utf8')).dependencies
            .wrangler;
        let installed = null;
        try {
            installed = JSON.parse(
                readFile(join(toolDir, 'node_modules/wrangler/package.json'), 'utf8'),
            ).version;
        } catch {
            installed = null;
        }
        if (installed !== pinned)
            throw new Stop(
                `wrangler ${pinned} is not installed${installed ? ` (found ${installed})` : ''}; run: (cd tools/release-promote && npm ci --ignore-scripts)`,
            );
        const accountId =
            env.CLOUDFLARE_ACCOUNT_ID ??
            (await exec('gh', ['variable', 'get', 'CLOUDFLARE_ACCOUNT_ID'])).trim();
        if (!/^[0-9a-f]{32}$/u.test(accountId))
            throw new Stop('CLOUDFLARE_ACCOUNT_ID is not an account id');
        let token = null;
        if (platform === 'darwin') {
            token = await exec('security', ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-w'])
                .then(text => text.trim())
                .catch(() => null);
        }
        token ??= (
            await ask('Cloudflare token (chipin-workers-owner-promote): ', { hidden: true })
        ).trim();
        if (!/^[A-Za-z0-9_-]{20,}$/u.test(token))
            throw new Stop('That is not a Cloudflare API token');
        return { token, accountId };
    };

const prompt = (question, { hidden = false } = {}) =>
    new Promise(resolvePromise => {
        const rl = createInterface({
            input: process.stdin,
            output: process.stdout,
            terminal: true,
        });
        if (hidden) rl._writeToOutput = () => {};
        process.stdout.write(question);
        rl.question('', answer => {
            rl.close();
            if (hidden) process.stdout.write('\n');
            resolvePromise(answer);
        });
    });

/** The real side effects; every input is injectable so the token path is tested (review M4). */
export const realDeps = ({
    env = process.env,
    platform = process.platform,
    execFileImpl = execFile,
    readFile = readFileSync,
    ask = prompt,
    repoRoot = REPO_ROOT,
    toolDir = TOOL_DIR,
} = {}) => {
    const exec = (file, args, options = {}) =>
        new Promise((resolvePromise, reject) => {
            execFileImpl(
                file,
                args,
                { cwd: repoRoot, maxBuffer: 256 * 1024 * 1024, env: cleanEnv(env), ...options },
                (error, stdout, stderr) => {
                    if (error)
                        reject(
                            new Error(
                                `${file} ${args.slice(0, 3).join(' ')} failed: ${String(stderr).trim() || error.message}`,
                            ),
                        );
                    else resolvePromise(stdout);
                },
            );
        });
    const tmpRoot = mkdtempSync(join(tmpdir(), 'chipin-release-promote-'));
    // wrangler's cwd and cache: a per-run temp dir, never the repository (review M2).
    const wranglerDir = join(tmpRoot, 'wrangler');
    mkdirSync(wranglerDir);
    const envFile = join(wranglerDir, 'empty.env');
    writeFileSync(envFile, '');
    const readCredentials = createTokenReader({
        env,
        platform,
        exec,
        readFile,
        prompt: ask,
        toolDir,
    });
    let credentials = null;
    return {
        tmpRoot,
        git: args => exec('git', args),
        gh: args => exec('gh', args),
        fetch: (url, init) => fetch(url, init),
        now: () => Date.now(),
        sleep: ms => new Promise(resolvePromise => setTimeout(resolvePromise, ms)),
        log: line => process.stdout.write(`${line}\n`),
        prompt: question => ask(question),
        readToken: async () => {
            credentials = await readCredentials();
        },
        wrangler: async (worker, args) => {
            if (credentials === null) throw new Error('wrangler called before the token was read');
            return exec(
                join(toolDir, 'node_modules/.bin/wrangler'),
                wranglerArgv(args, { repoRoot, envFile }),
                {
                    cwd: wranglerDir,
                    env: wranglerEnv(env, { ...credentials, cacheDir: join(wranglerDir, 'cache') }),
                },
            );
        },
    };
};

export const main = async (argv = process.argv.slice(2)) => {
    const deps = realDeps();
    try {
        await run(argv, deps);
    } catch (error) {
        process.stderr.write(
            `release:promote: ${error instanceof Error ? error.message : String(error)}\n`,
        );
        process.exitCode = 1;
    } finally {
        rmSync(deps.tmpRoot, { recursive: true, force: true });
    }
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    await main();
}
