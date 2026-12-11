import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, test, vi } from 'vitest';

import {
    decide,
    hasForceMarker,
    isProjectInput,
    main,
    relevantPackageNames,
    scopeOf,
} from './deploy-scope.mjs';
import * as vercel from './vercel-ignore-build.mjs';

const BASE = 'b'.repeat(40);
const HEAD = 'a'.repeat(40);
const MERGE_BASE = 'c'.repeat(40);

const PR_ENV = { EVENT_NAME: 'pull_request', BASE_SHA: BASE, HEAD_SHA: HEAD, HEAD_REF: 'feat/x' };

/** A fake git: `changed` is the diff, `message` the head commit message, `files` maps `<rev>:<path>`. */
const fakeGit = ({
    changed = [],
    message = 'feat: x\n',
    mergeBase = MERGE_BASE,
    files = {},
} = {}) =>
    vi.fn(args => {
        const [command] = args;
        if (command === 'merge-base') {
            if (mergeBase) return `${mergeBase}\n`;
            throw new Error('no merge base');
        }
        if (command === 'log') return message;
        if (command === 'diff') return changed.map(path => `${path}\0`).join('');
        if (command === 'show') {
            const content = files[args[1]];
            if (content === undefined) throw new Error(`no ${args[1]}`);
            return content;
        }
        throw new Error(`unexpected git ${args.join(' ')}`);
    });

const both = (env, git) => ({
    app: decide({ project: 'app', env, git }).build,
    site: decide({ project: 'site', env, git }).build,
});

describe('inputs', () => {
    test.each([
        ['apps/app/src/main.tsx', true, false],
        ['apps/app/wrangler.jsonc', true, false],
        ['apps/app/cloudflare/worker.ts', true, false],
        ['apps/site/wrangler.jsonc', false, true],
        ['apps/site/cloudflare/worker.ts', false, true],
        ['packages/tokens/tokens.css', true, true],
        ['package-lock.json', true, true],
        ['scripts/deploy-scope.mjs', true, true],
        ['scripts/workers-artifact.mjs', true, true],
        ['.github/workflows/workers-preview.yml', true, true],
        ['.github/workflows/workers-preview-deploy.yml', false, false],
        ['scripts/version-resolver.mjs', true, false],
        ['apps/app/public/favicon.ico', true, true],
        ['apps/app/src/a.test.ts', false, false],
        ['docs/x.md', false, false],
    ])('%s: app %s, site %s', (path, app, site) => {
        expect(isProjectInput('app', path)).toBe(app);
        expect(isProjectInput('site', path)).toBe(site);
    });

    test('the input rules equal the Vercel rule except for the scripts and workflow named here', () => {
        const own = new Set([
            'scripts/deploy-scope.mjs',
            'scripts/workers-artifact.mjs',
            '.github/workflows/workers-preview.yml',
            'scripts/vercel-ignore-build.mjs',
        ]);
        for (const path of [
            'apps/app/index.html',
            'apps/site/src/pages/index.astro',
            'apps/site/src/content/legal/en/README.md',
            'apps/app/e2e/sw.spec.ts',
            'apps/app/e2e/specs/smoke.spec.ts',
            'apps/site/test/a.ts',
            'tsconfig.base.json',
            'scripts/release-notify.mjs',
        ]) {
            for (const project of ['app', 'site']) {
                if (!own.has(path)) {
                    expect(isProjectInput(project, path)).toBe(
                        vercel.isProjectInput(project, path),
                    );
                }
            }
        }
    });

    // e2e-sw.yml tests the app preview of the pull request: every file its filter names builds the app.
    test('every e2e-sw.yml pull_request path is an app input', () => {
        const workflow = parse(readFileSync('.github/workflows/e2e-sw.yml', 'utf8'));
        for (const pattern of workflow.on.pull_request.paths) {
            const sample = pattern.replace(/\*\*$/u, 'sample/file.ts');
            expect({ pattern, input: isProjectInput('app', sample) }).toEqual({
                pattern,
                input: true,
            });
        }
    });

    test('the script imports only Node built-ins', () => {
        const imports = [
            ...readFileSync('scripts/deploy-scope.mjs', 'utf8').matchAll(
                /^import .* from '([^']+)';$/gmu,
            ),
        ].map(([, from]) => from);
        expect(imports.every(from => from.startsWith('node:'))).toBe(true);
    });

    test('the real lockfile has both workspaces', () => {
        const real = JSON.parse(readFileSync('package-lock.json', 'utf8'));
        expect(relevantPackageNames('app', real).has('vite')).toBe(true);
        expect(relevantPackageNames('site', real).has('astro')).toBe(true);
    });
});

