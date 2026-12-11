import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Which projects a Workers preview build builds (chipin-frontend#1215, docs/architecture/workers-release-flow.md
// §5.4, DEPLOYMENT.md "Workers previews"). The `scope` job of .github/workflows/workers-preview.yml runs it on a
// full-history checkout; it uses only Node built-ins and git. It keeps the input rules of
// scripts/vercel-ignore-build.mjs (which stays for the Vercel projects until they are removed) without the Vercel
// inputs: no `VERCEL_GIT_PREVIOUS_SHA`, no shallow-clone fetch, no remote. The base is the pull request base SHA of
// the event, so the decision is per pull request head.
//
// - A `push` (to `master`) and a `workflow_dispatch` (the maintainer dispatch of a pull request) build both.
// - A pull request builds a project when a file changed since the merge base of its base SHA and its head is one of
//   the project's inputs (`isProjectInput`), or when the head commit message carries `[preview build]`,
//   `[preview build app]` or `[preview build site]`.
// - A Dependabot branch that changes only the package manifests builds only when a package in the project's runtime
//   dependency tree changed in the lockfile.
// - Anything undecidable (a malformed SHA, no merge base, a git error, an unreadable lockfile) builds.

export const PROJECTS = Object.freeze(['app', 'site']);

const PROJECT_DIRS = Object.freeze({ app: 'apps/app/', site: 'apps/site/' });

/**
 * Root files that every Workers build reads: the install (manifest, lockfile), tsconfig, this rule, the build
 * workflow and the artifact script it runs (asset manifests).
 */
const SHARED_ROOT_INPUTS = Object.freeze([
    'package.json',
    'package-lock.json',
    'tsconfig.base.json',
    'scripts/deploy-scope.mjs',
    'scripts/workers-artifact.mjs',
    '.github/workflows/workers-preview.yml',
]);

/**
 * Inputs outside the project directory, or test files that still build the app. `vite.config.ts`
 * imports `scripts/version-resolver.mjs`; the site's `integrations/rootFavicons.ts` copies two files
 * of the app's `public/` (scripts/deploy-scope.test.mjs scans both projects for such reads).
 * The e2e-sw.yml `pull_request.paths` filter tests the app preview of the pull request, so the files
 * it names build the app (scripts/deploy-scope.test.mjs checks it); test files under its globbed
 * directories and Dependabot manifest-only changes may not.
 */
const PROJECT_EXTRA_INPUTS = Object.freeze({
    app: Object.freeze([
        'scripts/version-resolver.mjs',
        'apps/app/e2e/sw.spec.ts',
        'apps/app/playwright.sw.config.ts',
        'apps/app/e2e/support/config.ts',
        'scripts/e2e-sw-resolve-preview.mjs',
        'scripts/deployment-environments.mjs',
        '.github/workflows/e2e-sw.yml',
        // Named by the e2e-sw.yml paths filter until the preview lookup moves to Workers (PR 3).
        'scripts/vercel-ignore-build.mjs',
    ]),
    site: Object.freeze([
        'apps/app/public/favicon.ico',
        'apps/app/public/apple-touch-icon-180x180.png',
        'apps/app/public/pwa-512x512.png',
    ]),
});

/** Served or loaded as content: a file there named like a test or a README still ships. */
const CONTENT_DIRS = Object.freeze([
    'apps/app/public/',
    'apps/site/public/',
    'apps/site/src/content/',
]);

/** Directories that no build reads: e2e, contract tests and test fixtures. */
const TEST_ONLY_DIRS = Object.freeze([
    'apps/app/e2e/',
    'apps/app/contract-tests/',
    'apps/site/test/',
]);
const TEST_ONLY_BASENAME = /\.(?:test|spec)\.|^(?:playwright|vitest)[^/]*\.config\.[^/]+$/u;
const DOC_BASENAMES = new Set(['README.md', 'AGENTS.md', 'CLAUDE.md']);

const basename = path => path.slice(path.lastIndexOf('/') + 1);

/** True for a file that only tests or documents code and is never read by a build. */
export const isTestOnly = path =>
    !CONTENT_DIRS.some(dir => path.startsWith(dir)) &&
    (TEST_ONLY_DIRS.some(dir => path.startsWith(dir)) ||
        path.split('/').includes('__tests__') ||
        TEST_ONLY_BASENAME.test(basename(path)) ||
        DOC_BASENAMES.has(basename(path)));

const assertProject = project => {
    if (!PROJECTS.includes(project)) {
        throw new Error(
            `Unknown project ${String(project)}; expected one of ${PROJECTS.join(', ')}.`,
        );
    }
    return project;
};

/** True when a change to the repository-relative `path` can change what `project` serves. */
export const isProjectInput = (project, path) => {
    assertProject(project);
    if (SHARED_ROOT_INPUTS.includes(path) || PROJECT_EXTRA_INPUTS[project].includes(path)) {
        return true;
    }
    if (isTestOnly(path)) {
        return false;
    }
    return path.startsWith(PROJECT_DIRS[project]) || path.startsWith('packages/');
};

/** The changed paths that are inputs of `project`. */
export const projectInputs = (project, paths) =>
    paths.filter(path => isProjectInput(project, path));

// --- Dependabot: lockfile analysis ---

/** Dependencies that only test, type-check or generate files; the build never loads them. */
const NON_BUILD_TOOLS = Object.freeze({
    app: Object.freeze([
        '@playwright/test',
        '@vercel/routing-utils',
        '@vite-pwa/assets-generator',
        'fake-indexeddb',
        'jsdom',
        'msw',
        'openapi-typescript',
        'sharp',
        'sharp-ico',
        'typescript',
        'vitest',
        'yaml',
    ]),
    site: Object.freeze(['@astrojs/check', '@vercel/routing-utils', 'typescript', 'vitest']),
});
const NON_BUILD_PREFIXES = Object.freeze(['@types/', '@testing-library/', '@vitest/']);

const isNonBuildTool = (project, name) =>
    NON_BUILD_TOOLS[project].includes(name) ||
    NON_BUILD_PREFIXES.some(prefix => name.startsWith(prefix));

const DEPENDENCY_FIELDS = Object.freeze([
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
]);
const INSTALLED_FIELDS = Object.freeze(['version', 'resolved', 'integrity', 'link']);
const NODE_MODULES = 'node_modules/';

/** The package name of a lockfile `packages` key, or undefined for a workspace or the root. */
const packageName = key => {
    const index = key.lastIndexOf(NODE_MODULES);
    return index === -1 ? undefined : key.slice(index + NODE_MODULES.length);
};

const lockPackages = lockfile => {
    const packages = lockfile?.packages;
    if (!packages || typeof packages !== 'object' || Array.isArray(packages)) {
        throw new Error('The lockfile has no packages map (lockfileVersion 2 or 3 expected).');
    }
    return packages;
};

const dependencyNames = (entry, fields) =>
    fields.flatMap(field => Object.keys(entry?.[field] ?? {}));

/**
 * Names of packages whose installed entry (version, resolved, integrity, link) was added, removed
 * or changed, plus dependencies whose range changed in a workspace or the root entry.
 */
export const changedPackageNames = (baseLockfile, headLockfile) => {
    const base = lockPackages(baseLockfile);
    const head = lockPackages(headLockfile);
    const names = new Set();
    for (const key of new Set([...Object.keys(base), ...Object.keys(head)])) {
        const before = base[key];
        const after = head[key];
        const name = packageName(key);
        if (name !== undefined) {
            if (
                !before ||
                !after ||
                INSTALLED_FIELDS.some(field => before[field] !== after[field])
            ) {
                names.add(name);
            }
            continue;
        }
        for (const field of DEPENDENCY_FIELDS) {
            const from = before?.[field] ?? {};
            const to = after?.[field] ?? {};
            for (const dependency of new Set([...Object.keys(from), ...Object.keys(to)])) {
                if (from[dependency] !== to[dependency]) {
                    names.add(dependency);
                }
            }
        }
    }
    return names;
};

/**
 * Every package name the project's build can load: the closure over dependencies, optional and peer
 * dependencies (by name, over all installed copies) from the project workspace's dependencies and
 * devDependencies without the non-build tools. A workspace package (`@chipin/*`) is followed through
 * its link to its own entry.
 */
export const relevantPackageNames = (project, lockfile) => {
    const packages = lockPackages(lockfile);
    const workspace = packages[PROJECT_DIRS[assertProject(project)].slice(0, -1)];
    if (!workspace) {
        throw new Error(`The lockfile has no ${PROJECT_DIRS[project]} workspace entry.`);
    }
    const byName = new Map();
    for (const [key, entry] of Object.entries(packages)) {
        const name = packageName(key);
        if (name === undefined) {
            continue;
        }
        const entries = byName.get(name) ?? [];
        entries.push(entry);
        if (entry?.link && typeof entry.resolved === 'string' && packages[entry.resolved]) {
            entries.push(packages[entry.resolved]);
        }
        byName.set(name, entries);
    }
    const queue = dependencyNames(workspace, ['dependencies', 'devDependencies']).filter(
        name => !isNonBuildTool(project, name),
    );
    const seen = new Set();
    while (queue.length > 0) {
        const name = queue.pop();
        if (seen.has(name)) {
            continue;
        }
        seen.add(name);
        for (const entry of byName.get(name) ?? []) {
            queue.push(
                ...dependencyNames(entry, [
                    'dependencies',
                    'optionalDependencies',
                    'peerDependencies',
                ]),
            );
        }
    }
    return seen;
};

const MANIFEST = /^(?:package\.json|apps\/[^/]+\/package\.json|packages\/[^/]+\/package\.json)$/u;

/** True for the root lockfile and the package manifests Dependabot edits. */
export const isManifest = path => path === 'package-lock.json' || MANIFEST.test(path);

/** A manifest without its dependency maps, for "did anything besides dependencies change". */
const manifestWithoutDependencies = text => {
    const manifest = JSON.parse(text);
    for (const field of DEPENDENCY_FIELDS) {
        delete manifest[field];
    }
    return JSON.stringify(manifest);
};

/**
 * The Dependabot decision for manifest-only changes: build when a package the project's build loads
 * changed. Throws when it cannot decide (the caller builds).
 * @param {object} options
 * @param {string} options.project
 * @param {string[]} options.inputs the changed inputs of the project, all manifests
 * @param {(rev: string, path: string) => string} options.show the file at a revision
 * @param {string} options.base
 */
export const dependabotDecision = ({ project, inputs, show, base, head = 'HEAD' }) => {
    if (!inputs.includes('package-lock.json')) {
        throw new Error('a manifest changed without the lockfile');
    }
    for (const path of inputs.filter(path => path !== 'package-lock.json')) {
        if (
            manifestWithoutDependencies(show(base, path)) !==
            manifestWithoutDependencies(show(head, path))
        ) {
            return { build: true, reason: `${path} changed beyond its dependencies` };
        }
    }
    const baseLockfile = JSON.parse(show(base, 'package-lock.json'));
    const headLockfile = JSON.parse(show(head, 'package-lock.json'));
    const relevant = new Set([
        ...relevantPackageNames(project, baseLockfile),
        ...relevantPackageNames(project, headLockfile),
    ]);
    const changed = [...changedPackageNames(baseLockfile, headLockfile)];
    const hits = changed.filter(name => relevant.has(name)).sort();
    if (hits.length > 0) {
        return {
            build: true,
            reason: `Dependabot changed packages the ${project} build loads: ${hits.slice(0, 5).join(', ')}${hits.length > 5 ? ', …' : ''}`,
        };
    }
    return {
        build: false,
        reason: `Dependabot changed only packages the ${project} build does not load (${changed.length})`,
    };
};

// --- The decision ---

const FULL_SHA = /^[0-9a-f]{40}$/u;
const FORCE_MARKER = /\[preview build(?: (app|site))?\]/giu;

/** True when the head commit message asks to build `project`. */
export const hasForceMarker = (project, message) =>
    [...message.matchAll(FORCE_MARKER)].some(
        ([, target]) => target === undefined || target.toLowerCase() === project,
    );

const tryGit = (git, args) => {
    try {
        return { ok: true, stdout: git(args) };
    } catch {
        return { ok: false, stdout: '' };
    }
};

/** The NUL-separated output of `git … -z` as paths, unquoted whatever their characters. */
const splitNul = stdout => stdout.split('\0').filter(Boolean);

/**
 * Decides whether the changes from the merge base of `base` and `head` build `project` on the branch `ref`: the
 * force marker in the head commit message, the changed inputs, and the Dependabot lockfile rule.
 * @param {object} options
 * @param {string} options.project
 * @param {string} options.ref the head branch
 * @param {string} options.base the pull request base SHA
 * @param {string} options.head the pull request head SHA
 * @param {(args: string[]) => string} options.git
 * @returns {{ build: boolean, reason: string }}
 */
export const decideChanges = ({ project, ref, base, head, git }) => {
    const found = tryGit(git, ['merge-base', base, head]);
    const mergeBase = found.stdout.trim();
    if (!found.ok || !FULL_SHA.test(mergeBase)) {
        return { build: true, reason: `cannot decide: no merge base of ${base.slice(0, 7)}` };
    }
    const label = `the merge base ${mergeBase.slice(0, 7)}`;
    const message = tryGit(git, ['log', '-1', '--format=%B', head]);
    if (!message.ok) {
        return { build: true, reason: 'cannot decide: git log of the head failed' };
    }
    if (hasForceMarker(project, message.stdout)) {
        return { build: true, reason: 'the head commit message asks for it ([preview build])' };
    }
    const diff = tryGit(git, ['diff', '--name-only', '-z', '--no-renames', mergeBase, head]);
    if (!diff.ok) {
        return { build: true, reason: `cannot decide: git diff against ${label} failed` };
    }
    const changed = splitNul(diff.stdout);
    const inputs = projectInputs(project, changed);
    if (inputs.length === 0) {
        return {
            build: false,
            reason: `none of the ${changed.length} files changed since ${label} is a ${project} input`,
        };
    }
    if (ref.startsWith('dependabot/') && inputs.every(isManifest)) {
        try {
            return dependabotDecision({
                project,
                inputs,
                base: mergeBase,
                head,
                show: (rev, path) => git(['show', `${rev}:${path}`]),
            });
        } catch (error) {
            return {
                build: true,
                reason: `cannot decide the Dependabot change: ${error instanceof Error ? error.message : 'error'}`,
            };
        }
    }
    return {
        build: true,
        reason: `${inputs.length} ${project} input(s) changed since ${label}, e.g. ${inputs[0]}`,
    };
};

/**
 * Decides whether `project` builds for the event.
 * @param {object} options
 * @param {string} options.project `app` or `site`
 * @param {Record<string, string | undefined>} options.env `EVENT_NAME`, `BASE_SHA`, `HEAD_SHA`, `HEAD_REF`
 * @param {(args: string[]) => string} options.git runs git, returns stdout, throws on failure
 * @returns {{ build: boolean, reason: string }}
 */
export const decide = ({ project, env, git }) => {
    if (!PROJECTS.includes(project)) {
        return { build: true, reason: `unknown project ${String(project)}` };
    }
    const event = env.EVENT_NAME ?? '';
    if (event === 'push') {
        return { build: true, reason: 'a master push always builds both' };
    }
    if (event === 'workflow_dispatch') {
        return { build: true, reason: 'a maintainer dispatch builds both' };
    }
    if (event !== 'pull_request') {
        return { build: true, reason: `cannot decide: unexpected event ${event || '(none)'}` };
    }
    const base = env.BASE_SHA ?? '';
    const head = env.HEAD_SHA ?? '';
    if (!FULL_SHA.test(base) || !FULL_SHA.test(head)) {
        return { build: true, reason: 'cannot decide: the base or head is not a full SHA' };
    }
    return decideChanges({ project, ref: env.HEAD_REF ?? '', base, head, git });
};

/** The scope string of meta.json: `app`, `site`, `app+site`, or `none`. */
export const scopeOf = ({ app, site }) =>
    app && site ? 'app+site' : app ? 'app' : site ? 'site' : 'none';

const GIT_TIMEOUT_MS = 20_000;

/** Runs git and returns stdout. */
export const runGit = args =>
    execFileSync('git', args, {
        encoding: 'utf8',
        timeout: GIT_TIMEOUT_MS,
        killSignal: 'SIGKILL',
        maxBuffer: 256 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    }) ?? '';

/**
 * Prints both decisions and returns the outputs `app`, `site` (`true`/`false`) and `scope`. Writes them to
 * `$GITHUB_OUTPUT` when it is set.
 */
export const main = ({ env = process.env, git = runGit, log, write } = {}) => {
    const print = log ?? (line => process.stdout.write(`${line}\n`));
    const outputs = {};
    for (const project of PROJECTS) {
        let decision;
        try {
            decision = decide({ project, env, git });
        } catch (error) {
            decision = {
                build: true,
                reason: `cannot decide: ${error instanceof Error ? error.message : 'error'}`,
            };
        }
        print(`deploy-scope ${project}: ${decision.build ? 'BUILD' : 'SKIP'} (${decision.reason})`);
        outputs[project] = decision.build;
    }
    const result = {
        app: String(outputs.app),
        site: String(outputs.site),
        scope: scopeOf(outputs),
    };
    const sink =
        write ??
        (env.GITHUB_OUTPUT
            ? text => appendFileSync(String(env.GITHUB_OUTPUT), text)
            : () => undefined);
    sink(
        Object.entries(result)
            .map(([key, value]) => `${key}=${value}\n`)
            .join(''),
    );
    return result;
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    main();
}
