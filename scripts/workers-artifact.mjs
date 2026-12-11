import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

// The Workers build artifact (chipin-frontend#1215, docs/architecture/workers-release-flow.md §4 and §5.1,
// DEPLOYMENT.md "Workers previews"). The secret-free build job of .github/workflows/workers-preview.yml writes it;
// the token job of .github/workflows/workers-preview-deploy.yml checks it with the `master` copy of this file before
// any of it reaches `wrangler`. The release artifact of .github/workflows/release.yml (`workers-release-<sha>-<attempt>`,
// §6.2) is checked the same way by its upload job (checkReleaseArtifact). Node built-ins only: the token jobs run no `npm ci`.
//
// Layout of one artifact (`workers-preview-<sha>` or `workers-development-<sha>`):
//
//   meta.json                 previews only: {"sha", "pr", "scope"} (a cross-check, never the source of a value)
//   <app>/dist/**             the static assets (`app` and/or `site`, as the scope says)
//   <app>/worker/worker.js    the Worker bundle of `wrangler deploy --dry-run --outdir` (plus its modules)
//   <app>/asset-manifest.json asset path → SHA-256 of every file under <app>/dist
//
// Nothing else: no symlink (the directories themselves included), no `wrangler*.json*` / `wrangler*.toml`, no
// `.wrangler/` and no source map (`*.map`) anywhere, so no config of the built commit can reach `wrangler` next to
// the token. Every name is printable ASCII, so no name can inject a workflow command into a log line.

export const APPS = Object.freeze(['app', 'site']);

/** The Worker of each app per Wrangler environment (section 3; `production` is never used by these workflows). */
export const WORKERS = Object.freeze({
    app: Object.freeze({ preview: 'chipin-app-preview', dev: 'chipin-app-dev' }),
    site: Object.freeze({ preview: 'chipin-site-preview', dev: 'chipin-site-dev' }),
});

/**
 * The prod Workers of the release artifact (`workers-release-<sha>-<attempt>` of .github/workflows/release.yml, §6.2): only
 * `versions upload --env production` reaches them from CI (D7). `www` is the `chipin-www` redirect Worker: a bundle
 * and no assets (§7).
 */
export const PRODUCTION_WORKERS = Object.freeze({
    app: 'chipin-app',
    site: 'chipin-site',
    www: 'chipin-www',
});

/** The `targets` input of release.yml: `site` always includes `chipin-www` (§6.2). */
export const TARGETS_PATTERN = /^(app|site|app\+site)$/u;

/** The release artifact entries of a `targets` value, in the promote order app → site → www. */
export const releaseEntries = targets => {
    if (!TARGETS_PATTERN.test(targets ?? '')) {
        throw new Error(`Invalid targets ${JSON.stringify(targets)}`);
    }
    const parts = targets.split('+');
    return [
        ...(parts.includes('app') ? ['app'] : []),
        ...(parts.includes('site') ? ['site', 'www'] : []),
    ];
};

export const BUNDLE_DIR = 'worker';
export const BUNDLE_MAIN = 'worker.js';
export const MANIFEST_FILE = 'asset-manifest.json';
export const META_FILE = 'meta.json';

export const SHA_PATTERN = /^[0-9a-f]{40}$/u;
export const PR_PATTERN = /^[1-9][0-9]{0,6}$/u;
export const SCOPE_PATTERN = /^(app|site|app\+site)$/u;
/**
 * The account's `workers.dev` subdomain (spec §11 step 3, 2026-12-10). Must equal `WORKERS_DEV_SUBDOMAIN` of
 * apps/app/cloudflare/hostClass.ts (PR 1); the token scripts import no app code, so it is repeated here.
 */
export const WORKERS_DEV_SUBDOMAIN = 'olegbalah';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** Bundle files `wrangler deploy --dry-run --outdir` may write: modules and its README (no source map). */
const BUNDLE_FILE = /^(?:[A-Za-z0-9_][A-Za-z0-9._-]*\.(?:js|mjs|cjs|wasm)|README\.md)$/u;
/** Never allowed anywhere in the artifact: a Wrangler config or its state directory. */
const FORBIDDEN_NAME = /^(?:wrangler.*\.(?:json|jsonc|toml)|\.wrangler)$/iu;
/** Never allowed anywhere in the artifact: a source map (the preview builds emit none; `.assetsignore` too). */
const SOURCE_MAP = /\.map$/iu;
/** Printable ASCII only (review L9): no newline or control character can reach a log line of the token job. */
const PRINTABLE_NAME = /^[\x20-\x7e]+$/u;

