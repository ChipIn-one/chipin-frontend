// The one maintained list of paths that can change what a tester sees on a Preview.
// A Production-to-candidate compare with none of these paths needs no manual QA.
// Keep it in sync with the real tree: entry HTML, PWA/service-worker build inputs, Vercel routing and the app
// Worker that serves the Workers previews (docs/architecture/workers-release-flow.md §3).
export const UI_PATH_PREFIXES = Object.freeze([
    'apps/app/src/', // application code, styles and src/i18n/locales/** translations
    'apps/app/public/', // static assets and icons
    'packages/i18n-content/', // the shared locale list and the `common` translations the app bundles
    'packages/tokens/', // design tokens, Radix color scales and the theme constants and script
    'apps/app/cloudflare/', // the app Worker: routing, `/api` proxy and headers of the Workers hosts
]);

export const UI_PATH_FILES = new Set([
    'apps/app/index.html', // the SPA shell and service-worker navigate fallback
    'apps/app/vercel.json', // routing, headers and rewrites on Vercel (production until the cut-over)
    'apps/app/wrangler.jsonc', // the Workers config: assets, SPA fallback, environments
    'apps/app/vite.config.ts', // build, VitePWA and workbox configuration
    'apps/app/pwa.config.ts', // VitePWA options: manifest, precache, navigate fallback
    'apps/app/pwa-assets.config.ts', // PWA icon generation
    'apps/app/scripts/generate-pwa-icons.mjs', // PWA icon generation into public/ (icons:generate)
    'apps/app/scripts/brand-plugin.ts', // favicon.svg in dev/dist and <meta name="theme-color"> (05-2b)
    'apps/app/scripts/private-spa-navigation.ts', // service-worker navigate fallback allowlist
]);

const TEST_FILE = /\.test\.[^/]+$/;

export function isUiAffecting(path) {
    if (typeof path !== 'string' || path.length === 0) return false;
    if (UI_PATH_FILES.has(path)) return true;
    if (!UI_PATH_PREFIXES.some(prefix => path.startsWith(prefix))) return false;
    if (path.startsWith('apps/app/src/test/') || TEST_FILE.test(path)) return false;
    return true;
}

export function uiAffectingFiles(files) {
    const matches = [];
    for (const file of files) {
        if (isUiAffecting(file)) matches.push(file);
    }
    return matches;
}

// Build-affecting: changes the shipped bundle or service worker without a UI path. It never blocks a
// candidate; it only forces a QA Issue with SMOKE-SHORT. Lint/test/types devDependencies stay out.
const BUILD_PATH_FILES = new Set([
    'scripts/version-resolver.mjs', // imported by vite.config.ts
    'apps/app/scripts/sentry-sourcemaps.ts', // imported by vite.config.ts: Sentry source map upload gate
]);
const TSCONFIG = /^(?:apps\/app\/)?tsconfig[^/]*\.json$/; // module resolution and compile targets
// Every package vite.config.ts and pwa-assets.config.ts import (ui-paths.test.mjs parses both files to
// keep this complete), plus workbox-* which vite-plugin-pwa uses to build the service worker.
const TOOLCHAIN =
    /^(?:vite|vite-plugin-.+|workbox-.+|@vitejs\/.+|@vite-pwa\/.+|@sentry\/vite-plugin)$/;
const PACKAGE_JSON = 'package.json';
// The app workspace manifest (04-0a): its dependencies are read together with the root ones.
export const APP_PACKAGE_JSON = 'apps/app/package.json';
const PACKAGE_LOCK = 'package-lock.json';

export function isBuildToolchainPackage(name) {
    return TOOLCHAIN.test(name);
}

export function buildAffectingFiles(files) {
    const matches = [];
    for (const file of files) {
        if (BUILD_PATH_FILES.has(file) || TSCONFIG.test(file)) matches.push(file);
    }
    return matches;
}

export function hasPackageFiles(files) {
    return (
        files.includes(PACKAGE_JSON) ||
        files.includes(APP_PACKAGE_JSON) ||
        files.includes(PACKAGE_LOCK)
    );
}

function changedKeys(before = {}, after = {}) {
    const keys = [];
    for (const key in after) {
        if (Object.hasOwn(after, key) && before[key] !== after[key]) keys.push(key);
    }
    for (const key in before) {
        if (Object.hasOwn(before, key) && !Object.hasOwn(after, key)) keys.push(key);
    }
    return keys;
}

function lockEntryChanged(before, after) {
    if (!before || !after) return true;
    return (
        before.version !== after.version ||
        before.resolved !== after.resolved ||
        before.integrity !== after.integrity
    );
}

