import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { APP_RECEIPT_ENVIRONMENT } from '../tools/release-promote/config.mjs';
import { checkAppReceipt } from '../tools/release-promote/receipts.mjs';
import { findOpenQaIssue } from './release-qa/close.mjs';
import { hasGreenFrontendCiRun, parseQaResult } from './release-qa/core.mjs';
import {
    checkExistingTag,
    GitHubRest,
    parseRecord,
    pickRunRecord,
    qualifiesRun,
    RECORD_ARTIFACT,
    RECORD_FILE,
    RELEASE_OWNER,
    remoteTagCommit,
    REPOSITORY,
    SHA_PATTERN,
    TAG_PATTERN,
    TARGET_WORKERS,
    VERCEL_APP_PRODUCTION_ENVIRONMENT,
    WORKERS_PRODUCTION_ENVIRONMENTS,
} from './workers-release.mjs';

// The `guard` job of .github/workflows/release.yml (chipin-frontend#1215, docs/architecture/workers-release-flow.md
// §6.2 job 1). Read-only (GITHUB_TOKEN with contents, actions, issues and deployments read), run from the workflow's
// own master checkout with full history and tags. It outputs `verified_sha`, the one SHA every later job builds and
// records (review r4 B-1), never the tag name again.
//
// mode=release (candidate_sha): the guard of release-on-production.yml unchanged in substance (on master, not older
// than the newest tag, `.github/workflows` equal to the master tip if untagged, #838) plus `frontend-ci` green on the
// SHA and its release QA verdict, unless skip_qa_check (logged in the job summary). Refused while
// release-on-production.yml is enabled (before the cut-over), except a dry run.
// mode=deploy_existing_tag (tag): the B1 tag checks (scripts/workers-release.mjs checkExistingTag) and, of the base
// checks, only master ancestry and `frontend-ci` green on the tag's commit (review r5 N-5).
//
// A refusal fails the job (the owner dispatched it); nothing here writes anything.

const FRONTEND_CI = 'frontend-ci.yml';
const VERCEL_RELEASE_WORKFLOW = 'release-on-production.yml';

/** git in the checkout; returns trimmed stdout, or throws. `allowFail` returns null on a non-zero exit. */
export const makeGit =
    (cwd = process.cwd()) =>
    (args, { allowFail = false } = {}) => {
        try {
            return execFileSync('git', args, {
                cwd,
                encoding: 'utf8',
                stdio: ['ignore', 'pipe', 'pipe'],
            }).trim();
        } catch (error) {
            if (allowFail) return null;
            throw error;
        }
    };

const isAncestor = (git, ancestor, descendant) =>
    git(['merge-base', '--is-ancestor', ancestor, descendant], { allowFail: true }) !== null;

const releaseTags = text =>
    (text ?? '')
        .split('\n')
        .map(line => line.trim())
        .filter(tag => TAG_PATTERN.test(tag));

const compareTags = (a, b) => {
    const pa = TAG_PATTERN.exec(a).slice(1).map(Number);
    const pb = TAG_PATTERN.exec(b).slice(1).map(Number);
    for (let index = 0; index < 3; index += 1)
        if (pa[index] !== pb[index]) return pa[index] - pb[index];
    return 0;
};

/** `frontend-ci` green on `sha`: the newest master push run of frontend-ci.yml on it concluded success. */
export const requireGreenCi = async (api, sha) => {
    const runs = await api.listObject(
        `/repos/${REPOSITORY}/actions/workflows/${FRONTEND_CI}/runs?head_sha=${sha}`,
        'workflow_runs',
    );
    if (!hasGreenFrontendCiRun(runs, sha)) {
        throw new Error(`frontend-ci is not green on ${sha} (newest master push run)`);
    }
};

/**
 * The release QA verdict of `sha` (§6.2 job 1): the open `Release QA <sha>` Issue (owner assigned, one marker) whose
 * newest valid result comment of the sole assigned QA is `QA PASS`. A NO_MANUAL_QA_REQUIRED round leaves no Issue
 * and no other record the guard can read: it is refused here, and the owner dispatches with skip_qa_check after
 * reading that prepare run (logged).
 */