/** The apps of a scope string. */
export const scopeApps = scope => {
    if (!SCOPE_PATTERN.test(scope)) throw new Error(`Invalid scope ${JSON.stringify(scope)}`);
    return APPS.filter(app => scope.split('+').includes(app));
};

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/**
 * Every regular file under `dir` as a sorted list of POSIX paths relative to it. Throws on a symlink (`dir` itself
 * included), a special file, a forbidden or non-printable name.
 */
const listFiles = dir => {
    const root = lstatSync(dir, { throwIfNoEntry: false });
    if (!root || root.isSymbolicLink() || !root.isDirectory()) {
        throw new Error(`${dir} is not a directory (or is a symlink)`);
    }
    const files = [];
    const walk = relative => {
        for (const name of readdirSync(join(dir, relative)).sort()) {
            if (!PRINTABLE_NAME.test(name)) {
                throw new Error(`A name outside printable ASCII in ${relative || '.'}`);
            }
            const path = relative ? posix.join(relative, name) : name;
            if (FORBIDDEN_NAME.test(name)) throw new Error(`Forbidden entry ${path}`);
            const stat = lstatSync(join(dir, path));
            if (stat.isSymbolicLink()) throw new Error(`Symlink ${path}`);
            if (stat.isDirectory()) walk(path);
            else if (stat.isFile()) files.push(path);
            else throw new Error(`Not a regular file: ${path}`);
        }
    };
    walk('');
    return files.sort();
};

/** Asset path → SHA-256 of every file under `distDir`, keys sorted (`index.html` included). */
export const assetManifest = distDir =>
    Object.fromEntries(
        listFiles(distDir).map(path => [path, sha256(readFileSync(join(distDir, path)))]),
    );

/** The canonical bytes of a manifest. */
export const serializeManifest = manifest => `${JSON.stringify(manifest, null, 2)}\n`;

/** Writes the manifest of `distDir` to `outFile` and returns its digest (SHA-256 of the written bytes). */
export const writeAssetManifest = (distDir, outFile) => {
    const text = serializeManifest(assetManifest(distDir));
    if (!Object.hasOwn(JSON.parse(text), 'index.html')) {
        throw new Error(`${distDir} has no index.html`);
    }
    writeFileSync(outFile, text);
    return sha256(text);
};

/** meta.json of a preview artifact; `pr` is null for a `master` push. */
export const buildMeta = ({ sha, pr, scope }) => {
    if (!SHA_PATTERN.test(sha)) throw new Error('meta: sha is not a full SHA');
    if (pr !== null && !PR_PATTERN.test(pr)) throw new Error('meta: pr is not a PR number');
    scopeApps(scope);
    return `${JSON.stringify({ sha, pr, scope })}\n`;
};

/** Parses meta.json strictly: exactly the keys sha, pr, scope, each matching its pattern. */
export const parseMeta = text => {
    let meta;
    try {
        meta = JSON.parse(text);
    } catch {
        throw new Error('meta.json is not JSON');
    }
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
        throw new Error('meta.json is not an object');
    }
    const keys = Object.keys(meta).sort();
    if (JSON.stringify(keys) !== JSON.stringify(['pr', 'scope', 'sha'])) {
        throw new Error(`meta.json has keys ${keys.join(', ')}; expected pr, scope, sha`);
    }
    if (typeof meta.sha !== 'string' || !SHA_PATTERN.test(meta.sha)) {
        throw new Error('meta.json: sha does not match ^[0-9a-f]{40}$');
    }
    if (meta.pr !== null && (typeof meta.pr !== 'string' || !PR_PATTERN.test(meta.pr))) {
        throw new Error('meta.json: pr does not match ^[1-9][0-9]{0,6}$');
    }
    if (typeof meta.scope !== 'string' || !SCOPE_PATTERN.test(meta.scope)) {
        throw new Error('meta.json: scope does not match ^(app|site|app\\+site)$');
    }
    return meta;
};

/**
 * The meta.json cross-check of the token job: every field must equal the value taken from the event (`pr` null for
 * a `master` push), or the job fails.
 */
export const crossCheckMeta = (meta, { sha, pr }) => {
    if (meta.sha !== sha) throw new Error(`meta.json sha ${meta.sha} is not the event SHA ${sha}`);
    if (meta.pr !== pr) {
        throw new Error(`meta.json pr ${String(meta.pr)} is not the event PR ${String(pr)}`);
    }
    return meta;
};

