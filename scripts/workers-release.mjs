import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';

// The production release on Cloudflare Workers, CI half (chipin-frontend#1215, docs/architecture/workers-release-flow.md
// §6.2, D7): the run record `release-versions.json` of .github/workflows/release.yml, its strict parser, the asset
// manifests, the run rules of a qualifying release.yml run, the tag → commit lookup and the B1 checks of
// `mode=deploy_existing_tag`. Node built-ins only and no import outside this file: the upload job (it holds
// CLOUDFLARE_API_TOKEN_RELEASE) runs it without `npm ci`, and the owner's promote tool (tools/release-promote, PR 4b)
// reads the same record with it. Every value from a record or manifest is untrusted (it comes from a build that ran
// `npm ci` of the tag, review r3 N9): fixed schema, no extra keys, a pattern for every value.

export const REPOSITORY = 'ChipIn-one/chipin-frontend';
/** The owner: the only actor of a qualifying release.yml run (D7, promote step 2 run rules). */
export const RELEASE_OWNER = 'syllik';
export const RELEASE_WORKFLOW_PATH = '.github/workflows/release.yml';
export const RECORD_FILE = 'release-versions.json';
/** One record artifact per attempt (review r3 N1): `release-versions-<run_attempt>`. */
export const RECORD_ARTIFACT = /^release-versions-([1-9][0-9]{0,3})$/u;

export const TAG_PATTERN = /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/u;
export const SHA_PATTERN = /^[0-9a-f]{40}$/u;
const RUN_ID_PATTERN = /^[1-9][0-9]{0,15}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const HEX64 = /^[0-9a-f]{64}$/u;

/** The prod Workers in the promote order (§6.2), and the ones with static assets (an asset manifest). */
export const PRODUCTION_WORKERS = Object.freeze(['chipin-app', 'chipin-site', 'chipin-www']);
export const ASSET_WORKERS = Object.freeze(['chipin-app', 'chipin-site']);
/** The Workers of a `targets` input: `site` always includes `chipin-www`. */
export const TARGET_WORKERS = Object.freeze({
    app: Object.freeze(['chipin-app']),
    site: Object.freeze(['chipin-site', 'chipin-www']),
    'app+site': Object.freeze(['chipin-app', 'chipin-site', 'chipin-www']),
});

/** The production receipt environments of release-after-promote.yml (§5.2, §6.2). */
export const WORKERS_PRODUCTION_ENVIRONMENTS = Object.freeze(
    PRODUCTION_WORKERS.map(worker => `Workers Production – ${worker}`),
);
/** The Vercel app Production environment whose `vercel[bot]` Deployments prove a release before the cut-over. */
export const VERCEL_APP_PRODUCTION_ENVIRONMENT = 'Production – chipin-frontend';
export const VERCEL_BOT = 'vercel[bot]';

/** The asset manifest file of a Worker inside the record artifact. */
export const manifestFile = worker => `${worker}.asset-manifest.json`;

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const exactKeys = (value, keys, label) => {
    if (!isPlainObject(value)) throw new Error(`${label} is not an object`);
    const actual = Object.keys(value).sort();
    const expected = [...keys].sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`${label} has keys ${actual.join(', ')}; expected ${expected.join(', ')}`);
    }
};

const parseJson = (text, label) => {
    if (typeof text !== 'string') throw new Error(`${label} is not text`);
    try {
        return JSON.parse(text);
    } catch {
        throw new Error(`${label} is not JSON`);
    }
};

// --- the run record ---

/**
 * Validates a run record object (§6.2): `{tag, sha, run_id, run_attempt, workers: {<worker>: version_id},
 * assets_sha256: {<worker>: digest}}`. `workers` names one or more prod Workers; `assets_sha256` names exactly the
 * recorded Workers that have assets (`chipin-www` has none). `run_id` is a decimal string, `run_attempt` a positive
 * integer.
 */
