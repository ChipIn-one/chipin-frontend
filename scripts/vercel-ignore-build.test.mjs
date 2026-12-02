import { readdirSync, readFileSync, statSync } from 'node:fs';
import { posix, sep } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, test, vi } from 'vitest';

import {
    changedPackageNames,
    decide,
    decideChanges,
    fetchRemotes,
    hasForceMarker,
    isProjectInput,
    isTestOnly,
    main,
    projectInputs,
    relevantPackageNames,
} from './vercel-ignore-build.mjs';

const HEAD = 'a'.repeat(40);
const PREVIOUS = 'b'.repeat(40);
const MERGE_BASE = 'c'.repeat(40);

const FETCH = ['-c', 'http.lowSpeedLimit=1000', '-c', 'http.lowSpeedTime=10', 'fetch'];
const REPO_URL = 'https://github.com/ChipIn-one/chipin-frontend.git';

const PREVIEW_ENV = {
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'feat/issue-1-x',
    VERCEL_GIT_COMMIT_SHA: HEAD,
    VERCEL_GIT_PREVIOUS_SHA: PREVIOUS,
};

/**
 * A fake git: `known` commits exist in the clone, `changed` is the diff, `messages` the log,
 * `files` maps `<rev>:<path>` to its content; `fetched` commits appear after a fetch.
 */
const fakeGit = ({
    known = [PREVIOUS, MERGE_BASE],
    fetched = [],
    mergeBase = undefined,
    mergeBaseAfterFetch = undefined,
    changed = [],
    messages = 'feat: a change\n',
    files = {},
    failDiff = false,
    masterKnown = false,
    fetchWorksFrom = undefined,
} = {}) => {
    const commits = new Set(known);
    let didFetch = false;
    return vi.fn(raw => {
        // Fetches carry `-c <option>` pairs before the command.
        let args = raw;
        while (args[0] === '-c') args = args.slice(2);
        const [command] = args;
        if (command === 'cat-file') {
            if (commits.has(args[2].replace('^{commit}', ''))) return '';
            throw new Error('missing');
        }
        if (command === 'rev-parse') {
            if (masterKnown) return '';
            throw new Error('unknown ref');
        }
        if (command === 'fetch') {
            if (fetchWorksFrom && !fetchWorksFrom.includes(args[3])) throw new Error('fetch');
            didFetch = true;
            for (const sha of fetched) commits.add(sha);
            return '';
        }
        if (command === 'merge-base') {
            const value = didFetch ? (mergeBaseAfterFetch ?? mergeBase) : mergeBase;
            if (value) return `${value}\n`;
            throw new Error('no merge base');
        }
        if (command === 'diff') {
            if (failDiff) throw new Error('bad object');
            return changed.map(path => `${path}\0`).join('');
        }
        if (command === 'log') return messages;
        if (command === 'show') {
            const content = files[args[1]];
            if (content === undefined) throw new Error(`no ${args[1]}`);
            return content;
        }
        throw new Error(`unexpected git ${args.join(' ')}`);
    });
};

const both = (env, git) => ({
    app: decide({ project: 'app', env, git }),
    site: decide({ project: 'site', env, git }),
});

