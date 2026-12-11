import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, test } from 'vitest';

import { DISPATCH_TITLE } from './workers-preview-deploy.mjs';

// chipin-frontend#1215, docs/architecture/workers-release-flow.md §3 (NS7), §4 (D6, cache rule) and §5.1.

const WORKFLOWS = '.github/workflows';
const workflowFiles = readdirSync(WORKFLOWS).filter(name => /\.ya?ml$/u.test(name));
const read = name => readFileSync(join(WORKFLOWS, name), 'utf8');
const load = name => parse(read(name));

const build = load('workers-preview.yml');
const deploy = load('workers-preview-deploy.yml');
const pin = load('workers-preview-pin.yml');
const WORKERS_FILES = {
    'workers-preview.yml': build,
    'workers-preview-deploy.yml': deploy,
    'workers-preview-pin.yml': pin,
};

const steps = workflow => Object.values(workflow.jobs).flatMap(job => job.steps ?? []);

/**
 * Every `wrangler` invocation token: the word `wrangler` (not `.wrangler`, `wrangler.jsonc`, `-wrangler`) followed by
 * whitespace and anything but `--version`. It matches anywhere on a line (review L1): after `then`, `else`, `env A=1`,
 * a path such as `node_modules/.bin/`, a pipe or a subshell.
 */
const WRANGLER_TOKEN = /(?<![\w.-])wrangler\s+(?!--version\b)(?=\S)/gu;