export const validateRecord = record => {
    exactKeys(
        record,
        ['tag', 'sha', 'run_id', 'run_attempt', 'workers', 'assets_sha256'],
        'The run record',
    );
    if (typeof record.tag !== 'string' || !TAG_PATTERN.test(record.tag)) {
        throw new Error('The run record tag is not vX.Y.Z');
    }
    if (typeof record.sha !== 'string' || !SHA_PATTERN.test(record.sha)) {
        throw new Error('The run record sha is not a full SHA');
    }
    if (typeof record.run_id !== 'string' || !RUN_ID_PATTERN.test(record.run_id)) {
        throw new Error('The run record run_id is not a run id');
    }
    if (
        !Number.isInteger(record.run_attempt) ||
        record.run_attempt < 1 ||
        record.run_attempt > 9999
    ) {
        throw new Error('The run record run_attempt is not a positive integer');
    }
    if (!isPlainObject(record.workers)) throw new Error('The run record workers is not an object');
    const workers = Object.keys(record.workers);
    if (workers.length === 0) throw new Error('The run record names no Worker');
    for (const worker of workers) {
        if (!PRODUCTION_WORKERS.includes(worker)) {
            throw new Error(`The run record names ${JSON.stringify(worker)}, not a prod Worker`);
        }
        const versionId = record.workers[worker];
        if (typeof versionId !== 'string' || !UUID_PATTERN.test(versionId)) {
            throw new Error(`The run record version of ${worker} is not a UUID`);
        }
    }
    const withAssets = workers.filter(worker => ASSET_WORKERS.includes(worker));
    exactKeys(record.assets_sha256, withAssets, 'The run record assets_sha256');
    for (const worker of withAssets) {
        if (
            typeof record.assets_sha256[worker] !== 'string' ||
            !HEX64.test(record.assets_sha256[worker])
        ) {
            throw new Error(`The run record digest of ${worker} is not a SHA-256`);
        }
    }
    // A recorded Worker set is always one `targets` value (site and www travel together).
    const set = JSON.stringify([...workers].sort());
    if (!Object.values(TARGET_WORKERS).some(list => JSON.stringify([...list].sort()) === set)) {
        throw new Error(`The run record names ${workers.join(', ')}, which is no targets value`);
    }
    return record;
};

/** Parses `release-versions.json` strictly (§6.2, review r3 N9). */
export const parseRecord = text => validateRecord(parseJson(text, RECORD_FILE));

/** The canonical bytes of a run record, keys in the order of §6.2 and Workers in the promote order. */
export const serializeRecord = record => {
    validateRecord(record);
    const workers = PRODUCTION_WORKERS.filter(worker => Object.hasOwn(record.workers, worker));
    return `${JSON.stringify(
        {
            tag: record.tag,
            sha: record.sha,
            run_id: record.run_id,
            run_attempt: record.run_attempt,
            workers: Object.fromEntries(workers.map(worker => [worker, record.workers[worker]])),
            assets_sha256: Object.fromEntries(
                workers
                    .filter(worker => ASSET_WORKERS.includes(worker))
                    .map(worker => [worker, record.assets_sha256[worker]]),
            ),
        },
        null,
        2,
    )}\n`;
};

// --- the asset manifests ---

const PRINTABLE = /^[\x20-\x7e]+$/u;

/** A manifest key: a relative POSIX path, printable ASCII, no `..` or `.` segment, no leading `/`, no backslash. */
const isAssetPath = path =>
    typeof path === 'string' &&
    PRINTABLE.test(path) &&
    !path.startsWith('/') &&
    !path.includes('\\') &&
    path.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..') &&
    posix.normalize(path) === path;

/**
 * Parses an asset manifest (asset path → SHA-256, written by scripts/workers-artifact.mjs) strictly and checks it
 * against the recorded digest: the digest is the SHA-256 of the manifest bytes, so the bytes are compared, not a
 * re-serialization.
 */
export const parseAssetManifest = (text, expectedDigest) => {
    if (typeof expectedDigest !== 'string' || !HEX64.test(expectedDigest)) {
        throw new Error('The expected manifest digest is not a SHA-256');
    }
    if (sha256(text) !== expectedDigest) {
        throw new Error('The asset manifest does not match its recorded digest');
    }
    const manifest = parseJson(text, 'The asset manifest');
    if (!isPlainObject(manifest)) throw new Error('The asset manifest is not an object');
    for (const [path, digest] of Object.entries(manifest)) {
        if (!isAssetPath(path))
            throw new Error(`The asset manifest has the path ${JSON.stringify(path)}`);
        if (typeof digest !== 'string' || !HEX64.test(digest)) {
            throw new Error(`The asset manifest digest of ${path} is not a SHA-256`);
        }
    }
    if (!Object.hasOwn(manifest, 'index.html'))
        throw new Error('The asset manifest has no index.html');
    return manifest;
};

// --- qualifying release.yml runs (promote step 2 run rules) ---

/**
 * The run rules (§6.2 promote step 2): path .github/workflows/release.yml, event workflow_dispatch, head branch
 * master, completed with conclusion success, started and last re-run by the owner, in this repository.
 */
