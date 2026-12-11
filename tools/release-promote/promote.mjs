// The owner's promote tool (chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2, D7):
//   npm run release:promote -- <tag> [--run <id>] [--targets app|site]
//       [--rehearsal | --cutover | --verify | --reanchor app|site|www] [--records]
//       [--kind release|rollback] [--accept-drift]
// It always runs from the `master` tip (never from the tag's code), with Node built-ins and the pinned `wrangler` of
// tools/release-promote/package-lock.json (`npm ci --ignore-scripts` in this folder only). The owner's Cloudflare
// token is read at start and passed only into the environment of the `wrangler` child processes.
// Rollback is the same command with an older tag.

import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
    FOLLOWUP_WORKFLOW,
    HOSTS,
    KEYCHAIN_SERVICE,
    PRODUCTION_WORKERS,
    Q14,
    REANCHOR_VARIABLE,
    RECEIPT_WORKFLOW,
    RELEASE_OWNER,
    TAG_PATTERN,
} from './config.mjs';
import { parseReanchor, preflight } from './drift.mjs';
import { createGitHub, onMaster, qualifyingRuns, readRunRecord, tagCommit } from './github.mjs';
import { smokeWorker, smokeWorkersDev } from './smoke.mjs';

const SMOKE_ATTEMPTS = 3;
const SMOKE_RETRY_MS = 10_000;
const RECEIPT_POLL_MS = 15_000;
const RECEIPT_POLLS = 120;

class Stop extends Error {}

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
                assetlinks: worker === 'chipin-www' ? null : ctx.deps.assetlinks(worker),
            })),
            ...(await smokeWorkersDev(ctx.deps.fetch, [worker])),
        ];
        if (failures.length === 0) return [];
        if (attempt < SMOKE_ATTEMPTS) await ctx.deps.sleep(SMOKE_RETRY_MS);
    }
    return failures;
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
    if (single === newId) {
        if (!needsOwnerRedeploy(status, ctx.q14)) {
            log(`${worker}: already at 100% on ${newId}; steps 3-6 skipped`);
            progress[worker] = 'already active';
            return null;
        }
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
        const failures = await smoke(ctx, { worker, host, override: null, manifest });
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
    const before = await smoke(ctx, { worker, host, override: newId, manifest });
    if (before.length > 0) {
        await ctx.cloudflare.deploy(worker, [[current, 100]], message);
        progress[worker] = `smoke failed, back on ${current}`;
        throw new Stop(
            `${worker}: override smoke failed; the version is back to 0%:\n  ${before.join('\n  ')}`,
        );
    }
    await ctx.cloudflare.deploy(worker, [[newId, 100]], message);
    progress[worker] = `promoted (previous ${current})`;
    const after = await smoke(ctx, { worker, host, override: null, manifest });
    if (after.length > 0) {
        await ctx.cloudflare.deploy(worker, [[current, 100]], message);
        progress[worker] = `post-promote smoke failed, reverted to ${current}`;
        throw new Stop(
            `${worker}: post-promote smoke failed; reverted to ${current}:\n  ${after.join('\n  ')}`,
        );
    }
    log(`${worker}: ${newId} at 100%, smokes passed`);
    return current;
};

// --- records (promote step 7, --verify --records) ---