describe('decide', () => {
    test.each([
        ['push', { EVENT_NAME: 'push' }],
        ['workflow_dispatch', { EVENT_NAME: 'workflow_dispatch' }],
    ])('%s builds both without asking git', (_, env) => {
        const git = fakeGit();
        expect(both(env, git)).toEqual({ app: true, site: true });
        expect(git).not.toHaveBeenCalled();
    });

    test('a pull request diffs from the merge base of its base SHA to its head', () => {
        const git = fakeGit({ changed: ['apps/app/src/main.tsx', 'docs/x.md'] });
        expect(both(PR_ENV, git)).toEqual({ app: true, site: false });
        expect(git).toHaveBeenCalledWith(['merge-base', BASE, HEAD]);
        expect(git).toHaveBeenCalledWith([
            'diff',
            '--name-only',
            '-z',
            '--no-renames',
            MERGE_BASE,
            HEAD,
        ]);
    });

    test('a docs and test-only pull request builds nothing', () => {
        const git = fakeGit({ changed: ['docs/x.md', 'apps/site/src/a.test.ts'] });
        expect(both(PR_ENV, git)).toEqual({ app: false, site: false });
    });

    test('the head commit message forces the build', () => {
        const all = fakeGit({ changed: ['docs/x.md'], message: 'chore: x\n\n[preview build]\n' });
        expect(both(PR_ENV, all)).toEqual({ app: true, site: true });
        expect(all).toHaveBeenCalledWith(['log', '-1', '--format=%B', HEAD]);
        const site = fakeGit({ changed: ['docs/x.md'], message: 'x [Preview Build Site]' });
        expect(both(PR_ENV, site)).toEqual({ app: false, site: true });
        expect(hasForceMarker('app', '[vercel build app]')).toBe(false);
    });

    test.each([
        ['no merge base', { ...PR_ENV }, { mergeBase: '' }],
        ['a malformed head', { ...PR_ENV, HEAD_SHA: 'main' }, {}],
        ['an unknown event', { EVENT_NAME: 'schedule' }, {}],
    ])('builds when undecidable: %s', (_, env, git) => {
        expect(both(env, fakeGit({ changed: ['docs/x.md'], ...git }))).toEqual({
            app: true,
            site: true,
        });
    });

    test('a Dependabot manifest-only change builds only the project that loads the package', () => {
        const lock = version => ({
            lockfileVersion: 3,
            packages: {
                '': { name: 'chipin-frontend' },
                'apps/app': { dependencies: { react: '^19' } },
                'apps/site': { dependencies: { astro: '7.0.0' } },
                'node_modules/react': { version },
                'node_modules/astro': { version: '7.0.0' },
            },
        });
        const git = fakeGit({
            changed: ['package-lock.json'],
            files: {
                [`${MERGE_BASE}:package-lock.json`]: JSON.stringify(lock('19.0.0')),
                [`${HEAD}:package-lock.json`]: JSON.stringify(lock('19.0.1')),
            },
        });
        expect(both({ ...PR_ENV, HEAD_REF: 'dependabot/npm_and_yarn/react' }, git)).toEqual({
            app: true,
            site: false,
        });
    });
});

describe('main', () => {
    test('writes app, site and scope', () => {
        const write = vi.fn();
        const result = main({
            env: PR_ENV,
            git: fakeGit({ changed: ['apps/site/src/pages/index.astro'] }),
            log: vi.fn(),
            write,
        });
        expect(result).toEqual({ app: 'false', site: 'true', scope: 'site' });
        expect(write).toHaveBeenCalledWith('app=false\nsite=true\nscope=site\n');
    });

    test('scopeOf', () => {
        expect(scopeOf({ app: true, site: true })).toBe('app+site');
        expect(scopeOf({ app: false, site: false })).toBe('none');
    });
});