const sameList = (actual, expected) =>
    JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort());

/**
 * Checks an artifact directory against the allowlist and returns the apps it holds. `withMeta` for a preview
 * artifact (meta.json required, its scope decides the apps), else `scope` names the apps.
 */
export const checkArtifact = (root, { withMeta, scope }) => {
    // One walk over the whole artifact first (review M1): no symlink at any depth, the `dist` and `worker`
    // directories themselves included, no special file, no forbidden or non-printable name, no source map.
    for (const file of listFiles(root)) {
        if (SOURCE_MAP.test(file)) throw new Error(`Source map ${file}`);
    }
    const top = readdirSync(root);
    let apps;
    let meta;
    if (withMeta) {
        if (!lstatSync(join(root, META_FILE), { throwIfNoEntry: false })?.isFile()) {
            throw new Error('The artifact has no meta.json');
        }
        meta = parseMeta(readFileSync(join(root, META_FILE), 'utf8'));
        apps = scopeApps(meta.scope);
    } else {
        apps = scopeApps(scope);
    }
    const expectedTop = withMeta ? [META_FILE, ...apps] : apps;
    if (!sameList(top, expectedTop)) {
        throw new Error(`The artifact holds ${top.join(', ')}; expected ${expectedTop.join(', ')}`);
    }
    const digests = {};
    for (const app of apps) digests[app] = checkAppEntry(root, app);
    return { apps, meta, digests };
};

/** Checks the bundle directory of one entry: module files only, `worker.js` among them. */
const checkBundle = (root, entry) => {
    const bundle = listFiles(join(root, entry, BUNDLE_DIR));
    for (const file of bundle) {
        if (!BUNDLE_FILE.test(file))
            throw new Error(`Unexpected bundle file ${entry}/worker/${file}`);
    }
    if (!bundle.includes(BUNDLE_MAIN)) throw new Error(`${entry}/worker has no ${BUNDLE_MAIN}`);
};

/** Checks `<app>/{dist,worker,asset-manifest.json}` and returns the manifest digest. */
const checkAppEntry = (root, app) => {
    const appDir = join(root, app);
    const entries = readdirSync(appDir);
    if (!sameList(entries, ['dist', BUNDLE_DIR, MANIFEST_FILE])) {
        throw new Error(
            `${app}/ holds ${entries.join(', ')}; expected dist, worker, ${MANIFEST_FILE}`,
        );
    }
    // listFiles refuses a symlinked `dist` or `worker` too (and the walk of the caller already did).
    const assets = assetManifest(join(appDir, 'dist'));
    checkBundle(root, app);
    const manifestPath = join(appDir, MANIFEST_FILE);
    if (!lstatSync(manifestPath).isFile()) throw new Error(`${app}/${MANIFEST_FILE} is not a file`);
    const manifestText = readFileSync(manifestPath, 'utf8');
    if (manifestText !== serializeManifest(assets)) {
        throw new Error(`${app}/${MANIFEST_FILE} does not match ${app}/dist`);
    }
    if (!Object.hasOwn(assets, 'index.html')) throw new Error(`${app}/dist has no index.html`);
    return sha256(manifestText);
};

/**
 * Checks the release artifact of release.yml (§4, §6.2) against the allowlist for `targets` and returns the asset
 * manifest digest of each app entry: `app/` and `site/` as in a preview artifact (no meta.json), `www/` with only
 * `worker/` (the redirect Worker has no assets). The same walk as checkArtifact first: no symlink, special file,
 * forbidden or non-printable name, no source map (the build job moved the maps to their own artifact).
 */
export const checkReleaseArtifact = (root, { targets }) => {
    const entries = releaseEntries(targets);
    for (const file of listFiles(root)) {
        if (SOURCE_MAP.test(file)) throw new Error(`Source map ${file}`);
    }
    const top = readdirSync(root);
    if (!sameList(top, entries)) {
        throw new Error(`The artifact holds ${top.join(', ')}; expected ${entries.join(', ')}`);
    }
    const digests = {};
    for (const entry of entries) {
        if (entry === 'www') {
            const inner = readdirSync(join(root, entry));
            if (!sameList(inner, [BUNDLE_DIR])) {
                throw new Error(`www/ holds ${inner.join(', ')}; expected worker`);
            }
            checkBundle(root, entry);
        } else {
            digests[entry] = checkAppEntry(root, entry);
        }
    }
    return { entries, digests };
};