const dispatchRecords = async (ctx, { tag, runId, targets, kind }) => {
    const repo = ctx.github.repository;
    const started = ctx.deps.now();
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
        const data = await ctx.github.api(
            `/repos/${repo}/actions/workflows/${RECEIPT_WORKFLOW}/runs?event=workflow_dispatch&branch=master&per_page=20`,
        );
        const runs = (Array.isArray(data?.workflow_runs) ? data.workflow_runs : [])
            .filter(
                candidate =>
                    Date.parse(candidate.created_at) >= started - 60_000 &&
                    candidate.actor?.login === ctx.owner,
            )
            .sort((a, b) => b.id - a.id);
        run = runs[0] ?? null;
        if (run?.status === 'completed') break;
    }
    if (run?.status !== 'completed')
        throw new Stop(
            `${RECEIPT_WORKFLOW} did not complete in time; check it, then run this command again`,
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
    const { anchor, history } = pre.histories[worker];
    const incomplete = anchor === null;
    const listing = incomplete
        ? pre.deployments[worker]
        : history.filter(deployment => deployment.id !== anchor.id);
    const skipped = listing
        .filter(deployment => deployment.id !== status.id)
        .flatMap(deployment =>
            deployment.versions.map(version => ({
                deployment_id: deployment.id,
                version_id: version.id,
                author: deployment.author,
                created_on: new Date(deployment.createdOn).toISOString(),
            })),
        );
    const log = ctx.deps.log;
    log(
        incomplete
            ? `${worker}: the listing does not reach the anchor; it shows:`
            : `${worker}: deployments since the anchor ${anchor.id} that will be skipped:`,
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
                    await ctx.cloudflare.deploy(
                        worker,
                        [[previous[worker], 100]],
                        `release:promote ${args.tag} rollback`,
                    );
                    deps.log(`${worker}: rolled back to ${previous[worker]}`);
                }
            }
        }
        throw error;
    }
    if (args.mode === 'rehearsal') {
        const baseline = {};
        for (const worker of PRODUCTION_WORKERS) {
            const status = await ctx.cloudflare.status(worker);
            baseline[worker] = { version_id: singleVersion(status), deployment_id: status.id };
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

/** process.env without any Cloudflare value: git and gh never see the token. */
const cleanEnv = () =>
    Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith('CLOUDFLARE_')),
    );

const exec = (file, args, options = {}) =>
    new Promise((resolvePromise, reject) => {
        execFile(
            file,
            args,
            { cwd: REPO_ROOT, maxBuffer: 256 * 1024 * 1024, env: cleanEnv(), ...options },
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

const realDeps = () => {
    let token = null;
    let accountId = null;
    const tmpRoot = mkdtempSync(join(tmpdir(), 'chipin-release-promote-'));
    const deps = {
        tmpRoot,
        git: args => exec('git', args),
        gh: args => exec('gh', args),
        fetch: (url, init) => fetch(url, init),
        now: () => Date.now(),
        sleep: ms => new Promise(resolvePromise => setTimeout(resolvePromise, ms)),
        log: line => process.stdout.write(`${line}\n`),
        prompt: question => prompt(question),
        assetlinks: worker =>
            readFileSync(
                join(
                    REPO_ROOT,
                    worker === 'chipin-app' ? 'apps/app' : 'apps/site',
                    'public/.well-known/assetlinks.json',
                ),
            ),
        readToken: async () => {
            if (process.env.CLOUDFLARE_API_TOKEN) {
                throw new Stop(
                    'CLOUDFLARE_API_TOKEN is set in the shell; unset it, the tool reads the token itself (keychain or prompt)',
                );
            }
            const pinned = JSON.parse(readFileSync(join(TOOL_DIR, 'package.json'), 'utf8'))
                .dependencies.wrangler;
            let installed = null;
            try {
                installed = JSON.parse(
                    readFileSync(join(TOOL_DIR, 'node_modules/wrangler/package.json'), 'utf8'),
                ).version;
            } catch {
                installed = null;
            }
            if (installed !== pinned)
                throw new Stop(
                    `wrangler ${pinned} is not installed; run: (cd tools/release-promote && npm ci --ignore-scripts)`,
                );
            accountId =
                process.env.CLOUDFLARE_ACCOUNT_ID ??
                (await exec('gh', ['variable', 'get', 'CLOUDFLARE_ACCOUNT_ID'])).trim();
            if (!/^[0-9a-f]{32}$/u.test(accountId))
                throw new Stop('CLOUDFLARE_ACCOUNT_ID is not an account id');
            if (process.platform === 'darwin') {
                token = await exec('security', [
                    'find-generic-password',
                    '-s',
                    KEYCHAIN_SERVICE,
                    '-w',
                ])
                    .then(text => text.trim())
                    .catch(() => null);
            }
            token ??= (
                await prompt('Cloudflare token (chipin-workers-owner-promote): ', { hidden: true })
            ).trim();
            if (!/^[A-Za-z0-9_-]{20,}$/u.test(token))
                throw new Stop('That is not a Cloudflare API token');
        },
        wrangler: (worker, args) =>
            exec(join(TOOL_DIR, 'node_modules/.bin/wrangler'), args, {
                env: {
                    ...cleanEnv(),
                    CLOUDFLARE_API_TOKEN: token,
                    CLOUDFLARE_ACCOUNT_ID: accountId,
                    WRANGLER_SEND_METRICS: 'false',
                },
            }),
    };
    return deps;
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
