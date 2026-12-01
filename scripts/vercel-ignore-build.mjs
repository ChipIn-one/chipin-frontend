import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// The Ignored Build Step of both Vercel projects (chipin-frontend#1114, DEPLOYMENT.md "Preview builds
// only for changed projects"): `apps/app/vercel.json` and `apps/site/vercel.json` run
// `node ../../scripts/vercel-ignore-build.mjs <app|site>` from their Root Directory before the
// install, so this file uses only Node built-ins and git. Exit 0 skips the build, exit 1 builds it.
//
// - Production (`VERCEL_ENV=production`, Promote and the tagged redeploy) and `master` always build.
// - Otherwise the commit is compared with `VERCEL_GIT_PREVIOUS_SHA` (the last successful deployment of
//   the project on this branch), or on a branch's first deployment with its merge base with `master`.
//   The project builds when a changed file is one of its inputs (`isProjectInput`).
// - A commit message in the compared range with `[vercel build]` or `[vercel build <project>]` forces
//   the build (an empty commit works).
// - A Dependabot branch that changes only the package manifests builds only when a package in the
//   project's runtime dependency tree changed in the lockfile.
// - Anything undecidable (no base, a commit missing from the shallow clone, a git error, an unreadable
//   lockfile) builds.
// scripts/e2e-sw-resolve-preview.mjs uses `isProjectInput('app', …)` to find an equivalent Preview
// when the pull request head was skipped.

export const PROJECTS = Object.freeze(['app', 'site']);

const PROJECT_DIRS = Object.freeze({ app: 'apps/app/', site: 'apps/site/' });

/** Root files that every build reads: the install (manifest, lockfile), tsconfig and this rule. */
const SHARED_ROOT_INPUTS = Object.freeze([
    'package.json',
    'package-lock.json',
    'tsconfig.base.json',
    'scripts/vercel-ignore-build.mjs',
]);