// --- wrangler.jsonc of the trusted ref ---

/** Strips `//` and block comments and trailing commas outside strings, then parses JSON. */
export const parseJsonc = text => {
    let out = '';
    let index = 0;
    while (index < text.length) {
        const char = text[index];
        if (char === '"') {
            let end = index + 1;
            while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
            out += text.slice(index, end + 1);
            index = end + 1;
        } else if (char === '/' && text[index + 1] === '/') {
            while (index < text.length && text[index] !== '\n') index += 1;
        } else if (char === '/' && text[index + 1] === '*') {
            const end = text.indexOf('*/', index + 2);
            if (end === -1) throw new Error('Unterminated comment');
            index = end + 2;
        } else {
            out += char;
            index += 1;
        }
    }
    return JSON.parse(out.replace(/,(\s*[}\]])/gu, '$1'));
};

/**
 * Checks the `wrangler.jsonc` of the trusted ref before the token job uses it: no `build` key (custom build) at the
 * top level or in any environment, and `env.<env>.name` is the expected Worker.
 */
export const checkWranglerConfig = (text, { env, worker }) => {
    const config = parseJsonc(text);
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
        throw new Error('wrangler.jsonc is not an object');
    }
    if (Object.hasOwn(config, 'build')) throw new Error('wrangler.jsonc has a build key');
    const envs = config.env ?? {};
    for (const [name, section] of Object.entries(envs)) {
        if (section && Object.hasOwn(section, 'build')) {
            throw new Error(`wrangler.jsonc env.${name} has a build key`);
        }
    }
    const name = envs[env]?.name;
    if (name !== worker) {
        throw new Error(`wrangler.jsonc env.${env}.name is ${String(name)}, expected ${worker}`);
    }
    return config;
};

// --- Wrangler's output file (WRANGLER_OUTPUT_FILE_PATH) ---

const previewUrlPattern = worker =>
    new RegExp(
        `^https://([0-9a-f]{8})-${worker}\\.(${WORKERS_DEV_SUBDOMAIN})\\.workers\\.dev$`,
        'u',
    );

/** Workers with Preview URLs on (section 3 table): only these must report a version preview URL. */
const PREVIEW_URL_WORKERS = new Set(APPS.map(app => WORKERS[app].preview));

/**
 * Reads the single `version-upload` entry of Wrangler's NDJSON output file: the version id (a UUID) and the version
 * preview URL `https://<version8>-<worker>.olegbalah.workers.dev`, never scraped from the log. A `*-preview` Worker
 * must report the URL; the dev and prod Workers have Preview URLs off (section 3), so Wrangler reports none and
 * `previewUrl` is null. A URL that is reported is checked the same way for every Worker.
 */
export const readVersionUpload = (text, { worker, production = false }) => {
    const entries = text
        .split('\n')
        .filter(line => line.trim())
        .map(line => JSON.parse(line))
        .filter(entry => entry?.type === 'version-upload');
    if (entries.length !== 1) {
        throw new Error(`Expected one version-upload entry, found ${entries.length}`);
    }
    const [entry] = entries;
    if (entry.worker_name !== worker) {
        throw new Error(`The upload went to ${String(entry.worker_name)}, expected ${worker}`);
    }
    if (typeof entry.version_id !== 'string' || !UUID_PATTERN.test(entry.version_id)) {
        throw new Error('The version id is not a UUID');
    }
    if (production) {
        // Preview URLs stay off on the prod Workers (§3, owner bootstrap); a preview URL would expose the build.
        if (entry.preview_url !== undefined && entry.preview_url !== null) {
            throw new Error(`${worker} has version preview URLs on; turn preview_urls off`);
        }
        return { versionId: entry.version_id, previewUrl: null, subdomain: null, aliasUrl: null };
    }
    if (entry.preview_url == null && !PREVIEW_URL_WORKERS.has(worker)) {
        return { versionId: entry.version_id, previewUrl: null, subdomain: null, aliasUrl: null };
    }
    const match = previewUrlPattern(worker).exec(entry.preview_url ?? '');
    if (!match || match[1] !== entry.version_id.slice(0, 8)) {
        throw new Error(`Unexpected preview URL ${String(entry.preview_url)}`);
    }
    return {
        versionId: entry.version_id,
        previewUrl: entry.preview_url,
        subdomain: match[2],
        aliasUrl: typeof entry.preview_alias_url === 'string' ? entry.preview_alias_url : null,
    };
};

