// GitHub reads, the one variable write of `--reanchor` and the two dispatches of the promote tool, all through the
// owner's `gh` (§6.2 "Token": `gh` only reads runs, artifacts and Deployments, dispatches release-after-promote.yml
// and release-followup.yml, and in `--reanchor` only writes WORKERS_DRIFT_REANCHOR). `deps.gh(args)` returns stdout
// and rejects with the stderr text on a non-zero exit; it never sees the Cloudflare token.

import { lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
    manifestFile,
    parseAssetManifest,
    parseRecord,
    pickRunRecord,
    qualifiesRun,
    RECORD_ARTIFACT,
    RECORD_FILE,
} from '../../scripts/workers-release.mjs';
import {
    RELEASE_OWNER,
    RELEASE_WORKFLOW,
    REPOSITORY,
    SHA_PATTERN,
    TAG_PATTERN,
} from './config.mjs';

const MAX_FILE_BYTES = 8 * 1024 * 1024;

const isNotFound = error => /\bHTTP 404\b|Not Found/u.test(String(error?.message ?? error));

export const createGitHub = (deps, repository = REPOSITORY) => {
    const api = async path => {
        const text = await deps.gh(['api', '-H', 'Accept: application/vnd.github+json', path]);
        try {
            return JSON.parse(text);
        } catch {
            throw new Error(`GitHub ${path} did not return JSON`);
        }
    };
    const page = (path, number) =>
        `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${number}`;
    return {
        repository,
        api,
        apiOrNull: async path => {
            try {
                return await api(path);
            } catch (error) {
                if (isNotFound(error)) return null;
                throw error;
            }
        },
        text: path => deps.gh(['api', path]),
        /** Every item of a list endpoint (a bare array, or the array under `key`). */
        list: async (path, key = null) => {
            const items = [];
            for (let number = 1; number <= 50; number += 1) {
                const data = await api(page(path, number));
                const batch = key === null ? data : data?.[key];
                if (!Array.isArray(batch)) throw new Error(`GitHub ${path} did not return a list`);
                items.push(...batch);
                if (batch.length < 100) return items;
            }
            throw new Error(`GitHub ${path} has more than 50 pages`);
        },
        variable: async name => {
            try {
                const data = await api(`/repos/${repository}/actions/variables/${name}`);
                if (typeof data?.value !== 'string')
                    throw new Error(`The variable ${name} has no value`);
                return data.value;
            } catch (error) {
                if (isNotFound(error)) return null;
                throw error;
            }
        },
        setVariable: (name, value) =>
            deps.gh(['variable', 'set', name, '--repo', repository, '--body', value]),
        download: (runId, name, dir) =>
            deps.gh([
                'run',
                'download',
                String(runId),
                '--repo',
                repository,
                '--name',
                name,
                '--dir',
                dir,
            ]),
        dispatch: (workflow, inputs) =>
            deps.gh([
                'workflow',
                'run',
                workflow,
                '--repo',
                repository,
                '--ref',
                'master',
                ...Object.entries(inputs).flatMap(([key, value]) => ['-f', `${key}=${value}`]),
            ]),
    };
};

// --- run records (§6.2 "Untrusted inputs", review r3 N9) ---

/**
 * Reads one downloaded record artifact strictly: only regular files, only `release-versions.json` and the asset
 * manifest of each recorded Worker with assets, each manifest matching its recorded digest. Returns
 * `{ record, manifests: {<worker>: {<path>: sha256}} }`.
 */
export const readRecordDir = dir => {
    const entries = readdirSync(dir, { withFileTypes: true });
    const files = new Map();
    for (const entry of entries) {
        const path = join(dir, entry.name);
        const stat = lstatSync(path);
        if (!stat.isFile())
            throw new Error(`The record artifact holds ${entry.name}, not a regular file`);
        if (stat.size > MAX_FILE_BYTES)
            throw new Error(`The record artifact file ${entry.name} is too large`);
        files.set(entry.name, readFileSync(path, 'utf8'));
    }
    if (!files.has(RECORD_FILE)) throw new Error(`The record artifact has no ${RECORD_FILE}`);
    const record = parseRecord(files.get(RECORD_FILE));
    const expected = new Set([RECORD_FILE, ...Object.keys(record.assets_sha256).map(manifestFile)]);
    for (const name of files.keys()) {
        if (!expected.has(name))
            throw new Error(`The record artifact holds an unexpected file ${name}`);
    }
    const manifests = {};
    for (const [worker, digest] of Object.entries(record.assets_sha256)) {
        const text = files.get(manifestFile(worker));
        if (text === undefined) throw new Error(`The record artifact has no manifest of ${worker}`);
        manifests[worker] = parseAssetManifest(text, digest);
    }
    return { record, manifests };
};

/**
 * The record of a run's latest successful attempt (review r3 N1), with its manifests, or null. Downloads every
 * unexpired `release-versions-<attempt>` artifact into a fresh directory under `tmpRoot`.
 */
export const readRunRecord = async (github, run, tmpRoot) => {
    const artifacts = await github.list(
        `/repos/${github.repository}/actions/runs/${run.id}/artifacts`,
        'artifacts',
    );
    const entries = [];
    for (const artifact of artifacts) {
        const match = RECORD_ARTIFACT.exec(String(artifact?.name ?? ''));
        if (!match || artifact.expired === true) continue;
        const dir = join(tmpRoot, `run-${run.id}-${match[1]}`);
        mkdirSync(dir, { recursive: false });
        await github.download(run.id, artifact.name, dir);
        entries.push({ attempt: Number(match[1]), ...readRecordDir(dir) });
    }
    const record = pickRunRecord(run, entries);
    return record === null ? null : entries.find(entry => entry.record === record);
};

/** Every qualifying release.yml run (run rules of promote step 2), newest first. */
export const qualifyingRuns = async (github, owner = RELEASE_OWNER) => {
    const runs = await github.list(
        `/repos/${github.repository}/actions/workflows/${RELEASE_WORKFLOW}/runs?branch=master&event=workflow_dispatch&status=success`,
        'workflow_runs',
    );
    return runs
        .filter(run => qualifiesRun(run, { owner, repository: github.repository }))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id);
};

// --- code rules (review r3 B1) ---

/**
 * The commit of a tag after `git fetch --tags --force` (done once at start), or null. `deps.git(args)` returns
 * stdout and rejects on a non-zero exit.
 */
export const tagCommit = async (deps, tag) => {
    if (!TAG_PATTERN.test(tag)) return null;
    try {
        const sha = (
            await deps.git(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`])
        ).trim();
        return SHA_PATTERN.test(sha) ? sha : null;
    } catch {
        return null;
    }
};

export const onMaster = async (deps, sha) => {
    if (!SHA_PATTERN.test(sha)) return false;
    try {
        await deps.git(['merge-base', '--is-ancestor', sha, 'origin/master']);
        return true;
    } catch {
        return false;
    }
};

/** The code rule: `sha` is the commit of `tag` and an ancestor of (or equal to) origin/master. */
export const codeRuleOk = async (deps, tag, sha) =>
    (await tagCommit(deps, tag)) === sha && (await onMaster(deps, sha));