/** The shell lines of a run: block, continuations joined, comment lines and trailing comments dropped. */
const shellLines = run =>
    String(run ?? '')
        .replace(/\s*\\\n\s*/gu, ' ')
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && !line.startsWith('#'))
        // A trailing comment could hold an `--env`; dropping it only ever makes the check stricter.
        .map(line => line.replace(/\s#.*$/u, ''));

/** Every wrangler call of a workflow, one per token (a line with two calls yields two segments), with its job id. */
const wranglerCalls = workflow =>
    Object.entries(workflow.jobs ?? {}).flatMap(([jobId, job]) =>
        (job.steps ?? []).flatMap(step =>
            shellLines(step.run).flatMap(line => {
                const starts = [...line.matchAll(WRANGLER_TOKEN)].map(match => match.index);
                return starts.map((start, index) => ({
                    jobId,
                    line: line.slice(start, starts[index + 1] ?? line.length).trim(),
                    full: line,
                }));
            }),
        ),
    );

/** Ways to run wrangler that bypass the line scan or the pinned install (review L1). */
const forbiddenWrangler = (text, workflow) => [
    ...[
        ...text.matchAll(
            /^.*\b(?:npx|npm\s+exec|pnpm\s+dlx|yarn\s+dlx|bunx)\b.*\bwrangler\b.*$/gmu,
        ),
    ].map(([line]) => `npx/exec: ${line.trim()}`),
    ...Object.values(workflow.jobs ?? {})
        .flatMap(job => job.steps ?? [])
        .filter(step => /cloudflare\/wrangler-action/iu.test(String(step.uses ?? '')))
        .map(step => `action: ${step.uses}`),
];

describe('every wrangler call names its environment (NS7)', () => {
    test.each(workflowFiles)('%s', name => {
        const workflow = load(name);
        expect(forbiddenWrangler(read(name), workflow)).toEqual([]);
        for (const { jobId, line } of wranglerCalls(workflow)) {
            const envs = [...line.matchAll(/--env[ =]([^\s)]+)/gu)].map(([, value]) => value);
            expect({ line, envs: envs.length }).toEqual({ line, envs: 1 });
            const [env] = envs;
            if (env === 'production') {
                // Only the upload job of release.yml uploads to a prod Worker, and only versions upload.
                expect({ name, jobId, line }).toMatchObject({
                    name: 'release.yml',
                    jobId: 'upload',
                });
                expect(line).toMatch(/^wrangler versions upload\b/u);
            } else {
                expect({ line, env }).toEqual({
                    line,
                    env: expect.stringMatching(/^(?:dev|preview)$/u),
                });
            }
            // `wrangler deploy` only bundles (--dry-run); traffic moves only with versions deploy. The bundle has
            // no source map (review r2 H1): the artifact check refuses any *.map.
            if (/^wrangler\s+deploy\b/u.test(line)) {
                expect(line).toContain('--dry-run');
                expect(line).toMatch(/--upload-source-maps=false(?:\s|\)|$)/u);
            }
        }
    });

    test('the scan finds calls behind env prefixes, keywords, paths, subshells and continuations', () => {
        const synthetic = {
            jobs: {
                a: {
                    steps: [
                        {
                            run: [
                                '# wrangler deploy in a comment',
                                'wrangler --version',
                                'node_modules/.bin/wrangler --version',
                                'node x.mjs config wrangler.jsonc preview w',
                                "find . -name .wrangler -o -iname 'wrangler*.json*'",
                                'OUT=x wrangler versions upload w.js \\',
                                '  --env preview --no-bundle',
                                '(cd apps/app && wrangler deploy --dry-run --outdir o)',
                                'x="$(wrangler versions list --json)"',
                                'if [[ -n "$v" ]]; then wrangler versions deploy v@100; fi',
                                'else wrangler versions deploy v@100',
                                'env A=1 wrangler versions upload w.js',
                                'node_modules/.bin/wrangler deployments status',
                                'wrangler versions view v --env dev && wrangler versions deploy v@100',
                                'echo "::error::wrangler deploy failed"',
                                'wrangler versions deploy v@100 # --env dev',
                            ].join('\n'),
                        },
                    ],
                },
            },
        };
        const calls = wranglerCalls(synthetic).map(({ line }) => line);
        expect(calls).toEqual([
            'wrangler versions upload w.js --env preview --no-bundle',
            'wrangler deploy --dry-run --outdir o)',
            'wrangler versions list --json)"',
            'wrangler versions deploy v@100; fi',
            'wrangler versions deploy v@100',
            'wrangler versions upload w.js',
            'wrangler deployments status',
            'wrangler versions view v --env dev &&',
            'wrangler versions deploy v@100',
            'wrangler deploy failed"',
            'wrangler versions deploy v@100',
        ]);
        // Every call without exactly one --env is caught (the dry-run and the view are the only good ones).
        const missing = calls.filter(line => [...line.matchAll(/--env[ =]/gu)].length !== 1);
        expect(missing.length).toBe(calls.length - 2);
    });

    test('npx, npm exec and the wrangler action are refused', () => {
        const text = [
            'run: npx wrangler versions deploy v@100 --env preview',
            'run: npm exec -- wrangler deploy',
            'run: npx --yes wrangler@4 deploy',
            'run: node_modules/.bin/wrangler --version',
        ].join('\n');
        const workflow = {
            jobs: {
                a: {
                    steps: [
                        { uses: 'cloudflare/wrangler-action@v3', with: { command: 'deploy' } },
                        { uses: 'actions/checkout@v4' },
                    ],
                },
            },
        };
        expect(forbiddenWrangler(text, workflow)).toEqual([
            'npx/exec: run: npx wrangler versions deploy v@100 --env preview',
            'npx/exec: run: npm exec -- wrangler deploy',
            'npx/exec: run: npx --yes wrangler@4 deploy',
            'action: cloudflare/wrangler-action@v3',
        ]);
    });

    test('the Workers workflows do call wrangler', () => {
        expect(wranglerCalls(build).length).toBeGreaterThanOrEqual(2);
        expect(wranglerCalls(deploy).length).toBeGreaterThanOrEqual(8);
        expect(wranglerCalls(pin).length).toBeGreaterThanOrEqual(2);
    });

    // Given a script path, wrangler looks for its config from the script's directory (the artifact, which has
    // none), so without --config it uploads with no name and no env (run 48802051356).
    test("every versions upload names master's config of its app directory", () => {
        const uploads = Object.entries(WORKERS_FILES).flatMap(([name, workflow]) =>
            steps(workflow).flatMap(step =>
                shellLines(step.run).flatMap(line =>
                    [...line.matchAll(WRANGLER_TOKEN)]
                        .map(match => line.slice(match.index))
                        .filter(call => /^wrangler\s+versions\s+upload\b/u.test(call))
                        .map(call => ({
                            name,
                            step: step.name,
                            dir: step['working-directory'] ?? '',
                            configs: [...call.matchAll(/(?:--config|-c)[ =](\S+)/gu)].map(
                                ([, value]) => value,
                            ),
                        })),
                ),
            ),
        );
        expect(uploads.length).toBeGreaterThanOrEqual(6);
        for (const upload of uploads) {
            expect(upload).toEqual({
                ...upload,
                dir: expect.stringMatching(/^apps\/(?:app|site)$/u),
                configs: ['wrangler.jsonc'],
            });
        }
    });

    test('every wrangler call in an app directory has a dist directory first', () => {
        for (const workflow of [deploy, pin]) {
            for (const step of steps(workflow).filter(s =>
                /^apps\//u.test(s['working-directory'] ?? ''),
            )) {
                const run = String(step.run ?? '');
                const first = run.search(WRANGLER_TOKEN);
                if (first === -1) continue;
                const dist = ['mkdir -p dist', 'cp -R "$ARTIFACT/dist" dist']
                    .map(marker => run.indexOf(marker))
                    .filter(index => index !== -1);
                expect({
                    step: step.name,
                    dist: dist.length > 0 && Math.min(...dist) < first,
                }).toEqual({
                    step: step.name,
                    dist: true,
                });
            }
        }
    });

    test('no script spawns wrangler outside a workflow line', () => {
        for (const name of readdirSync('scripts').filter(file => /\.mjs$/u.test(file))) {
            const text = readFileSync(join('scripts', name), 'utf8');
            expect({
                name,
                spawns: /(?:execFile|spawn|exec)\w*\(\s*['"]wrangler/u.test(text),
            }).toEqual({
                name,
                spawns: false,
            });
        }
    });
});

describe('the pinned wrangler (review L5)', () => {
    const manifest = JSON.parse(readFileSync('tools/wrangler/package.json', 'utf8'));
    const lock = JSON.parse(readFileSync('tools/wrangler/package-lock.json', 'utf8'));

    test('tools/wrangler pins one exact wrangler and its lockfile resolves it', () => {
        expect(manifest.private).toBe(true);
        expect(manifest.dependencies).toEqual({
            wrangler: expect.stringMatching(/^\d+\.\d+\.\d+$/u),
        });
        expect(lock.packages[''].dependencies).toEqual(manifest.dependencies);
        expect(lock.packages['node_modules/wrangler'].version).toBe(manifest.dependencies.wrangler);
        for (const [path, entry] of Object.entries(lock.packages)) {
            if (!path) continue;
            expect({ path, integrity: /^sha512-/u.test(String(entry.integrity)) }).toEqual({
                path,
                integrity: true,
            });
        }
    });

    test.each(Object.keys(WORKERS_FILES))(
        '%s installs wrangler only with npm ci --ignore-scripts',
        name => {
            const text = read(name);
            expect(text).not.toMatch(/npm\s+(?:install|i)\b[^\n]*wrangler/u);
            const installs = steps(WORKERS_FILES[name]).filter(
                step => step.name === 'Install wrangler',
            );
            expect(installs.length).toBeGreaterThan(0);
            for (const step of installs) {
                expect(step['working-directory']).toBe('tools/wrangler');
                expect(step.run).toContain('npm ci --ignore-scripts --no-audit --no-fund');
            }
        },
    );
});

describe('cache rule and runners (D6, §4)', () => {
    test.each(Object.keys(WORKERS_FILES))('%s restores and saves no cache', name => {
        const workflow = WORKERS_FILES[name];
        for (const step of steps(workflow)) {
            expect(step.uses ?? '').not.toMatch(/^actions\/cache/u);
            if (String(step.uses).startsWith('actions/setup-node@')) {
                expect(step.with['package-manager-cache']).toBe(false);
                expect(step.with).not.toHaveProperty('cache');
            }
        }
    });

    test('every setup-node in the repository keeps package-manager-cache off', () => {
        for (const name of workflowFiles) {
            for (const step of steps(load(name))) {
                if (String(step.uses).startsWith('actions/setup-node@')) {
                    expect({ name, cache: step.with?.['package-manager-cache'] }).toEqual({
                        name,
                        cache: false,
                    });
                }
            }
        }
    });

    // A master or dispatched run builds untrusted code in master's cache scope (§4 cache rule; CodeQL actions/cache-poisoning).
    test('no workflow restores or saves an Actions cache', () => {
        const offences = [];
        for (const name of workflowFiles) {
            for (const step of steps(load(name))) {
                const uses = String(step.uses ?? '');
                const label = step.name ?? step.id ?? uses;
                if (/^actions\/cache(?:\/restore|\/save)?@/u.test(uses)) {
                    offences.push(`${name}: step "${label}" uses ${uses}`);
                } else if (/^actions\/setup-(?!node@)/u.test(uses) && step.with?.cache) {
                    offences.push(`${name}: step "${label}" (${uses}) sets with.cache`);
                } else if (
                    uses.startsWith('gradle/actions/setup-gradle@') &&
                    step.with?.['cache-disabled'] !== true
                ) {
                    offences.push(
                        `${name}: step "${label}" (${uses}) must set cache-disabled: true`,
                    );
                }
            }
        }
        expect(offences).toEqual([]);
    });

    test('only a same-repository pull request build may use the self-hosted runner variable', () => {
        expect(build.jobs.build['runs-on']).toBe(
            `\${{ github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository && fromJSON(vars.CHIPIN_PREVIEW_RUNS_ON || '"ubuntu-24.04"') || 'ubuntu-24.04' }}`,
        );
        expect(build.jobs.scope['runs-on']).toBe('ubuntu-24.04');
        for (const workflow of [deploy, pin]) {
            for (const job of Object.values(workflow.jobs))
                expect(job['runs-on']).toBe('ubuntu-24.04');
        }
    });

    test('a fork pull request is not built, and its code is not checked out by the scope job', () => {
        expect(build.jobs.build.if).toContain(
            'github.event.pull_request.head.repo.full_name == github.repository',
        );
        const scope = build.jobs.scope.steps;
        expect(scope[0].run).toContain('fork=true');
        for (const step of scope.filter(s =>
            /^actions\/(?:checkout|setup-node)@/u.test(String(s.uses)),
        )) {
            expect(step.if).toContain("steps.event.outputs.fork == 'false'");
        }
        const decide = scope.find(step => step.name === 'Decide the scope').run;
        expect(decide.indexOf('scope=none')).toBeLessThan(decide.indexOf('deploy-scope.mjs'));
    });

    test('the build holds no secret and no token beyond contents: read', () => {
        expect(read('workers-preview.yml')).not.toMatch(/secrets\./u);
        expect(build.permissions).toEqual({});
        for (const job of Object.values(build.jobs))
            expect(job.permissions).toEqual({ contents: 'read' });
        expect(build.jobs.build).not.toHaveProperty('environment');
    });
});

describe('workers-preview.yml (build)', () => {
    test('both dry-run bundle calls write no source map (review r2 H1)', () => {
        const bundles = wranglerCalls(build).filter(({ line }) =>
            /^wrangler\s+deploy\b/u.test(line),
        );
        expect(bundles.map(({ line }) => line.replace(/\)$/u, ''))).toEqual([
            'wrangler deploy --dry-run --outdir "$out/$app/worker" --upload-source-maps=false --env preview',
            'wrangler deploy --dry-run --outdir "$out/$app/worker" --upload-source-maps=false --env dev',
        ]);
    });

    test('runs on pull requests to master, master pushes and the maintainer dispatch', () => {
        expect(Object.keys(build.on).sort()).toEqual(['pull_request', 'push', 'workflow_dispatch']);
        expect(build.on.push).toEqual({ branches: ['master'] });
        expect(build.on.pull_request.branches).toEqual(['master']);
        expect(build.on.pull_request.paths.slice(0, 3)).toEqual(['**', '!docs/**', '!**/*.md']);
        expect(Object.keys(build.on.workflow_dispatch.inputs).sort()).toEqual(['pr', 'sha']);
    });

    test('the dispatch run name is the form the token job parses', () => {
        const runName = build['run-name'];
        expect(runName).toContain(
            "github.event_name == 'workflow_dispatch' && format('preview-dispatch pr-{0} {1}', inputs.pr, inputs.sha)",
        );
        expect(DISPATCH_TITLE.test(`preview-dispatch pr-42 ${'a'.repeat(40)}`)).toBe(true);
        // The other events never produce the dispatch form.
        expect(runName).toContain("format('Workers preview {0} {1}'");
    });

    test('the build checks out the validated ref with full history and asserts the SHA', () => {
        const checkout = build.jobs.build.steps.find(step =>
            String(step.uses).startsWith('actions/checkout@'),
        );
        expect(checkout.with).toMatchObject({
            ref: '${{ needs.scope.outputs.ref }}',
            'fetch-depth': 0,
            'persist-credentials': false,
        });
        expect(build.jobs.build.steps[1].run).toContain('git rev-parse HEAD');
    });

    test('the build sets the preview and development inputs explicitly', () => {
        const run = build.jobs.build.steps.find(step => step.name === 'Build and bundle').run;
        expect(run).toContain('VITE_CHIPIN_ENV=dev CHIPIN_DEPLOY_TARGET="$target"');
        expect(run).toContain('PUBLIC_APP_ORIGIN=https://app-dev.chipin.one');
        expect(run).toContain('if [[ "$EVENT_NAME" == "push" ]]; then targets+=(development); fi');
        expect(run).toContain("-iname 'wrangler*.json*'");
    });

    test('artifact names carry the event SHA', () => {
        const names = build.jobs.build.steps
            .filter(step => String(step.uses).startsWith('actions/upload-artifact@'))
            .map(step => step.with.name);
        expect(names).toEqual([
            'workers-preview-${{ needs.scope.outputs.sha }}',
            'workers-development-${{ needs.scope.outputs.sha }}',
        ]);
    });
});

describe('workers-preview-deploy.yml (token)', () => {
    test('runs only on workflow_run of the build workflow, by its name', () => {
        expect(deploy.on).toEqual({
            workflow_run: { workflows: [build.name], types: ['completed'] },
        });
    });

    test('values reach run: only through env:', () => {
        for (const workflow of [deploy, pin, build]) {
            for (const step of steps(workflow)) expect(step.run ?? '').not.toContain('${{');
        }
    });

    test('the upload and its Deployment run outside any concurrency group', () => {
        expect(deploy).not.toHaveProperty('concurrency');
        expect(deploy.jobs.upload).not.toHaveProperty('concurrency');
        expect(deploy.jobs.upload.permissions).toEqual({
            contents: 'read',
            actions: 'read',
            deployments: 'write',
            'pull-requests': 'read',
        });
    });

    test('only the traffic steps run in a group per target, never cancelled in progress', () => {
        expect(deploy.jobs['traffic-preview'].concurrency).toEqual({
            group: 'workers-preview-${{ needs.upload.outputs.alias }}',
            'cancel-in-progress': false,
        });
        expect(deploy.jobs['traffic-dev'].concurrency).toEqual({
            group: 'workers-dev',
            'cancel-in-progress': false,
        });
        expect(deploy.jobs['traffic-dev'].if).toBe("needs.upload.outputs.kind == 'master'");
    });

    test('every traffic move checks for a live descendant first', () => {
        for (const job of ['traffic-preview', 'traffic-dev']) {
            const moves = deploy.jobs[job].steps.filter(step =>
                /--preview-alias|versions deploy/u.test(step.run ?? ''),
            );
            expect(moves.length).toBe(2);
            for (const step of moves) {
                expect(step.run.indexOf('descendant')).toBeGreaterThan(-1);
                expect(step.run.indexOf('descendant')).toBeLessThan(
                    step.run.search(/--preview-alias|versions deploy/u),
                );
            }
        }
    });

    test('the token jobs check out master only, sparsely, without credentials', () => {
        for (const workflow of [deploy, pin]) {
            for (const step of steps(workflow).filter(s =>
                String(s.uses).startsWith('actions/checkout@'),
            )) {
                expect(step.with).not.toHaveProperty('ref');
                expect(step.with['persist-credentials']).toBe(false);
                expect(step.with['sparse-checkout-cone-mode']).toBe(false);
                const paths = step.with['sparse-checkout'].trim().split('\n');
                for (const path of paths) {
                    expect(path).toMatch(
                        /^(?:apps\/(?:app|site)\/wrangler\.jsonc|scripts\/[a-z-]+\.mjs|tools\/wrangler\/package(?:-lock)?\.json)$/u,
                    );
                }
                // Every module a listed script imports is listed too.
                for (const path of paths.filter(p => p.endsWith('.mjs'))) {
                    for (const [, from] of readFileSync(path, 'utf8').matchAll(
                        /^import .* from '\.\/([^']+)';$/gmu,
                    )) {
                        expect({
                            path,
                            imports: `scripts/${from}`,
                            listed: paths.includes(`scripts/${from}`),
                        }).toEqual({
                            path,
                            imports: `scripts/${from}`,
                            listed: true,
                        });
                    }
                }
            }
        }
    });

    test('the token scripts import only Node built-ins and each other', () => {
        for (const name of [
            'workers-artifact.mjs',
            'workers-preview-deploy.mjs',
            'workers-preview-pin.mjs',
            'deployment-environments.mjs',
        ]) {
            for (const [, from] of readFileSync(join('scripts', name), 'utf8').matchAll(
                /^import .* from '([^']+)';$/gmu,
            )) {
                expect(from).toMatch(/^(?:node:|\.\/)/u);
            }
        }
    });

    test('the uploads use the bundle with --no-bundle and the dev token only', () => {
        const text = read('workers-preview-deploy.yml');
        for (const { line } of wranglerCalls(deploy)) {
            if (line.includes('versions upload')) {
                expect(line).toContain('"$ARTIFACT/worker/worker.js"');
                expect(line).toContain('--no-bundle');
            }
        }
        const secrets = new Set(text.match(/secrets\.[A-Z_]+/gu));
        expect([...secrets]).toEqual(['secrets.CLOUDFLARE_API_TOKEN_DEV']);
        expect(
            read('workers-preview-pin.yml')
                .match(/secrets\.[A-Z_]+/gu)
                .every(s => s === 'secrets.CLOUDFLARE_API_TOKEN_DEV'),
        ).toBe(true);
    });

    test('every Deployment records its build kind as the payload source (review L8)', () => {
        const records = deploy.jobs.upload.steps.filter(step =>
            String(step.run).includes('workers-preview-deploy.mjs deployment'),
        );
        expect(records.length).toBe(2);
        for (const step of records) {
            expect(step.env.SOURCE).toBe('${{ steps.event.outputs.kind }}');
        }
    });

    test('the GitHub token reaches only the node calls of a traffic step, never wrangler (review r2 nit)', () => {
        const traffic = ['traffic-preview', 'traffic-dev'].flatMap(job =>
            deploy.jobs[job].steps.filter(step =>
                /\bwrangler\s+versions\b/u.test(String(step.run)),
            ),
        );
        expect(traffic.length).toBe(4);
        for (const step of traffic) {
            expect(step.env.GITHUB_TOKEN).toBeUndefined();
            expect(step.env.NODE_GITHUB_TOKEN).toBe('${{ github.token }}');
            const lines = shellLines(step.run);
            expect(lines.slice(0, 3)).toEqual([
                'set -euo pipefail',
                'github_token="$NODE_GITHUB_TOKEN"',
                'unset NODE_GITHUB_TOKEN',
            ]);
            for (const line of lines.slice(3)) {
                if (/workers-preview-deploy\.mjs (?:alias-sha|descendant)\b/u.test(line)) {
                    expect(line).toContain('GITHUB_TOKEN="$github_token" node ');
                } else {
                    expect(line).not.toMatch(/github_token|GITHUB_TOKEN/u);
                }
            }
        }
    });

    test('the alias fallback may read Deployments', () => {
        expect(deploy.jobs['traffic-preview'].permissions).toEqual({
            contents: 'read',
            actions: 'read',
            deployments: 'read',
        });
    });

    test('the artifact is checked before wrangler sees it', () => {
        const names = deploy.jobs.upload.steps.map(step => step.name);
        expect(names.indexOf('Check the preview artifact')).toBeLessThan(
            names.indexOf('Upload the app preview'),
        );
        expect(names.indexOf('Check the development artifact')).toBeLessThan(
            names.indexOf('Upload the app development version'),
        );
        const traffic = deploy.jobs['traffic-preview'].steps.map(step => step.name);
        expect(traffic.indexOf('Check the preview artifact')).toBeLessThan(
            traffic.indexOf('Move the app alias'),
        );
    });
});