/** The alias host of a Worker: `https://<alias>-<worker>.<sub>.workers.dev`. */
export const aliasUrl = ({ alias, worker, subdomain }) =>
    `https://${alias}-${worker}.${subdomain}.workers.dev`;

// --- CLI for the workflow steps (values come only from env and arguments) ---

const output = (env, values) => {
    const text = Object.entries(values)
        .map(([key, value]) => `${key}=${value}\n`)
        .join('');
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, text);
    process.stdout.write(text);
};

export const main = ({ argv = process.argv.slice(2), env = process.env } = {}) => {
    const [command, ...args] = argv;
    switch (command) {
        // manifest <dist> <out>: writes the asset manifest, prints its digest.
        case 'manifest': {
            const digest = writeAssetManifest(args[0], args[1]);
            output(env, { assets_sha256: digest });
            return;
        }
        // meta <out>: META_SHA, META_PR ('' for none), META_SCOPE.
        case 'meta': {
            writeFileSync(
                args[0],
                buildMeta({
                    sha: env.META_SHA ?? '',
                    pr: env.META_PR ? env.META_PR : null,
                    scope: env.META_SCOPE ?? '',
                }),
            );
            return;
        }
        // check <dir> preview|development|release: EXPECTED_SHA, EXPECTED_PR ('' for none); development needs SCOPE,
        // release needs TARGETS.
        case 'check': {
            const [dir, kind] = args;
            if (kind === 'release') {
                const { entries, digests } = checkReleaseArtifact(dir, { targets: env.TARGETS });
                output(env, {
                    ...Object.fromEntries(
                        ['app', 'site', 'www'].map(entry => [
                            entry,
                            String(entries.includes(entry)),
                        ]),
                    ),
                    ...Object.fromEntries(
                        Object.entries(digests).map(([app, d]) => [`${app}_sha256`, d]),
                    ),
                });
                return;
            }
            if (kind !== 'preview' && kind !== 'development')
                throw new Error(`Unknown kind ${kind}`);
            const { apps, meta, digests } = checkArtifact(dir, {
                withMeta: kind === 'preview',
                scope: env.SCOPE,
            });
            if (meta) {
                crossCheckMeta(meta, {
                    sha: env.EXPECTED_SHA ?? '',
                    pr: env.EXPECTED_PR ? env.EXPECTED_PR : null,
                });
            }
            output(env, {
                app: String(apps.includes('app')),
                site: String(apps.includes('site')),
                ...Object.fromEntries(
                    Object.entries(digests).map(([app, d]) => [`${app}_sha256`, d]),
                ),
            });
            return;
        }
        // config <wrangler.jsonc> <env> <worker>
        case 'config': {
            checkWranglerConfig(readFileSync(args[0], 'utf8'), { env: args[1], worker: args[2] });
            return;
        }
        // production-version-output <file> <worker>: a `versions upload --env production` (no preview URL).
        case 'production-version-output': {
            if (!Object.values(PRODUCTION_WORKERS).includes(args[1])) {
                throw new Error(`${String(args[1])} is not a prod Worker`);
            }
            const upload = readVersionUpload(readFileSync(args[0], 'utf8'), {
                worker: args[1],
                production: true,
            });
            output(env, { version_id: upload.versionId });
            return;
        }
        // version-output <file> <worker> [alias]
        case 'version-output': {
            const upload = readVersionUpload(readFileSync(args[0], 'utf8'), { worker: args[1] });
            if (args[2] && upload.subdomain === null) {
                throw new Error(`No preview URL for ${args[1]}, so no alias URL`);
            }
            output(env, {
                version_id: upload.versionId,
                ...(upload.previewUrl === null ? {} : { preview_url: upload.previewUrl }),
                ...(args[2]
                    ? {
                          alias_url: aliasUrl({
                              alias: args[2],
                              worker: args[1],
                              subdomain: upload.subdomain,
                          }),
                      }
                    : {}),
            });
            return;
        }
        default:
            throw new Error(`Unknown command ${String(command)}`);
    }
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    try {
        main();
    } catch (error) {
        process.stderr.write(
            `::error::${error instanceof Error ? error.message : String(error)}\n`,
        );
        process.exitCode = 1;
    }
}