export const requireQaPass = async (api, sha) => {
    const issue = findOpenQaIssue(await api.list(`/repos/${REPOSITORY}/issues?state=open`), sha);
    if (!issue) {
        throw new Error(
            `No open Release QA Issue for ${sha}. A NO_MANUAL_QA_REQUIRED round leaves no record the guard can read: check that prepare run and dispatch again with skip_qa_check`,
        );
    }
    const comments = await api.list(`/repos/${REPOSITORY}/issues/${issue.number}/comments`);
    let verdict = null;
    for (const comment of comments) {
        let result;
        try {
            result = parseQaResult(comment, issue);
        } catch {
            continue;
        }
        if (result.sha !== sha) continue;
        if (!verdict || Date.parse(comment.created_at) >= Date.parse(verdict.created_at)) {
            verdict = { outcome: result.outcome, created_at: comment.created_at, id: comment.id };
        }
    }
    if (verdict?.outcome !== 'PASS') {
        throw new Error(
            `The release QA verdict of ${sha} in #${issue.number} is ${verdict ? `QA ${verdict.outcome}` : 'missing'}, not QA PASS`,
        );
    }
    return { issue: issue.number, comment: verdict.id };
};

/**
 * mode=release only after the cut-over (§9.1, §9.2 step 0; PR #1322 review): while release-on-production.yml is
 * enabled, Vercel Promote still tags, and a tag cut here first would make that Promote ALREADY_RELEASED (no QA close,
 * no Slack message). A disabled or deleted workflow (404) passes; a dry run passes (it tags and builds nothing).
 */
export const requireVercelReleaseOff = async (api, { dryRun = false, log = () => {} } = {}) => {
    const workflow = await api.request(
        `/repos/${REPOSITORY}/actions/workflows/${VERCEL_RELEASE_WORKFLOW}`,
        { allow404: true },
    );
    if (workflow?.state !== 'active') return;
    if (dryRun) {
        log(
            `::notice::${VERCEL_RELEASE_WORKFLOW} is enabled: only a dry run of mode=release before the cut-over`,
        );
        return;
    }
    throw new Error(
        `${VERCEL_RELEASE_WORKFLOW} is enabled, so Vercel Promote still releases: until the cut-over (spec §9.1/§9.2) use mode=deploy_existing_tag with a tag Vercel released`,
    );
};

/** mode=release: the guard of release-on-production.yml for a candidate SHA. */
export const guardRelease = async ({ git, api, sha, skipQaCheck, dryRun = false, log }) => {
    if (!SHA_PATTERN.test(sha))
        throw new Error('candidate_sha must be a full lowercase commit SHA');
    await requireVercelReleaseOff(api, { dryRun, log });
    if (git(['cat-file', '-e', `${sha}^{commit}`], { allowFail: true }) === null) {
        throw new Error(`${sha} is not in this repository's history`);
    }
    if (!isAncestor(git, sha, 'origin/master')) throw new Error(`${sha} is not on master`);
    const newest =
        releaseTags(git(['tag', '--list', 'v*']))
            .sort(compareTags)
            .at(-1) ?? null;
    const tagged = releaseTags(git(['tag', '--points-at', sha]));
    if (tagged.length === 0) {
        if (newest && !isAncestor(git, newest, sha)) {
            throw new Error(
                `${sha} is behind the newest tag ${newest}: an untagged rollback is never released`,
            );
        }
        // Tree OIDs only. Exit 1 = differs (#838: GITHUB_TOKEN cannot tag such a commit); any other exit is an
        // error, refused the same way.
        const differs = git(
            ['diff-tree', '--quiet', '-r', sha, 'origin/master', '--', '.github/workflows'],
            {
                allowFail: true,
            },
        );
        if (differs === null) {
            throw new Error(
                `${sha}: its .github/workflows differs from the master tip (or cannot be compared), and GITHUB_TOKEN cannot create a tag on such a commit (#838)`,
            );
        }
    }
    await requireGreenCi(api, sha);
    if (skipQaCheck) {
        log(`::warning::skip_qa_check is set: the release QA verdict of ${sha} was not checked`);
    } else {
        await requireQaPass(api, sha);
    }
    return { verifiedSha: sha, tag: '', newestTag: newest ?? '', alreadyTagged: tagged.join(' ') };
};