describe('workers-preview-pin.yml', () => {
    test('is a master-only dispatch in one never-cancelled group', () => {
        expect(Object.keys(pin.on)).toEqual(['workflow_dispatch']);
        expect(Object.keys(pin.on.workflow_dispatch.inputs).sort()).toEqual(['force', 'target']);
        expect(pin.on.workflow_dispatch.inputs.force).toMatchObject({
            type: 'boolean',
            default: false,
        });
        expect(pin.concurrency).toEqual({ group: 'app-preview-pin', 'cancel-in-progress': false });
        expect(pin.jobs.pin.if).toBe("github.ref == 'refs/heads/master'");
        // `actions: read`: the release QA lock reads whether the prepare-release-qa.yml run is still in progress.
        expect(pin.jobs.pin.permissions).toEqual({
            contents: 'read',
            actions: 'read',
            deployments: 'write',
            issues: 'write',
            'pull-requests': 'read',
        });
    });

    test('verifies on Cloudflare and checks the QA lock before the traffic move', () => {
        const names = pin.jobs.pin.steps.map(step => step.name);
        const order = [
            'Resolve the target',
            'Find the preview version',
            'Verify the version on Cloudflare',
            'Check the release QA pin',
            'Pin the version',
            'Log the forced replace in the QA Issue',
            'Record the pin',
        ].map(name => names.indexOf(name));
        expect(order.every(index => index >= 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
    });
});