/**
 * Inputs outside the project directory, or test files that still build the app. `vite.config.ts`
 * imports `scripts/version-resolver.mjs`. The e2e-sw.yml `pull_request.paths` filter tests the app
 * Preview of the pull request, so every path it lists builds the app
 * (scripts/vercel-ignore-build.test.mjs fails when the two lists drift).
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
    ]),
    site: Object.freeze([]),
});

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
    TEST_ONLY_DIRS.some(dir => path.startsWith(dir)) ||
    path.split('/').includes('__tests__') ||
    TEST_ONLY_BASENAME.test(basename(path)) ||
    DOC_BASENAMES.has(basename(path));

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

/** Dependencies that only test, type-check or generate files; `vercel-build` never loads them. */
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
export const dependabotDecision = ({ project, inputs, show, base }) => {
    if (!inputs.includes('package-lock.json')) {
        throw new Error('a manifest changed without the lockfile');
    }
    for (const path of inputs.filter(path => path !== 'package-lock.json')) {
        if (
            manifestWithoutDependencies(show(base, path)) !==
            manifestWithoutDependencies(show('HEAD', path))
        ) {
            return { build: true, reason: `${path} changed beyond its dependencies` };
        }
    }
    const baseLockfile = JSON.parse(show(base, 'package-lock.json'));
    const headLockfile = JSON.parse(show('HEAD', 'package-lock.json'));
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
const FORCE_MARKER = /\[vercel build(?: (app|site))?\]/giu;
const FETCH_DEPTH = 200;

/** True when a commit message in the range asks to build `project`. */
export const hasForceMarker = (project, messages) =>
    [...messages.matchAll(FORCE_MARKER)].some(
        ([, target]) => target === undefined || target.toLowerCase() === project,
    );

const tryGit = (git, args) => {
    try {
        return { ok: true, stdout: git(args) };
    } catch {
        return { ok: false, stdout: '' };
    }
};

const hasCommit = (git, sha) => tryGit(git, ['cat-file', '-e', `${sha}^{commit}`]).ok;

/** The base commit to compare with, or a reason why there is none. */
const resolveBase = ({ env, git }) => {
    const previous = env.VERCEL_GIT_PREVIOUS_SHA?.trim() ?? '';
    if (previous) {
        if (!FULL_SHA.test(previous)) {
            return { reason: 'VERCEL_GIT_PREVIOUS_SHA is not a full SHA' };
        }
        if (previous === env.VERCEL_GIT_COMMIT_SHA) {
            return { reason: 'the commit is already deployed on this branch (a redeploy)' };
        }
        if (!hasCommit(git, previous)) {
            // A tree is enough for the diff, so one commit without history will do.
            tryGit(git, ['fetch', '--no-tags', '--depth=1', 'origin', previous]);
        }
        if (!hasCommit(git, previous)) {
            return { reason: `the previous deployment ${previous} is not in the clone` };
        }
        return { base: previous, label: `the previous deployment ${previous.slice(0, 7)}` };
    }
    const mergeBase = () => tryGit(git, ['merge-base', 'HEAD', 'origin/master']);
    let found = mergeBase();
    if (!found.ok) {
        const ref = env.VERCEL_GIT_COMMIT_REF;
        tryGit(git, [
            'fetch',
            '--no-tags',
            `--depth=${FETCH_DEPTH}`,
            'origin',
            '+refs/heads/master:refs/remotes/origin/master',
            ...(ref ? [`+refs/heads/${ref}:refs/remotes/origin/${ref}`] : []),
        ]);
        found = mergeBase();
    }
    const base = found.stdout.trim();
    if (!found.ok || !FULL_SHA.test(base)) {
        return { reason: 'no previous deployment and no merge base with master' };
    }
    return { base, label: `the merge base with master ${base.slice(0, 7)}` };
};

/**
 * Decides whether `project` builds this deployment.
 * @param {object} options
 * @param {string} options.project `app` or `site`
 * @param {Record<string, string | undefined>} options.env Vercel's system variables
 * @param {(args: string[]) => string} options.git runs git, returns stdout, throws on failure
 * @returns {{ build: boolean, reason: string }}
 */
export const decide = ({ project, env, git }) => {
    if (!PROJECTS.includes(project)) {
        return { build: true, reason: `unknown project ${String(project)}` };
    }
    if (env.VERCEL_ENV === 'production') {
        return { build: true, reason: 'production deployment' };
    }
    const ref = env.VERCEL_GIT_COMMIT_REF ?? '';
    if (ref === 'master') {
        return { build: true, reason: 'master always builds' };
    }
    if (!ref) {
        return { build: true, reason: 'VERCEL_GIT_COMMIT_REF is not set' };
    }
    const { base, label, reason } = resolveBase({ env, git });
    if (!base) {
        return { build: true, reason: `cannot decide: ${reason}` };
    }
    const diff = tryGit(git, ['diff', '--name-only', '--no-renames', base, 'HEAD']);
    if (!diff.ok) {
        return { build: true, reason: `cannot decide: git diff against ${label} failed` };
    }
    const log = tryGit(git, ['log', '--format=%B', `${base}..HEAD`]);
    if (!log.ok) {
        return { build: true, reason: `cannot decide: git log since ${label} failed` };
    }
    if (hasForceMarker(project, log.stdout)) {
        return { build: true, reason: 'a commit message asks for it ([vercel build])' };
    }
    const changed = diff.stdout.split('\n').filter(Boolean);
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
                base,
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

const GIT_TIMEOUT_MS = 20_000;

const runGit = args =>
    execFileSync('git', args, {
        encoding: 'utf8',
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: 256 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });

/** Prints the decision and returns the exit code: 0 skips the build, 1 builds. */
export const main = ({ argv = process.argv, env = process.env, git = runGit, log } = {}) => {
    const project = argv[2];
    let decision;
    try {
        decision = decide({ project, env, git });
    } catch (error) {
        decision = {
            build: true,
            reason: `cannot decide: ${error instanceof Error ? error.message : 'error'}`,
        };
    }
    (log ?? (line => process.stdout.write(`${line}\n`)))(
        `vercel-ignore-build ${String(project)}: ${decision.build ? 'BUILD' : 'SKIP'} (${decision.reason})`,
    );
    return decision.build ? 1 : 0;
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    process.exitCode = main();
}