export const qualifiesRun = (run, { owner = RELEASE_OWNER, repository = REPOSITORY } = {}) =>
    isPlainObject(run) &&
    Number.isInteger(run.id) &&
    run.path === RELEASE_WORKFLOW_PATH &&
    run.event === 'workflow_dispatch' &&
    run.head_branch === 'master' &&
    run.status === 'completed' &&
    run.conclusion === 'success' &&
    run.head_repository?.full_name === repository &&
    run.actor?.login === owner &&
    (run.triggering_actor?.login ?? run.actor?.login) === owner;

/**
 * The record of a run's latest successful attempt (review r3 N1): among `[{attempt, record}]` read from the run's
 * `release-versions-<attempt>` artifacts, the highest attempt not newer than the run's own `run_attempt`, whose
 * record cites this run and this attempt. Null when there is none.
 */
export const pickRunRecord = (run, records) => {
    const candidates = records
        .filter(
            ({ attempt, record }) =>
                Number.isInteger(attempt) &&
                attempt <= run.run_attempt &&
                record.run_id === String(run.id) &&
                record.run_attempt === attempt,
        )
        .sort((a, b) => b.attempt - a.attempt);
    return candidates[0]?.record ?? null;
};

// --- B1 checks of `mode=deploy_existing_tag` (§6.2, review r3 B1, r4 Nit 3, r6 Nit 4, r7 Nit 3) ---

const parsePayload = payload => {
    if (isPlainObject(payload)) return payload;
    if (typeof payload !== 'string') return null;
    try {
        const value = JSON.parse(payload);
        return isPlainObject(value) ? value : null;
    } catch {
        return null;
    }
};

/**
 * Every `<sha>` a receipt Deployment states for `tag`: the top-level `tag`/`sha` of its payload and each
 * `workers.<worker>.{tag, sha}` entry; the Deployment's own `sha` when the top-level tag names it.
 */
const receiptClaims = (deployment, tag) => {
    const payload = parsePayload(deployment.payload);
    if (!payload) return [];
    const claims = [];
    if (payload.tag === tag) claims.push(payload.sha, deployment.sha);
    if (isPlainObject(payload.workers)) {
        for (const entry of Object.values(payload.workers)) {
            if (isPlainObject(entry) && entry.tag === tag) claims.push(entry.sha);
        }
    }
    return claims;
};

/**
 * Decides the B1 checks of `deploy_existing_tag` from facts the guard gathered. Throws with the reason of the first
 * failed check, else returns `{ verifiedSha, evidence }`.
 *
 * - `tag` matches ^v\d+\.\d+\.\d+$; `tagCommit` is the commit the tag resolves to (local and remote agree, checked by
 *   the caller) and `onMaster` says it is an ancestor of (or equal to) origin/master.
 * - Moved-tag refusal: every run record (`records`: `{run, record}` of any release.yml run) and every
 *   `Workers Production – *` receipt (`receipts`) that names the tag names `tagCommit`; the GitHub Release
 *   (`release`, or null) only when its `target_commitish` is a 40-hex SHA.
 * - Released: evidence the actors this check targets cannot create: a valid app receipt (`validReceipts`: the
 *   `{deployment, payload}` of each `Workers Production – chipin-app` receipt that passed the rules of
 *   tools/release-promote/receipts.mjs checkAppReceipt, PR 4c) whose payload names the tag on `tagCommit`; a
 *   `Production – chipin-frontend` Deployment by `vercel[bot]` on `tagCommit` (`vercelDeployments`); or a record of a
 *   qualifying run (run rules) that names the tag. Site and www receipts and other run records never count.
 */
