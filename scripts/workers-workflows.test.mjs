import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, test } from 'vitest';

import { DEPLOY_RETRY, DISPATCH_TITLE } from './workers-preview-deploy.mjs';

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
                // Only the upload job of release.yml uploads to a prod Worker, and only versions upload. The one
                // other production call is the secret-free dry-run bundle of chipin-www in release.yml's build job
                // (wrangler.www.jsonc has no other environment).
                if (jobId === 'build') {
                    expect({ name, line }).toEqual({
                        name: 'release.yml',
                        line: 'wrangler deploy --dry-run --outdir "$STAGE/www/worker" --upload-source-maps=false --env production -c wrangler.www.jsonc)',
                    });
                } else {
                    expect({ name, jobId }).toEqual({ name: 'release.yml', jobId: 'upload' });
                    expect(line).toMatch(/^wrangler versions upload\b/u);
                }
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

    describe('the dev deploys retry only Cloudflare error 100146 (#1328)', () => {
        const deploys = deploy.jobs['traffic-dev'].steps.filter(step =>
            /\bwrangler\s+versions\s+deploy\b/u.test(String(step.run)),
        );
        /** The retry loop of a step: from `attempt=1` to its `done`. */
        const loop = step => {
            const lines = shellLines(step.run);
            return lines.slice(lines.indexOf('attempt=1'), lines.indexOf('done') + 1);
        };

        test('both dev deploys wrap only the deploy in the retry, after the descendant check', () => {
            expect(deploys.map(step => step.name)).toEqual([
                'Deploy chipin-app-dev',
                'Deploy chipin-site-dev',
            ]);
            expect(DEPLOY_RETRY).toEqual({ code: 100146, attempts: 3, delaySeconds: 10 });
            for (const step of deploys) {
                const lines = loop(step);
                expect(lines[0]).toBe('attempt=1');
                expect(lines[1]).toMatch(
                    /^until wrangler versions deploy "\$\{VERSION_ID\}@100" --env dev --yes --message "\$MESSAGE" 2>&1 \| tee "\$RUNNER_TEMP\/(?:app|site)-deploy\.log"; do$/u,
                );
                expect(lines.join('\n')).toContain('workers-preview-deploy.mjs deploy-retry');
                expect(lines.join('\n')).toContain('of 3 in 10 s');
                expect(lines).toContain(`sleep ${DEPLOY_RETRY.delaySeconds}`);
                // The descendant check and everything before the loop run once.
                expect(step.run.indexOf('descendant')).toBeLessThan(step.run.indexOf('attempt=1'));
                expect(step.run.match(/\bwrangler versions deploy\b/gu)).toHaveLength(1);
            }
            // The traffic-preview steps move an alias with `versions upload --preview-alias`; no other job of this
            // workflow deploys a version.
            expect(
                wranglerCalls(deploy)
                    .filter(call => /^wrangler\s+versions\s+deploy\b/u.test(call.line))
                    .map(call => call.jobId),
            ).toEqual(['traffic-dev', 'traffic-dev']);
        });

        // Runs the loop of the app step in bash with a fake wrangler (one outcome per call) and a no-op sleep.
        const run = outcomes => {
            const dir = mkdtempSync(join(tmpdir(), 'deploy-retry-'));
            const bin = join(dir, 'bin');
            spawnSync('mkdir', ['-p', bin]);
            writeFileSync(
                join(bin, 'wrangler'),
                [
                    '#!/usr/bin/env bash',
                    `n=$(( $(cat "${dir}/calls" 2>/dev/null || echo 0) + 1 )); echo "$n" > "${dir}/calls"`,
                    'outcome="$(echo "$FAKE_OUTCOMES" | cut -d, -f"$n")"',
                    'if [[ "$outcome" == ok ]]; then echo "Deployed"; exit 0; fi',
                    'echo "✘ [ERROR] A request to the Cloudflare API failed." >&2',
                    'echo "  The requested Worker version could not be found. [code: $outcome]" >&2',
                    'exit 1',
                ].join('\n'),
            );
            writeFileSync(join(bin, 'sleep'), `#!/usr/bin/env bash\necho "$1" >> "${dir}/slept"\n`);
            chmodSync(join(bin, 'wrangler'), 0o755);
            chmodSync(join(bin, 'sleep'), 0o755);
            const script = loop(deploys[0])
                .join('\n')
                .replaceAll('../../scripts/', `${resolve('scripts')}/`);
            const result = spawnSync('bash', ['-c', `set -euo pipefail\n${script}`], {
                encoding: 'utf8',
                env: {
                    PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
                    RUNNER_TEMP: dir,
                    VERSION_ID: 'v-1',
                    MESSAGE: 'master build',
                    WORKER: 'chipin-app-dev',
                    FAKE_OUTCOMES: outcomes,
                },
            });
            const read = name => {
                try {
                    return readFileSync(join(dir, name), 'utf8').trim();
                } catch {
                    return '';
                }
            };
            return {
                status: result.status,
                calls: Number(read('calls')),
                slept: read('slept').split('\n').filter(Boolean),
                notices: result.stdout.match(/^::notice::.*$/gmu) ?? [],
                log: result.stdout,
            };
        };

        test('a 100146 then success retries once with a notice', () => {
            const result = run('100146,ok');
            expect(result).toMatchObject({ status: 0, calls: 2, slept: ['10'] });
            expect(result.notices).toEqual([
                '::notice::chipin-app-dev: version v-1 not found yet (code 100146); attempt 2 of 3 in 10 s',
            ]);
        });

        test('three 100146 failures stop after the third attempt', () => {
            const result = run('100146,100146,100146,ok');
            expect(result).toMatchObject({ status: 1, calls: 3, slept: ['10', '10'] });
            expect(result.notices).toHaveLength(2);
            expect(result.log).toContain('[code: 100146]');
        });

        test('any other error fails at once, with wrangler output in the log', () => {
            const result = run('10000,ok');
            expect(result).toMatchObject({ status: 1, calls: 1, slept: [], notices: [] });
            expect(result.log).toContain('[code: 10000]');
        });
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

describe('release.yml (§6.2, D6, D7)', () => {
    const release = load('release.yml');
    const text = read('release.yml');
    const jobSteps = jobId => release.jobs[jobId].steps ?? [];
    const stepNames = jobId => jobSteps(jobId).map(step => step.name);
    const secretsOf = value => [
        ...new Set(JSON.stringify(value).match(/secrets\.[A-Z_]+/gu) ?? []),
    ];

    test('is an owner dispatch on master with the inputs of §6.2', () => {
        expect(Object.keys(release.on)).toEqual(['workflow_dispatch']);
        const inputs = release.on.workflow_dispatch.inputs;
        expect(Object.keys(inputs).sort()).toEqual(
            ['candidate_sha', 'dry_run', 'mode', 'skip_qa_check', 'tag', 'targets'].sort(),
        );
        expect(inputs.mode.options).toEqual(['release', 'deploy_existing_tag']);
        expect(inputs.mode.default).toBe('release');
        expect(inputs.targets.options).toEqual(['app+site', 'app', 'site']);
        expect(inputs.targets.default).toBe('app+site');
        expect(inputs.skip_qa_check).toMatchObject({ type: 'boolean', default: false });
        expect(inputs.dry_run).toMatchObject({ type: 'boolean', default: false });
        expect(release.jobs.guard.if).toContain("github.ref == 'refs/heads/master'");
        expect(release.concurrency['cancel-in-progress']).toBe(false);
    });

    test('uses no GitHub environment and no cache, and runs every job GitHub-hosted', () => {
        expect(text).not.toMatch(/^\s*environment:/mu);
        expect(release.permissions).toEqual({});
        for (const [jobId, job] of Object.entries(release.jobs)) {
            if (job.uses) continue;
            expect({ jobId, runsOn: job['runs-on'] }).toEqual({ jobId, runsOn: 'ubuntu-24.04' });
        }
    });

    test('values reach run: only through env:', () => {
        for (const step of steps(release)) expect(step.run ?? '').not.toContain('${{');
    });

    test('each secret lives in its one job', () => {
        expect(secretsOf(release.jobs.guard)).toEqual([]);
        expect(secretsOf(release.jobs.build)).toEqual([]);
        expect(secretsOf(release.jobs.release)).toEqual(['secrets.GITHUB_TOKEN']);
        expect(secretsOf(release.jobs.sentry)).toEqual(['secrets.SENTRY_AUTH_TOKEN']);
        expect(secretsOf(release.jobs.upload)).toEqual(['secrets.CLOUDFLARE_API_TOKEN_RELEASE']);
        expect(release.jobs.guard.permissions).toEqual({
            contents: 'read',
            actions: 'read',
            issues: 'read',
            deployments: 'read',
        });
        for (const jobId of ['build', 'sentry', 'upload']) {
            expect(release.jobs[jobId].permissions).toEqual({ contents: 'read' });
        }
    });

    test('the engine runs tag-first in mode=release only, pinned', () => {
        expect(release.jobs.release.needs).toBe('guard');
        expect(release.jobs.release.if).toBe("inputs.mode == 'release'");
        expect(release.jobs.release.uses).toMatch(
            /^ChipIn-one\/\.github\/\.github\/workflows\/release\.yml@[0-9a-f]{40}$/u,
        );
        expect(release.jobs.release.with).toEqual({
            ref: '${{ needs.guard.outputs.verified_sha }}',
            apply: '${{ !inputs.dry_run }}',
        });
    });

    test('build, sentry and upload carry explicit if: conditions and direct needs (review r6 Nit 2, r7 Nit 5)', () => {
        expect(release.jobs.build.needs).toEqual(['guard', 'release']);
        expect(release.jobs.build.if).toBe(
            `\${{ !cancelled() && needs.guard.result == 'success' && (inputs.mode == 'deploy_existing_tag' || (!inputs.dry_run && contains(fromJSON('["RELEASED","ALREADY_RELEASED"]'), needs.release.outputs.outcome))) }}`,
        );
        expect(release.jobs.sentry.needs).toEqual(['guard', 'build']);
        expect(release.jobs.sentry.if).toBe(
            "${{ !cancelled() && needs.guard.result == 'success' && needs.build.result == 'success' }}",
        );
        expect(release.jobs.upload.needs).toEqual(['guard', 'build', 'sentry']);
        expect(release.jobs.upload.if).toBe(
            "${{ !cancelled() && needs.guard.result == 'success' && needs.build.result == 'success' && needs.sentry.result == 'success' }}",
        );
    });

    test('a dry run in mode=release builds nothing, also when the plan reports ALREADY_RELEASED (PR #1322 review)', () => {
        // The build if: evaluated over its own inputs: the expression's operators map 1:1 onto JavaScript.
        const condition = release.jobs.build.if
            .replace(/^\$\{\{\s*|\s*\}\}$/gu, '')
            .replaceAll('==', '===')
            .replaceAll('!cancelled()', 'true')
            .replaceAll('needs.guard.result', "'success'")
            .replace(
                /contains\(fromJSON\('([^']*)'\), ([^)]+)\)/u,
                "JSON.parse('$1').includes($2)",
            );
        const build = new Function('inputs', 'needs', `return ${condition};`);
        const runs = (mode, dryRun, outcome) =>
            build(
                { mode, dry_run: dryRun },
                { release: { outputs: { outcome: mode === 'release' ? outcome : '' } } },
            );
        expect(runs('release', false, 'RELEASED')).toBe(true);
        expect(runs('release', false, 'ALREADY_RELEASED')).toBe(true);
        expect(runs('release', false, 'NOTHING_TO_RELEASE')).toBe(false);
        expect(runs('release', true, 'ALREADY_RELEASED')).toBe(false);
        expect(runs('release', true, 'RELEASED')).toBe(false);
        expect(runs('release', true, 'PLANNED')).toBe(false);
        expect(runs('deploy_existing_tag', true, '')).toBe(true);
        expect(runs('deploy_existing_tag', false, '')).toBe(true);
    });

    test('the build artifacts are named per attempt, downloaded by the build attempt (PR #1322 review)', () => {
        expect(release.jobs.build.outputs.attempt).toBe('${{ github.run_attempt }}');
        const named = (jobId, stepName) =>
            jobSteps(jobId).find(step => step.name === stepName).with.name;
        expect(named('build', 'Upload the release artifact')).toBe(
            'workers-release-${{ needs.guard.outputs.verified_sha }}-${{ github.run_attempt }}',
        );
        expect(named('build', 'Upload the source maps')).toBe(
            'release-sourcemaps-${{ needs.guard.outputs.verified_sha }}-${{ github.run_attempt }}',
        );
        expect(named('sentry', 'Download the source maps')).toBe(
            'release-sourcemaps-${{ needs.guard.outputs.verified_sha }}-${{ needs.build.outputs.attempt }}',
        );
        expect(named('upload', 'Download the release artifact')).toBe(
            'workers-release-${{ needs.guard.outputs.verified_sha }}-${{ needs.build.outputs.attempt }}',
        );
    });

    test('the sentry job finalizes only a release with no release date (PR #1322 review)', () => {
        const run = jobSteps('sentry').find(
            step => step.name === 'Create the release, upload the maps, finalize',
        ).run;
        expect(run).toContain(
            'sentry release view "$SENTRY_ORG/$version" --json --fields dateReleased',
        );
        const lines = shellLines(run);
        const finalize = lines.findIndex(line =>
            line.startsWith('sentry release finalize "$SENTRY_ORG/$version"'),
        );
        expect(finalize).toBeGreaterThan(-1);
        expect(lines[finalize - 3]).toBe('if [[ -n "$released" ]]; then');
        expect(lines[finalize - 1]).toBe('else');
    });

    test('the build checks out verified_sha, never the tag, and asserts HEAD and the tag before installing', () => {
        const [checkout] = jobSteps('build');
        expect(checkout.with).toMatchObject({
            ref: '${{ needs.guard.outputs.verified_sha }}',
            'fetch-depth': 0,
            'persist-credentials': false,
        });
        const names = stepNames('build');
        const assert = jobSteps('build').find(
            step => step.name === 'Assert HEAD and the tag are the verified SHA',
        );
        expect(assert.run).toContain('git rev-parse HEAD');
        expect(assert.run).toContain('refs/tags/$TAG^{commit}');
        expect(assert.run).toContain('workers-release.mjs tag-sha');
        expect(names.indexOf('Assert HEAD and the tag are the verified SHA')).toBeLessThan(
            names.indexOf('Install dependencies'),
        );
        expect(names.indexOf('Require the version label to be the tag')).toBeLessThan(
            names.indexOf('Build and bundle'),
        );
        for (const step of jobSteps('build').filter(s => s.with?.ref)) {
            expect(step.with.ref).toBe('${{ needs.guard.outputs.verified_sha }}');
        }
    });

    test('the production build sets its inputs explicitly and holds no Sentry token', () => {
        const run = jobSteps('build').find(step => step.name === 'Build and bundle').run;
        expect(run).toContain(
            'VITE_CHIPIN_ENV=prod CHIPIN_DEPLOY_TARGET=production npm run build -w @chipin/app',
        );
        expect(run).toContain(
            'CHIPIN_DEPLOY_TARGET=production PUBLIC_APP_ORIGIN=https://app.chipin.one npm run build -w @chipin/site',
        );
        expect(run).toContain("find apps/app/dist -name '*.map' -type f -delete");
        expect(JSON.stringify(release.jobs.build)).not.toContain('SENTRY_AUTH_TOKEN');
        const maps = jobSteps('build').find(step => step.name === 'Upload the source maps');
        expect(maps.with['retention-days']).toBe(1);
    });

    test('the upload job checks the artifact and re-checks the tag before any upload', () => {
        const names = stepNames('upload');
        const firstUpload = names.indexOf('Upload chipin-app');
        for (const before of [
            'Check the release artifact',
            'Re-check the tag',
            'Check the account settings',
        ]) {
            expect({
                before,
                ok: names.indexOf(before) > -1 && names.indexOf(before) < firstUpload,
            }).toEqual({
                before,
                ok: true,
            });
        }
        expect(names.indexOf('Write the run record')).toBeGreaterThan(
            names.indexOf('Upload chipin-www'),
        );
    });

    test('the uploads are versions upload of the checked bundle with the config of verified_sha', () => {
        const uploads = jobSteps('upload').filter(step => /^Upload chipin-/u.test(step.name ?? ''));
        expect(uploads.map(step => step.name)).toEqual([
            'Upload chipin-app',
            'Upload chipin-site',
            'Upload chipin-www',
        ]);
        const configs = {
            'chipin-app': 'wrangler.jsonc',
            'chipin-site': 'wrangler.jsonc',
            'chipin-www': 'wrangler.www.jsonc',
        };
        for (const step of uploads) {
            const worker = step.env.WORKER;
            expect(step.env.CLOUDFLARE_API_TOKEN).toBe(
                '${{ secrets.CLOUDFLARE_API_TOKEN_RELEASE }}',
            );
            expect(step['working-directory']).toBe(
                worker === 'chipin-app' ? 'release/apps/app' : 'release/apps/site',
            );
            const calls = shellLines(step.run).filter(line => line.search(WRANGLER_TOKEN) !== -1);
            expect(calls).toEqual([
                `WRANGLER_OUTPUT_FILE_PATH="$OUT" wrangler versions upload "$ARTIFACT/worker/worker.js" --config ${configs[worker]} --env production --no-bundle --tag "$SHA12" --message "$MESSAGE"`,
            ]);
            expect(step.run).toContain(
                `workers-artifact.mjs config ${configs[worker]} production "$WORKER"`,
            );
            expect(step.run).toContain(
                'workers-artifact.mjs production-version-output "$OUT" "$WORKER"',
            );
        }
        const configCheckout = jobSteps('upload').find(
            step => step.name === 'Checkout the configs of the verified SHA',
        );
        expect(configCheckout.with.ref).toBe('${{ needs.guard.outputs.verified_sha }}');
        expect(configCheckout.with['sparse-checkout'].trim().split('\n')).toEqual([
            'apps/app/wrangler.jsonc',
            'apps/site/wrangler.jsonc',
            'apps/site/wrangler.www.jsonc',
        ]);
    });

    test('the upload job installs only the pinned wrangler and runs no npm ci of the repository', () => {
        const runs = jobSteps('upload').map(step => String(step.run ?? ''));
        const installs = runs.filter(run => /\bnpm (?:ci|install|i)\b/u.test(run));
        expect(installs).toEqual([
            expect.stringContaining('npm ci --ignore-scripts --no-audit --no-fund'),
        ]);
        const install = jobSteps('upload').find(step => step.name === 'Install wrangler');
        expect(install['working-directory']).toBe('trusted/tools/wrangler');
    });

    test('the run record goes out per attempt for 90 days', () => {
        const upload = jobSteps('upload').find(step => step.name === 'Upload the run record');
        expect(upload.with).toMatchObject({
            name: 'release-versions-${{ github.run_attempt }}',
            'retention-days': 90,
        });
        const record = jobSteps('upload').find(step => step.name === 'Write the run record');
        expect(record.env.SHA).toBe('${{ needs.guard.outputs.verified_sha }}');
        expect(record.env.RUN_ATTEMPT).toBe('${{ github.run_attempt }}');
        expect(record.env.CLOUDFLARE_API_TOKEN).toBeUndefined();
    });

    test('the sentry job uses the pinned CLI without installing the repository', () => {
        const install = jobSteps('sentry').find(step => step.name === 'Install the Sentry CLI');
        expect(install['working-directory']).toBe('tools/sentry');
        expect(install.run).toContain('npm ci --ignore-scripts --no-audit --no-fund');
        const manifest = JSON.parse(readFileSync('tools/sentry/package.json', 'utf8'));
        const lock = JSON.parse(readFileSync('tools/sentry/package-lock.json', 'utf8'));
        expect(manifest.dependencies).toEqual({
            sentry: expect.stringMatching(/^\d+\.\d+\.\d+$/u),
        });
        expect(lock.packages['node_modules/sentry'].version).toBe(manifest.dependencies.sentry);
        expect(lock.packages['node_modules/sentry'].integrity).toMatch(/^sha512-/u);
        expect(Object.keys(lock.packages)).toEqual(['', 'node_modules/sentry']);
    });
});

describe('no workflow moves traffic on, or reconfigures, a prod Worker (D7)', () => {
    test.each(workflowFiles)('%s', name => {
        const workflow = load(name);
        for (const { line } of wranglerCalls(workflow)) {
            // A prod Worker is reached only through --env production (wrangler.jsonc names it nowhere else).
            expect(line).not.toMatch(/--name[ =]/u);
            if (/--env[ =]production\b/u.test(line)) {
                expect(line).toMatch(/^wrangler (?:versions upload|deploy --dry-run)\b/u);
            }
        }
        expect(read(name)).not.toMatch(
            /\bchipin-(?:app|site|www)(?![\w-])[^\n]*--env[ =]production/u,
        );
    });
});

describe('release-after-promote.yml, release-followup.yml, workers-drift.yml (§6.2, PR 4c)', () => {
    const receipt = load('release-after-promote.yml');
    const followup = load('release-followup.yml');
    const drift = load('workers-drift.yml');
    const secretsOf = value => [
        ...new Set(JSON.stringify(value).match(/secrets\.[A-Z_]+/gu) ?? []),
    ];
    const config = readFileSync('tools/release-promote/config.mjs', 'utf8');
    const promote = readFileSync('tools/release-promote/promote.mjs', 'utf8');

    test('release-after-promote.yml has exactly one job, the registry job, with the four inputs the tool dispatches', () => {
        expect(Object.keys(receipt.on)).toEqual(['workflow_dispatch']);
        expect(Object.keys(receipt.on.workflow_dispatch.inputs)).toEqual([
            'tag',
            'release_run_id',
            'targets',
            'kind',
        ]);
        expect(receipt.on.workflow_dispatch.inputs.targets.options).toEqual([
            'app+site',
            'app',
            'site',
        ]);
        expect(receipt.on.workflow_dispatch.inputs.kind.options).toEqual([
            'release',
            'rollback',
            'cutover',
        ]);
        for (const key of ['tag', 'release_run_id: String(runId)', 'targets', 'kind'])
            expect(promote).toContain(key);
        expect(Object.keys(receipt.jobs)).toEqual(['receipt']);
        expect(receipt.jobs.receipt.name).toBe('receipt');
        expect(config).toContain("export const RECEIPT_JOB = 'receipt';");
        expect(config).toContain("export const RECEIPT_TASK = 'deploy:workers-production';");
        expect(receipt.jobs.receipt.permissions).toEqual({
            contents: 'read',
            actions: 'read',
            deployments: 'write',
        });
        expect(secretsOf(receipt)).toEqual(['secrets.CLOUDFLARE_API_TOKEN_READ']);
        expect(receipt.concurrency['cancel-in-progress']).toBe(false);
    });

    test('release-followup.yml takes only the receipt run id and holds the follow-up secrets', () => {
        expect(Object.keys(followup.on.workflow_dispatch.inputs)).toEqual(['receipt_run_id']);
        expect(promote).toContain('receipt_run_id: String(run.id)');
        expect(followup.jobs.resolve.permissions).toEqual({
            contents: 'read',
            actions: 'read',
            deployments: 'read',
        });
        expect(secretsOf(followup.jobs.resolve)).toEqual([]);
        expect(secretsOf(followup.jobs.sentry)).toEqual(['secrets.SENTRY_AUTH_TOKEN']);
        expect(secretsOf(followup.jobs.completion)).toEqual([
            'secrets.CHIPIN_COMPLETION_DISPATCH_TOKEN',
        ]);
        expect(secretsOf(followup.jobs.notify)).toEqual(['secrets.SLACK_WEBHOOK_FE_RELEASES']);
        expect(followup.jobs.completion.if).toBe("needs.resolve.outputs.kind == 'release'");
        expect(followup.jobs['close-qa'].if).toBe("needs.resolve.outputs.kind == 'release'");
        // release-qa close reads the newest Preview pin Deployment (#1322 review).
        expect(followup.jobs['close-qa'].permissions).toEqual({
            contents: 'read',
            issues: 'write',
            deployments: 'read',
        });
        expect(followup.jobs.indexnow.uses).toBe('./.github/workflows/indexnow.yml');
        expect(Object.keys(load('indexnow.yml').on)).toContain('workflow_call');
        const install = followup.jobs.sentry.steps.find(
            step => step.name === 'Install the Sentry CLI',
        );
        expect(install['working-directory']).toBe('tools/sentry');
        expect(install.run).toContain('npm ci --ignore-scripts --no-audit --no-fund');
    });

    test('workers-drift.yml runs four times a day, read-only, with the read token only', () => {
        expect(drift.on.schedule).toEqual([{ cron: '23 */6 * * *' }]);
        expect(drift.on).toHaveProperty('workflow_dispatch');
        expect(drift.jobs.drift.permissions).toEqual({
            contents: 'read',
            actions: 'read',
            deployments: 'read',
        });
        expect(secretsOf(drift)).toEqual(['secrets.CLOUDFLARE_API_TOKEN_READ']);
        expect(config).toContain("export const DRIFT_WORKFLOW = 'workers-drift.yml';");
    });

    test.each([
        ['release-after-promote.yml', 'receipt'],
        ['release-followup.yml', 'resolve'],
        ['workers-drift.yml', 'drift'],
    ])(
        '%s runs only on master: the %s job is gated on refs/heads/master and checks out master history (origin/master for the receipt rules)',
        (name, gate) => {
            const workflow = load(name);
            expect(workflow.jobs[gate].if).toContain("github.ref == 'refs/heads/master'");
            expect(workflow.jobs[gate].if).toContain("github.repository_owner == 'ChipIn-one'");
            // Every other job runs only after the gated one.
            for (const [id, job] of Object.entries(workflow.jobs)) {
                if (id !== gate) expect([job.needs].flat()).toContain(gate);
            }
            // checkAppReceipt needs origin/master (onMaster): a full-history checkout of master provides it.
            const checkout = workflow.jobs[gate].steps.find(step =>
                String(step.uses).startsWith('actions/checkout@'),
            );
            expect(checkout.with).toMatchObject({ ref: 'master', 'fetch-depth': 0 });
        },
    );

    test.each(['release-after-promote.yml', 'release-followup.yml', 'workers-drift.yml'])(
        '%s runs no wrangler, uses no environment and passes values to run: only through env:',
        name => {
            const workflow = load(name);
            expect(wranglerCalls(workflow)).toEqual([]);
            const code = read(name)
                .split('\n')
                .filter(line => !line.trim().startsWith('#'))
                .join('\n');
            expect(code).not.toMatch(/\bwrangler\b/u);
            expect(read(name)).not.toMatch(/^\s*environment:/mu);
            expect(workflow.permissions).toEqual({});
            for (const step of steps(workflow)) expect(step.run ?? '').not.toContain('${{');
            for (const job of Object.values(workflow.jobs)) {
                if (!job.uses) expect(job['runs-on']).toBe('ubuntu-24.04');
                for (const step of job.steps ?? []) {
                    if (String(step.uses).startsWith('actions/checkout@'))
                        expect(step.with['persist-credentials']).toBe(false);
                }
            }
        },
    );
});