describe('isProjectInput', () => {
    test.each([
        ['apps/app/src/main.tsx', true, false],
        ['apps/app/vercel.json', true, false],
        ['apps/app/index.html', true, false],
        ['apps/site/src/pages/index.astro', false, true],
        ['apps/site/src/content/legal/en/privacy.md', false, true],
        ['apps/site/vercel.json', false, true],
        ['packages/tokens/tokens.css', true, true],
        ['packages/i18n-content/src/index.ts', true, true],
        ['package.json', true, true],
        ['package-lock.json', true, true],
        ['tsconfig.base.json', true, true],
        ['scripts/vercel-ignore-build.mjs', true, true],
        ['scripts/version-resolver.mjs', true, false],
        ['docs/e2e-tests.md', false, false],
        ['DEPLOYMENT.md', false, false],
        ['.github/workflows/ci.yml', false, false],
        ['scripts/release-notify.mjs', false, false],
        ['apps/app/src/helpers/numbers.test.ts', false, false],
        ['apps/app/src/foo/__tests__/x.ts', false, false],
        ['apps/app/e2e/specs/smoke.spec.ts', false, false],
        ['apps/app/contract-tests/core-api.contract.ts', false, false],
        ['apps/app/playwright.config.ts', false, false],
        ['apps/app/vitest.config.ts', false, false],
        ['apps/app/vitest.contract.config.ts', false, false],
        ['apps/site/test/fixtures/x/src/content/legal/en/privacy.md', false, false],
        ['apps/site/vercel.config.test.ts', false, false],
        ['apps/app/README.md', false, false],
        ['packages/tokens/tokens.test.ts', false, false],
        ['packages/tokens/AGENTS.md', false, false],
        ['apps/app/public/favicon.ico', true, true],
        ['apps/app/public/apple-touch-icon-180x180.png', true, true],
        ['apps/app/public/pwa-512x512.png', true, true],
        ['apps/app/public/README.md', true, false],
        ['apps/site/public/spec.test.txt', false, true],
        ['apps/site/src/content/legal/en/README.md', false, true],
        ['apps/site/src/content/blog/a.spec.md', false, true],
    ])('%s: app %s, site %s', (path, app, site) => {
        expect(isProjectInput('app', path)).toBe(app);
        expect(isProjectInput('site', path)).toBe(site);
    });

    test('the service worker suite files build the app although they are tests', () => {
        expect(isTestOnly('apps/app/e2e/sw.spec.ts')).toBe(true);
        expect(isProjectInput('app', 'apps/app/e2e/sw.spec.ts')).toBe(true);
        expect(isProjectInput('app', 'apps/app/playwright.sw.config.ts')).toBe(true);
        expect(isProjectInput('site', 'apps/app/e2e/sw.spec.ts')).toBe(false);
    });

    test('rejects an unknown project', () => {
        expect(() => isProjectInput('api', 'apps/app/src/main.tsx')).toThrow(/Unknown project/);
    });

    // e2e-sw.yml tests the app Preview of the pull request head: every file its filter names builds
    // the app. Test files under its globbed directories and Dependabot manifest-only changes may not;
    // the resolver's pull request check ends those runs (scripts/e2e-sw-resolve-preview.test.mjs).
    test('every e2e-sw.yml pull_request path is an app input', () => {
        const workflow = parse(readFileSync('.github/workflows/e2e-sw.yml', 'utf8'));
        const paths = workflow.on.pull_request.paths;
        expect(paths.length).toBeGreaterThan(0);
        for (const pattern of paths) {
            const sample = pattern.replace(/\*\*$/u, 'sample/file.ts');
            expect(sample).not.toContain('*');
            expect({ pattern, input: isProjectInput('app', sample) }).toEqual({
                pattern,
                input: true,
            });
        }
    });

    // A build that reads a file outside its project directory through a relative path (an import or
    // `new URL('../…', import.meta.url)`) must list that file as an input.
    test.each([
        ['site', ['apps/site/astro.config.ts', 'apps/site/integrations', 'apps/site/src']],
        [
            'app',
            [
                'apps/app/vite.config.ts',
                'apps/app/pwa.config.ts',
                'apps/app/index.html',
                'apps/app/scripts',
                'apps/app/src',
            ],
        ],
    ])('every file the %s build reads outside its directory is an input', (project, roots) => {
        const files = roots.flatMap(root =>
            statSync(root).isDirectory()
                ? readdirSync(root, { recursive: true, encoding: 'utf8' }).map(name =>
                      posix.join(root, name.split(sep).join('/')),
                  )
                : [root],
        );
        const sources = files.filter(
            file =>
                /\.(?:[cm]?[jt]sx?|astro|html)$/u.test(file) &&
                !isTestOnly(file) &&
                !file.startsWith('apps/app/src/test/') &&
                statSync(file).isFile(),
        );
        expect(sources.length).toBeGreaterThan(10);
        const outside = new Set();
        for (const file of sources) {
            for (const [, relative] of readFileSync(file, 'utf8').matchAll(
                /['"`]((?:\.\.\/)+[^'"`\s*]+)['"`]/gu,
            )) {
                const target = posix.normalize(posix.join(posix.dirname(file), relative));
                if (
                    !`${target}/`.startsWith(`apps/${project}/`) &&
                    !target.includes('node_modules/')
                ) {
                    outside.add(target);
                }
            }
        }
        expect(outside.size).toBeGreaterThan(0);
        for (const target of outside) {
            expect({ target, input: isProjectInput(project, target) }).toEqual({
                target,
                input: true,
            });
        }
    });

    test('the vercel.json of each project runs this script for its project', () => {
        for (const project of ['app', 'site']) {
            const config = JSON.parse(readFileSync(`apps/${project}/vercel.json`, 'utf8'));
            expect(config.ignoreCommand).toBe(
                `node ../../scripts/vercel-ignore-build.mjs ${project}`,
            );
        }
    });

    test('the script imports only Node built-ins (it runs before the install)', () => {
        const imports = [
            ...readFileSync('scripts/vercel-ignore-build.mjs', 'utf8').matchAll(
                /^import .* from '([^']+)';$/gmu,
            ),
        ].map(([, from]) => from);
        expect(imports.length).toBeGreaterThan(0);
        expect(imports.every(from => from.startsWith('node:'))).toBe(true);
    });
});

describe('decide', () => {
    test('an app-only change builds the app and skips the site', () => {
        const git = fakeGit({ changed: ['apps/app/src/main.tsx', 'docs/x.md'] });
        const result = both(PREVIEW_ENV, git);
        expect(result.app.build).toBe(true);
        expect(result.site.build).toBe(false);
        expect(git).toHaveBeenCalledWith([
            'diff',
            '--name-only',
            '-z',
            '--no-renames',
            PREVIOUS,
            'HEAD',
        ]);
    });

    test('a site-only change builds the site and skips the app', () => {
        const git = fakeGit({ changed: ['apps/site/src/pages/index.astro'] });
        expect(both(PREVIEW_ENV, git)).toMatchObject({
            app: { build: false },
            site: { build: true },
        });
    });

    test('a shared package change builds both', () => {
        const git = fakeGit({ changed: ['packages/tokens/tokens.css'] });
        expect(both(PREVIEW_ENV, git)).toMatchObject({
            app: { build: true },
            site: { build: true },
        });
    });

    test('a docs, CI and test-only change skips both', () => {
        const git = fakeGit({
            changed: [
                'docs/e2e-tests.md',
                '.github/workflows/ci.yml',
                'apps/app/src/a.test.ts',
                'apps/app/e2e/specs/smoke.spec.ts',
                'apps/site/integrations/seoGuard.test.ts',
                'scripts/release-notify.mjs',
            ],
        });
        const result = both(PREVIEW_ENV, git);
        expect(result).toMatchObject({ app: { build: false }, site: { build: false } });
        expect(result.app.reason).toMatch(/none of the 6 files/);
    });

    test.each([
        ['production', { ...PREVIEW_ENV, VERCEL_ENV: 'production' }],
        ['master', { ...PREVIEW_ENV, VERCEL_GIT_COMMIT_REF: 'master' }],
    ])('%s always builds without asking git', (_, env) => {
        const git = fakeGit({ changed: ['docs/x.md'] });
        expect(both(env, git)).toMatchObject({ app: { build: true }, site: { build: true } });
        expect(git).not.toHaveBeenCalled();
    });

    test('an unknown project or a missing branch builds', () => {
        const git = fakeGit();
        expect(decide({ project: 'api', env: PREVIEW_ENV, git }).build).toBe(true);
        expect(
            decide({ project: 'app', env: { ...PREVIEW_ENV, VERCEL_GIT_COMMIT_REF: '' }, git })
                .build,
        ).toBe(true);
    });

    test('a redeploy of the already deployed commit builds', () => {
        const env = { ...PREVIEW_ENV, VERCEL_GIT_PREVIOUS_SHA: HEAD };
        expect(decide({ project: 'app', env, git: fakeGit() })).toMatchObject({
            build: true,
            reason: expect.stringMatching(/redeploy/),
        });
    });

    test('without a previous SHA it compares with the merge base with master', () => {
        const env = { ...PREVIEW_ENV, VERCEL_GIT_PREVIOUS_SHA: '' };
        const git = fakeGit({ mergeBase: MERGE_BASE, changed: ['docs/x.md'] });
        expect(decide({ project: 'app', env, git }).build).toBe(false);
        expect(git).toHaveBeenCalledWith([
            'diff',
            '--name-only',
            '-z',
            '--no-renames',
            MERGE_BASE,
            'HEAD',
        ]);
    });

    test('fetches master when the merge base is not in the shallow clone', () => {
        const env = { ...PREVIEW_ENV, VERCEL_GIT_PREVIOUS_SHA: undefined };
        const git = fakeGit({ mergeBaseAfterFetch: MERGE_BASE, changed: ['docs/x.md'] });
        expect(decide({ project: 'site', env, git }).build).toBe(false);
        expect(git).toHaveBeenCalledWith([
            ...FETCH,
            '--no-tags',
            '--depth=200',
            'origin',
            '+refs/heads/master:refs/remotes/origin/master',
            '+refs/heads/feat/issue-1-x:refs/remotes/origin/feat/issue-1-x',
        ]);
    });

    test('builds without a previous SHA and without a merge base', () => {
        const env = { ...PREVIEW_ENV, VERCEL_GIT_PREVIOUS_SHA: '' };
        const git = fakeGit({ changed: ['docs/x.md'] });
        expect(decide({ project: 'app', env, git })).toMatchObject({
            build: true,
            reason: expect.stringMatching(/no merge base/),
        });
    });

    test('fetches a previous SHA missing from the clone and builds when it stays missing', () => {
        const git = fakeGit({ known: [], changed: ['docs/x.md'] });
        expect(decide({ project: 'app', env: PREVIEW_ENV, git })).toMatchObject({
            build: true,
            reason: expect.stringMatching(/not in the clone/),
        });
        expect(git).toHaveBeenCalledWith([...FETCH, '--no-tags', '--depth=1', 'origin', PREVIOUS]);

        const fetched = fakeGit({ known: [], fetched: [PREVIOUS], changed: ['docs/x.md'] });
        expect(decide({ project: 'app', env: PREVIEW_ENV, git: fetched }).build).toBe(false);
    });

    test('falls back to the public GitHub URL when origin cannot fetch', () => {
        const env = {
            ...PREVIEW_ENV,
            VERCEL_GIT_REPO_OWNER: 'ChipIn-one',
            VERCEL_GIT_REPO_SLUG: 'chipin-frontend',
        };
        const git = fakeGit({
            known: [],
            fetched: [PREVIOUS],
            fetchWorksFrom: [REPO_URL],
            changed: ['docs/x.md'],
        });
        expect(decide({ project: 'app', env, git }).build).toBe(false);
        expect(git).toHaveBeenCalledWith([...FETCH, '--no-tags', '--depth=1', REPO_URL, PREVIOUS]);

        const mergeBase = fakeGit({
            mergeBaseAfterFetch: MERGE_BASE,
            fetchWorksFrom: [REPO_URL],
            changed: ['docs/x.md'],
        });
        expect(
            decide({
                project: 'site',
                env: { ...env, VERCEL_GIT_PREVIOUS_SHA: '' },
                git: mergeBase,
            }).build,
        ).toBe(false);
        expect(mergeBase).toHaveBeenCalledWith(expect.arrayContaining([REPO_URL]));
    });

    test.each([
        [{ VERCEL_GIT_REPO_OWNER: 'ChipIn-one', VERCEL_GIT_REPO_SLUG: 'x y' }],
        [{ VERCEL_GIT_REPO_OWNER: '../evil', VERCEL_GIT_REPO_SLUG: 'chipin-frontend' }],
        [{ VERCEL_GIT_REPO_OWNER: '', VERCEL_GIT_REPO_SLUG: 'chipin-frontend' }],
    ])('uses only origin when the repository variables are not plain names: %j', vars => {
        expect(fetchRemotes(vars)).toEqual(['origin']);
    });

    test('reads NUL-separated names, so a non-ASCII path is not quoted', () => {
        const git = fakeGit({ changed: ['apps/site/src/content/legal/ru/политика.md'] });
        expect(both(PREVIEW_ENV, git)).toMatchObject({
            app: { build: false },
            site: { build: true },
        });
    });

    test('skips commits already on master when looking for the marker', () => {
        const git = fakeGit({ changed: ['docs/x.md'], masterKnown: true });
        decide({ project: 'app', env: PREVIEW_ENV, git });
        expect(git).toHaveBeenCalledWith([
            'log',
            '--format=%B',
            `${PREVIOUS}..HEAD`,
            '--not',
            'origin/master',
        ]);
    });

    test('decideChanges compares any two commits', () => {
        const git = fakeGit({ changed: ['apps/app/src/app/pwa/sw.test.ts'] });
        expect(
            decideChanges({ project: 'app', ref: 'feat/x', base: MERGE_BASE, head: HEAD, git }),
        ).toMatchObject({ build: false });
        expect(git).toHaveBeenCalledWith([
            'diff',
            '--name-only',
            '-z',
            '--no-renames',
            MERGE_BASE,
            HEAD,
        ]);
    });

    test('builds on a malformed previous SHA or a failing diff', () => {
        expect(
            decide({
                project: 'app',
                env: { ...PREVIEW_ENV, VERCEL_GIT_PREVIOUS_SHA: 'main' },
                git: fakeGit(),
            }).build,
        ).toBe(true);
        expect(
            decide({ project: 'app', env: PREVIEW_ENV, git: fakeGit({ failDiff: true }) }).build,
        ).toBe(true);
    });

    test('a [vercel build] marker in the range forces the build', () => {
        const all = fakeGit({ changed: [], messages: 'chore: rebuild\n\n[vercel build]\n' });
        expect(both(PREVIEW_ENV, all)).toMatchObject({
            app: { build: true },
            site: { build: true },
        });
        expect(all).toHaveBeenCalledWith(['log', '--format=%B', `${PREVIOUS}..HEAD`]);

        const appOnly = fakeGit({ changed: ['docs/x.md'], messages: 'docs: x [vercel build app]' });
        expect(both(PREVIEW_ENV, appOnly)).toMatchObject({
            app: { build: true },
            site: { build: false },
        });
    });

    test('reads the marker only in the form documented', () => {
        expect(hasForceMarker('site', '[Vercel Build Site]')).toBe(true);
        expect(hasForceMarker('site', '[vercel build app]')).toBe(false);
        expect(hasForceMarker('app', 'vercel build')).toBe(false);
        expect(hasForceMarker('app', '[vercel skip]')).toBe(false);
    });
});

// --- Dependabot ---

const workspace = (dependencies, devDependencies = {}) => ({ dependencies, devDependencies });
const installed = (version, dependencies = {}, extra = {}) => ({
    version,
    resolved: `https://registry.npmjs.org/x/-/x-${version}.tgz`,
    integrity: `sha512-${version}`,
    dependencies,
    ...extra,
});

const lockfile = (overrides = {}) => ({
    lockfileVersion: 3,
    packages: {
        '': { name: 'chipin-frontend', devDependencies: { eslint: '^10.0.0', vitest: '^5.0.0' } },
        'apps/app': workspace(
            { react: '^19.0.0', '@chipin/tokens': '*' },
            { vite: '^8.0.0', vitest: '^5.0.0', msw: '2.0.0', '@types/react': '^19.0.0' },
        ),
        'apps/site': workspace(
            { astro: '7.0.0', '@chipin/tokens': '*' },
            { '@astrojs/check': '0.9.0' },
        ),
        'packages/tokens': {
            name: '@chipin/tokens',
            peerDependencies: { '@radix-ui/themes': '^3' },
        },
        'node_modules/@chipin/tokens': { resolved: 'packages/tokens', link: true },
        'node_modules/react': installed('19.0.0'),
        'node_modules/vite': installed('8.0.0', { rolldown: '^1.0.0' }),
        'node_modules/rolldown': installed('1.0.0'),
        'node_modules/astro': installed('7.0.0', { shiki: '^3.0.0' }),
        'node_modules/shiki': installed('3.0.0'),
        'node_modules/@radix-ui/themes': installed('3.3.0'),
        'node_modules/vitest': installed('5.0.0', { tinypool: '^1.0.0' }),
        'node_modules/tinypool': installed('1.0.0'),
        'node_modules/msw': installed('2.0.0'),
        'node_modules/@types/react': installed('19.0.0'),
        'node_modules/eslint': installed('10.0.0'),
        'node_modules/@astrojs/check': installed('0.9.0'),
        ...overrides,
    },
});

const ROOT_MANIFEST = JSON.stringify({ name: 'chipin-frontend', scripts: { build: 'x' } });

const dependabot = ({ base = lockfile(), head, changed, files = {} }) => {
    const env = { ...PREVIEW_ENV, VERCEL_GIT_COMMIT_REF: 'dependabot/npm_and_yarn/x-1.0.1' };
    const git = fakeGit({
        changed,
        files: {
            [`${PREVIOUS}:package-lock.json`]: JSON.stringify(base),
            'HEAD:package-lock.json': JSON.stringify(head),
            [`${PREVIOUS}:package.json`]: ROOT_MANIFEST,
            'HEAD:package.json': ROOT_MANIFEST,
            ...files,
        },
    });
    return both(env, git);
};

describe('Dependabot branches', () => {
    test('a runtime dependency bump builds only the project that loads it', () => {
        const result = dependabot({
            changed: ['package-lock.json', 'apps/app/package.json'],
            head: lockfile({ 'node_modules/rolldown': installed('1.0.1') }),
            files: {
                [`${PREVIOUS}:apps/app/package.json`]: JSON.stringify({ name: '@chipin/app' }),
                'HEAD:apps/app/package.json': JSON.stringify({ name: '@chipin/app' }),
            },
        });
        expect(result.app).toMatchObject({
            build: true,
            reason: expect.stringMatching(/rolldown/),
        });
        expect(result.site.build).toBe(false);
    });

    test('a site runtime dependency bump builds only the site', () => {
        const result = dependabot({
            changed: ['package-lock.json'],
            head: lockfile({ 'node_modules/shiki': installed('3.0.1') }),
        });
        expect(result).toMatchObject({ app: { build: false }, site: { build: true } });
    });

    test('a dependency of a shared package (through its link) builds both', () => {
        const result = dependabot({
            changed: ['package-lock.json'],
            head: lockfile({ 'node_modules/@radix-ui/themes': installed('3.3.1') }),
        });
        expect(result).toMatchObject({ app: { build: true }, site: { build: true } });
    });

    test('a test-tool-only bump skips both', () => {
        const result = dependabot({
            changed: ['package-lock.json', 'package.json'],
            head: lockfile({
                '': {
                    name: 'chipin-frontend',
                    devDependencies: { eslint: '^10.1.0', vitest: '^5.0.0' },
                },
                'node_modules/eslint': installed('10.1.0'),
                'node_modules/tinypool': installed('1.0.1'),
                'node_modules/msw': installed('2.0.1'),
                'node_modules/@types/react': installed('19.0.1'),
                'node_modules/@astrojs/check': installed('0.9.1'),
            }),
        });
        expect(result).toMatchObject({ app: { build: false }, site: { build: false } });
    });

    test('an unreadable lockfile builds', () => {
        const env = { ...PREVIEW_ENV, VERCEL_GIT_COMMIT_REF: 'dependabot/npm_and_yarn/x' };
        const git = fakeGit({
            changed: ['package-lock.json'],
            files: {
                [`${PREVIOUS}:package-lock.json`]: '{ not json',
                'HEAD:package-lock.json': JSON.stringify(lockfile()),
            },
        });
        expect(both(env, git)).toMatchObject({ app: { build: true }, site: { build: true } });
    });

    test('a manifest change beyond dependencies builds', () => {
        const result = dependabot({
            changed: ['package-lock.json', 'package.json'],
            head: lockfile(),
            files: {
                'HEAD:package.json': JSON.stringify({ name: 'chipin-frontend', scripts: {} }),
            },
        });
        expect(result).toMatchObject({ app: { build: true }, site: { build: true } });
    });

    test('a Dependabot change to other inputs follows the normal rule', () => {
        const result = dependabot({
            changed: ['package-lock.json', 'apps/app/src/main.tsx'],
            head: lockfile(),
        });
        expect(result).toMatchObject({ app: { build: true }, site: { build: false } });
    });

    test('changedPackageNames sees added, removed and changed entries and workspace ranges', () => {
        const base = lockfile();
        const head = lockfile({
            'node_modules/react': installed('19.0.1'),
            'node_modules/new-one': installed('1.0.0'),
            'node_modules/msw': undefined,
        });
        delete head.packages['node_modules/msw'];
        head.packages['apps/site'] = workspace({ astro: '7.0.1', '@chipin/tokens': '*' }, {});
        expect([...changedPackageNames(base, head)].sort()).toEqual([
            '@astrojs/check',
            'astro',
            'msw',
            'new-one',
            'react',
        ]);
        expect(() => changedPackageNames({}, head)).toThrow(/packages map/);
    });

    test('relevantPackageNames follows dependencies and links and leaves out test tools', () => {
        const app = relevantPackageNames('app', lockfile());
        expect([...app].sort()).toEqual([
            '@chipin/tokens',
            '@radix-ui/themes',
            'react',
            'rolldown',
            'vite',
        ]);
        expect(relevantPackageNames('site', lockfile()).has('@astrojs/check')).toBe(false);
    });

    test('the real lockfile has both workspaces and their build tools', () => {
        const real = JSON.parse(readFileSync('package-lock.json', 'utf8'));
        const app = relevantPackageNames('app', real);
        const site = relevantPackageNames('site', real);
        expect(app.has('vite')).toBe(true);
        expect(app.has('@radix-ui/themes')).toBe(true);
        expect(app.has('@playwright/test')).toBe(false);
        expect(site.has('astro')).toBe(true);
        expect(site.has('parse5')).toBe(true);
        for (const tool of ['vitest', 'jsdom', 'msw', 'eslint', '@astrojs/check']) {
            expect({ tool, app: app.has(tool), site: site.has(tool) }).toEqual({
                tool,
                app: false,
                site: false,
            });
        }
    });
});

describe('main', () => {
    test('prints the decision and exits 1 to build, 0 to skip', () => {
        const log = vi.fn();
        const skip = main({
            argv: ['node', 'script', 'site'],
            env: PREVIEW_ENV,
            git: fakeGit({ changed: ['apps/app/src/main.tsx'] }),
            log,
        });
        expect(skip).toBe(0);
        expect(log).toHaveBeenCalledWith(
            expect.stringMatching(/^vercel-ignore-build site: SKIP \(/),
        );
        const build = main({
            argv: ['node', 'script', 'app'],
            env: PREVIEW_ENV,
            git: fakeGit({ changed: ['apps/app/src/main.tsx'] }),
            log,
        });
        expect(build).toBe(1);
    });

    test('builds when the decision throws', () => {
        const log = vi.fn();
        const git = () => {
            throw new Error('boom');
        };
        // git errors are caught inside decide; a broken env object reaches main's guard.
        const env = new Proxy(
            {},
            {
                get: () => {
                    throw new Error('env');
                },
            },
        );
        expect(main({ argv: ['node', 's', 'app'], env, git, log })).toBe(1);
        expect(main({ argv: ['node', 's', 'app'], env: PREVIEW_ENV, git, log })).toBe(1);
    });
});

test('projectInputs keeps the order of the diff', () => {
    expect(projectInputs('site', ['docs/a.md', 'apps/site/a.ts', 'package.json'])).toEqual([
        'apps/site/a.ts',
        'package.json',
    ]);
});