export const checkExistingTag = ({
    tag,
    tagCommit,
    onMaster,
    records = [],
    receipts = [],
    release = null,
    vercelDeployments = [],
    validReceipts = [],
    owner = RELEASE_OWNER,
    repository = REPOSITORY,
}) => {
    if (typeof tag !== 'string' || !TAG_PATTERN.test(tag)) {
        throw new Error(`The tag ${JSON.stringify(tag)} does not match ^v\\d+\\.\\d+\\.\\d+$`);
    }
    if (typeof tagCommit !== 'string' || !SHA_PATTERN.test(tagCommit)) {
        throw new Error(`${tag} does not resolve to a commit`);
    }
    if (onMaster !== true) throw new Error(`${tag} (${tagCommit}) is not on master`);
    for (const { run, record } of records) {
        if (record.tag === tag && record.sha !== tagCommit) {
            throw new Error(
                `The run record of release.yml run ${run.id} names ${tag} on ${record.sha}, not ${tagCommit}: a moved tag`,
            );
        }
    }
    for (const deployment of receipts) {
        for (const sha of receiptClaims(deployment, tag)) {
            if (sha !== tagCommit) {
                throw new Error(
                    `The receipt Deployment ${deployment.id} names ${tag} on ${String(sha)}, not ${tagCommit}: a moved tag`,
                );
            }
        }
    }
    const commitish = release?.target_commitish;
    if (typeof commitish === 'string' && SHA_PATTERN.test(commitish) && commitish !== tagCommit) {
        throw new Error(
            `The GitHub Release ${tag} targets ${commitish}, not ${tagCommit}: a moved tag`,
        );
    }
    const evidence = [];
    for (const { deployment, payload } of validReceipts) {
        const entries = isPlainObject(payload?.workers) ? Object.values(payload.workers) : [];
        if (entries.some(entry => entry?.tag === tag && entry?.sha === tagCommit)) {
            evidence.push(`valid app receipt ${deployment.id} (receipt run ${payload.run_id})`);
        }
    }
    for (const deployment of vercelDeployments) {
        if (
            deployment.environment === VERCEL_APP_PRODUCTION_ENVIRONMENT &&
            deployment.creator?.login === VERCEL_BOT &&
            deployment.sha === tagCommit
        ) {
            evidence.push(`Vercel Production Deployment ${deployment.id}`);
        }
    }
    for (const { run, record } of records) {
        if (record.tag === tag && qualifiesRun(run, { owner, repository })) {
            evidence.push(`release.yml run ${run.id} (attempt ${record.run_attempt})`);
        }
    }
    if (evidence.length === 0) {
        throw new Error(
            `${tag} was never released: no valid app receipt, no Vercel Production Deployment on ${tagCommit} and no qualifying release.yml record names it`,
        );
    }
    return { verifiedSha: tagCommit, evidence };
};

// --- GitHub REST, Node fetch only ---

const API = 'https://api.github.com';

/** A minimal GitHub REST client (JSON, pagination, binary download) on Node's fetch. */
export class GitHubRest {
    constructor(token, fetchImpl = fetch) {
        if (!token) throw new Error('A GitHub token is required');
        this.token = token;
        this.fetchImpl = fetchImpl;
    }

    headers(accept = 'application/vnd.github+json') {
        return {
            Accept: accept,
            Authorization: `Bearer ${this.token}`,
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'chipin-workers-release',
        };
    }

    async request(path, { allow404 = false } = {}) {
        const response = await this.fetchImpl(`${API}${path}`, { headers: this.headers() });
        if (allow404 && response.status === 404) return null;
        if (!response.ok) throw new Error(`GitHub GET ${path} returned HTTP ${response.status}`);
        return response.json();
    }

    async list(path) {
        const separator = path.includes('?') ? '&' : '?';
        const collected = [];
        for (let page = 1; ; page += 1) {
            const batch = await this.request(`${path}${separator}per_page=100&page=${page}`);
            if (!Array.isArray(batch)) throw new Error(`GitHub ${path} did not return a list`);
            collected.push(...batch);
            if (batch.length < 100) return collected;
        }
    }

    async listObject(path, key) {
        const separator = path.includes('?') ? '&' : '?';
        const collected = [];
        for (let page = 1; ; page += 1) {
            const data = await this.request(`${path}${separator}per_page=100&page=${page}`);
            if (!Array.isArray(data?.[key]) || !Number.isInteger(data.total_count)) {
                throw new Error(`GitHub ${path} pagination is incomplete`);
            }
            collected.push(...data[key]);
            if (collected.length >= data.total_count || data[key].length < 100) return collected;
        }
    }

    /** Bytes of a redirecting download (artifact zip); the token is not sent across origins by fetch. */
    async bytes(path) {
        const response = await this.fetchImpl(`${API}${path}`, { headers: this.headers('*/*') });
        if (!response.ok) throw new Error(`GitHub GET ${path} returned HTTP ${response.status}`);
        return Buffer.from(await response.arrayBuffer());
    }
}

/**
 * The commit a tag points to on GitHub (the remote truth; spec: `git ls-remote`), peeling annotated tags. Null when
 * the tag does not exist.
 */