/** Reads the run records of every release.yml run that still has one (`{run, attempt, record}`). */
export const readRunRecords = async ({ api, unzip, log }) => {
    const runs = await api.listObject(
        `/repos/${REPOSITORY}/actions/workflows/release.yml/runs`,
        'workflow_runs',
    );
    const out = [];
    for (const run of runs) {
        const artifacts = await api.listObject(
            `/repos/${REPOSITORY}/actions/runs/${run.id}/artifacts`,
            'artifacts',
        );
        const records = [];
        for (const artifact of artifacts) {
            const match = RECORD_ARTIFACT.exec(artifact.name ?? '');
            if (!match || artifact.expired) continue;
            const text = unzip(
                await api.bytes(`/repos/${REPOSITORY}/actions/artifacts/${artifact.id}/zip`),
            );
            let record;
            try {
                record = parseRecord(text);
            } catch (error) {
                // A malformed record of a qualifying run is a hard stop; any other run's is only reported.
                if (qualifiesRun(run))
                    throw new Error(`Run ${run.id} ${artifact.name}: ${error.message}`);
                log(`::warning::Ignored ${artifact.name} of run ${run.id}: ${error.message}`);
                continue;
            }
            records.push({ attempt: Number(match[1]), record });
        }
        // Every record counts for the moved-tag rule; only the latest successful attempt for evidence.
        const latest = pickRunRecord(run, records);
        for (const { record } of records) {
            out.push({
                run: record === latest ? run : { ...run, conclusion: 'superseded-attempt' },
                record,
            });
        }
    }
    return out;
};

/**
 * The valid app receipts (§6.2 "Valid and carry-forward app receipts"): every `Workers Production – chipin-app`
 * Deployment that passes tools/release-promote/receipts.mjs checkAppReceipt (the rules of `verifyWorkflowRunReceipt`
 * except "newest run" and "no other run still running", and the code rule for each Worker). Read through the same
 * REST client as the rest of the guard. Returns `[{deployment, payload}]`.
 */
export const readValidAppReceipts = async ({ api, git }) => {
    const github = {
        repository: REPOSITORY,
        api: path => api.request(path),
        apiOrNull: path => api.request(path, { allow404: true }),
        list: (path, key = null) => (key === null ? api.list(path) : api.listObject(path, key)),
        text: async path => (await api.bytes(path)).toString('utf8'),
    };
    const deps = {
        git: async args => {
            const out = git(args, { allowFail: true });
            if (out === null) throw new Error(`git ${args[0]} failed`);
            return out;
        },
    };
    const deployments = await api.list(
        `/repos/${REPOSITORY}/deployments?environment=${encodeURIComponent(APP_RECEIPT_ENVIRONMENT)}`,
    );
    const cited = new Map();
    for (const deployment of deployments) {
        let runId = null;
        try {
            const payload =
                typeof deployment.payload === 'string'
                    ? JSON.parse(deployment.payload)
                    : deployment.payload;
            runId = /^[1-9][0-9]{0,15}$/u.test(String(payload?.run_id))
                ? String(payload.run_id)
                : null;
        } catch {
            runId = null;
        }
        if (runId) cited.set(runId, (cited.get(runId) ?? 0) + 1);
    }
    const valid = [];
    for (const deployment of deployments) {
        const result = await checkAppReceipt({ github, deps }, deployment, cited);
        if (!result.reason) valid.push({ deployment, payload: result.payload });
    }
    return valid;
};