function isDevEntry(entry) {
    return entry.dev === true || entry.devOptional === true;
}

function lockPackageName(path) {
    const index = path.lastIndexOf('node_modules/');
    return index === -1 ? path : path.slice(index + 'node_modules/'.length);
}

// Node resolution inside a lockfile: the nearest node_modules/<name> from the requiring package upwards.
function resolveLockDependency(packages, fromPath, name) {
    let base = fromPath;
    for (;;) {
        const candidate = base ? `${base}/node_modules/${name}` : `node_modules/${name}`;
        if (Object.hasOwn(packages, candidate)) return candidate;
        if (!base) return null;
        const index = base.lastIndexOf('/node_modules/');
        base = index === -1 ? '' : base.slice(0, index);
    }
}

function lockEdges(entry) {
    const names = [];
    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
        const deps = entry[field] ?? {};
        for (const name in deps) {
            if (!Object.hasOwn(deps, name)) continue;
            // Optional peers (sass, less, @types/node for vite) are not installed by the toolchain itself.
            if (field === 'peerDependencies' && entry.peerDependenciesMeta?.[name]?.optional)
                continue;
            names.push(name);
        }
    }
    return names;
}

// Lock paths a build toolchain package pulls in (rolldown, @rolldown/pluginutils, lightningcss, @svgr/*, ...).
function toolchainReachable(packages) {
    const reached = new Set();
    const queue = [];
    for (const path in packages) {
        if (
            Object.hasOwn(packages, path) &&
            path !== '' &&
            isBuildToolchainPackage(lockPackageName(path))
        ) {
            reached.add(path);
            queue.push(path);
        }
    }
    while (queue.length > 0) {
        const path = queue.pop();
        for (const name of lockEdges(packages[path])) {
            const target = resolveLockDependency(packages, path, name);
            if (target && !reached.has(target)) {
                reached.add(target);
                queue.push(target);
            }
        }
    }
    return reached;
}

function lockChanges(beforeLock, afterLock) {
    const before = beforeLock?.packages ?? {};
    const after = afterLock?.packages ?? {};
    const reachedBefore = toolchainReachable(before);
    const reachedAfter = toolchainReachable(after);
    const names = new Set();
    const visit = (path, previous, next) => {
        // '' is the project itself; our own version bump changes only that entry.
        if (path === '' || !lockEntryChanged(previous, next)) return;
        const name = lockPackageName(path);
        // An absent side is neutral; a present entry without `dev`/`devOptional` ships in the production tree.
        // devOptional marks dev packages that are also optional peers of runtime ones (typescript, @types/*).
        const isDevOnly = (!previous || isDevEntry(previous)) && (!next || isDevEntry(next));
        const isBuildInput =
            isBuildToolchainPackage(name) ||
            (!name.startsWith('@types/') && (reachedBefore.has(path) || reachedAfter.has(path)));
        if (!isDevOnly || isBuildInput) names.add(name);
    };
    for (const path in after) {
        if (Object.hasOwn(after, path)) visit(path, before[path], after[path]);
    }
    for (const path in before) {
        if (Object.hasOwn(before, path) && !Object.hasOwn(after, path))
            visit(path, before[path], undefined);
    }
    return [...names];
}

// One manifest view of the root and the app package.json (04-0a): moving a dependency between the
// two is not a change. Either may be null (absent at that commit).
export function mergePackageManifests(root, app) {
    if (!root && !app) return null;
    return {
        dependencies: { ...root?.dependencies, ...app?.dependencies },
        devDependencies: { ...root?.devDependencies, ...app?.devDependencies },
    };
}

// base/head hold the parsed package.json and package-lock.json at the Production baseline and the
// candidate (null when the file is absent). Only files present in the compare are inspected.
export function packageBuildChanges({ files, base, head }) {
    const reasons = [];
    if (files.includes(PACKAGE_JSON) || files.includes(APP_PACKAGE_JSON)) {
        for (const name of changedKeys(base.pkg?.dependencies, head.pkg?.dependencies))
            reasons.push(`package.json dependencies: ${name}`);
        for (const name of changedKeys(base.pkg?.devDependencies, head.pkg?.devDependencies)) {
            if (isBuildToolchainPackage(name))
                reasons.push(`package.json devDependencies: ${name}`);
        }
    }
    if (files.includes(PACKAGE_LOCK)) {
        for (const name of lockChanges(base.lock, head.lock))
            reasons.push(`package-lock.json: ${name}`);
    }
    return reasons;
}