export const remoteTagCommit = async (api, tag, repository = REPOSITORY) => {
    if (!TAG_PATTERN.test(tag)) throw new Error(`${JSON.stringify(tag)} is not a release tag`);
    const ref = await api.request(`/repos/${repository}/git/ref/tags/${tag}`, { allow404: true });
    if (!ref) return null;
    let object = ref.object;
    for (let depth = 0; depth < 5 && object?.type === 'tag'; depth += 1) {
        object = (await api.request(`/repos/${repository}/git/tags/${object.sha}`)).object;
    }
    if (object?.type !== 'commit' || !SHA_PATTERN.test(object.sha ?? '')) {
        throw new Error(`${tag} does not point to a commit`);
    }
    return object.sha;
};

// --- CLI for the workflow steps (values only from env and arguments) ---

const output = (env, values) => {
    const text = Object.entries(values)
        .map(([key, value]) => `${key}=${value}\n`)
        .join('');
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, text);
    process.stdout.write(text);
};

/**
 * `record <out>`: writes the run record from TAG, SHA (the verified SHA the build asserted), RUN_ID, RUN_ATTEMPT,
 * the version ids APP_VERSION / SITE_VERSION / WWW_VERSION ('' for a Worker that is not a target) and the digests
 * APP_SHA256 / SITE_SHA256 of the secret-free build job; TARGETS must name exactly the uploaded Workers.
 */
const writeRecord = (out, env) => {
    const versions = {
        'chipin-app': env.APP_VERSION,
        'chipin-site': env.SITE_VERSION,
        'chipin-www': env.WWW_VERSION,
    };
    const digests = { 'chipin-app': env.APP_SHA256, 'chipin-site': env.SITE_SHA256 };
    const targets = TARGET_WORKERS[env.TARGETS];
    if (!targets) throw new Error(`Invalid TARGETS ${JSON.stringify(env.TARGETS)}`);
    for (const worker of PRODUCTION_WORKERS) {
        if (targets.includes(worker) !== Boolean(versions[worker])) {
            throw new Error(
                `${worker}: the uploaded versions do not match the targets ${env.TARGETS}`,
            );
        }
    }
    const record = {
        tag: env.TAG ?? '',
        sha: env.SHA ?? '',
        run_id: env.RUN_ID ?? '',
        run_attempt: Number(env.RUN_ATTEMPT),
        workers: Object.fromEntries(targets.map(worker => [worker, versions[worker]])),
        assets_sha256: Object.fromEntries(
            targets
                .filter(worker => ASSET_WORKERS.includes(worker))
                .map(worker => [worker, digests[worker]]),
        ),
    };
    const text = serializeRecord(record);
    // Round trip through the strict reader the promote tool uses.
    parseRecord(text);
    writeFileSync(out, text);
    return record;
};

export const main = async ({
    argv = process.argv.slice(2),
    env = process.env,
    fetchImpl = fetch,
} = {}) => {
    const [command, ...args] = argv;
    switch (command) {
        case 'record': {
            const record = writeRecord(args[0], env);
            output(env, { record_sha256: sha256(readFileSync(args[0])) });
            return record;
        }
        // check-record <dir>: the record in <dir> and every manifest it names, as the promote tool reads them.
        case 'check-record': {
            const record = parseRecord(readFileSync(posix.join(args[0], RECORD_FILE), 'utf8'));
            for (const [worker, digest] of Object.entries(record.assets_sha256)) {
                parseAssetManifest(
                    readFileSync(posix.join(args[0], manifestFile(worker)), 'utf8'),
                    digest,
                );
            }
            return record;
        }
        // tag-sha: TAG must resolve on GitHub to EXPECTED_SHA (review r4 B-1); GITHUB_TOKEN, REPOSITORY.
        case 'tag-sha': {
            if (env.REPOSITORY !== REPOSITORY) throw new Error(`REPOSITORY must be ${REPOSITORY}`);
            if (!SHA_PATTERN.test(env.EXPECTED_SHA ?? ''))
                throw new Error('EXPECTED_SHA is not a full SHA');
            const commit = await remoteTagCommit(
                new GitHubRest(env.GITHUB_TOKEN, fetchImpl),
                env.TAG ?? '',
            );
            if (commit !== env.EXPECTED_SHA) {
                throw new Error(
                    `${env.TAG} resolves to ${String(commit)} on GitHub, not the verified ${env.EXPECTED_SHA}: the tag moved`,
                );
            }
            output(env, { tag_sha: commit });
            return commit;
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