/** mode=deploy_existing_tag: the B1 checks, then master ancestry and frontend-ci of the tag's commit. */
export const guardExistingTag = async ({ git, api, tag, unzip, log }) => {
    if (!TAG_PATTERN.test(tag))
        throw new Error(`The tag ${JSON.stringify(tag)} does not match ^v\\d+\\.\\d+\\.\\d+$`);
    const local = git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`], {
        allowFail: true,
    });
    const remote = await remoteTagCommit(api, tag);
    if (!local || !remote || local !== remote) {
        throw new Error(
            `${tag} resolves to ${String(local)} locally and ${String(remote)} on GitHub`,
        );
    }
    const tagCommit = remote;
    const onMaster = isAncestor(git, tagCommit, 'origin/master');
    const records = await readRunRecords({ api, unzip, log });
    const receipts = [];
    for (const environment of WORKERS_PRODUCTION_ENVIRONMENTS) {
        receipts.push(
            ...(await api.list(
                `/repos/${REPOSITORY}/deployments?environment=${encodeURIComponent(environment)}`,
            )),
        );
    }
    const release = await api.request(`/repos/${REPOSITORY}/releases/tags/${tag}`, {
        allow404: true,
    });
    const vercelDeployments = await api.list(
        `/repos/${REPOSITORY}/deployments?environment=${encodeURIComponent(VERCEL_APP_PRODUCTION_ENVIRONMENT)}&sha=${tagCommit}`,
    );
    const validReceipts = await readValidAppReceipts({ api, git });
    const { verifiedSha, evidence } = checkExistingTag({
        tag,
        tagCommit,
        onMaster,
        records,
        receipts,
        release,
        vercelDeployments,
        validReceipts,
    });
    await requireGreenCi(api, verifiedSha);
    return { verifiedSha, tag, evidence };
};

/** unzip -p of one file from an artifact zip (the runner's unzip; the zip never touches the checkout). */
export const unzipRecord = bytes => {
    const dir = mkdtempSync(join(tmpdir(), 'release-record-'));
    try {
        const zip = join(dir, 'artifact.zip');
        writeFileSync(zip, bytes);
        return execFileSync('unzip', ['-p', zip, RECORD_FILE], {
            encoding: 'utf8',
            maxBuffer: 1 << 20,
        });
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
};

export const main = async ({
    env = process.env,
    git = makeGit(),
    api = new GitHubRest(env.GITHUB_TOKEN),
    unzip = unzipRecord,
    log = message => process.stdout.write(`${message}\n`),
} = {}) => {
    if (env.REPOSITORY !== REPOSITORY) throw new Error(`REPOSITORY must be ${REPOSITORY}`);
    if (env.REF !== 'refs/heads/master') throw new Error('Dispatch release.yml on master');
    for (const actor of [env.ACTOR, env.TRIGGERING_ACTOR]) {
        if (actor !== RELEASE_OWNER)
            throw new Error(`Only ${RELEASE_OWNER} dispatches release.yml (D7)`);
    }
    if (!TARGET_WORKERS[env.TARGETS]) throw new Error(`targets must be app+site, app or site`);
    const skipQaCheck = env.SKIP_QA_CHECK === 'true';
    const dryRun = env.DRY_RUN === 'true';
    let result;
    if (env.MODE === 'release') {
        result = await guardRelease({
            git,
            api,
            sha: env.CANDIDATE_SHA ?? '',
            skipQaCheck,
            dryRun,
            log,
        });
    } else if (env.MODE === 'deploy_existing_tag') {
        result = await guardExistingTag({ git, api, tag: env.INPUT_TAG ?? '', unzip, log });
    } else {
        throw new Error(`mode must be release or deploy_existing_tag`);
    }
    const lines = [
        `## release.yml guard`,
        '',
        `- mode: \`${env.MODE}\`, targets: \`${env.TARGETS}\`, dry_run: \`${dryRun}\``,
        `- verified_sha: \`${result.verifiedSha}\``,
        ...(result.tag ? [`- tag: \`${result.tag}\``] : []),
        ...(result.evidence ? [`- released: ${result.evidence.join('; ')}`] : []),
        ...(env.MODE === 'release' ? [`- skip_qa_check: \`${skipQaCheck}\``] : []),
    ];
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
    const outputs = `verified_sha=${result.verifiedSha}\ntag=${result.tag}\n`;
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, outputs);
    log(outputs.trim());
    return result;
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main().catch(error => {
        process.stderr.write(
            `::error::${error instanceof Error ? error.message : String(error)}\n`,
        );
        process.exitCode = 1;
    });
}
