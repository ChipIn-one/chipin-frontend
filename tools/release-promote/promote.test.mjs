import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { run } from './promote.mjs';
import { createWorld, receiptEntries, shaOf, standardWorld } from './testing/world.mjs';

const WORKERS = ['chipin-app', 'chipin-site', 'chipin-www'];
let tmp;
const dirs = [];

const withTmp = world => {
    tmp = mkdtempSync(join(tmpdir(), 'promote-test-'));
    dirs.push(tmp);
    world.deps.tmpRoot = tmp;
    return world;
};

const deploys = world =>
    world.wranglerCalls
        .filter(call => call.args[0] === 'versions' && call.args[1] === 'deploy')
        .map(call => `${call.worker} ${call.args.slice(2, call.args.indexOf('--yes')).join(' ')}`);

const activeOf = (world, worker) =>
    world
        .active(worker)
        .versions.map(entry => `${entry.version_id}@${entry.percentage}`)
        .join(' ');

beforeEach(() => {
    tmp = undefined;
});
afterEach(() => {
    while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('release:promote — normal promote (§6.2 steps 1-7)', () => {
    it('promotes app, site, www in order: 0% + override smoke, promote, post smoke, then the records', async () => {
        const world = withTmp(standardWorld());
        await run(['v1.2.0'], world.deps);
        const { old, next } = world;
        expect(deploys(world)).toEqual([
            `chipin-app ${old['chipin-app']}@100 ${next['chipin-app']}@0`,
            `chipin-app ${next['chipin-app']}@100`,
            `chipin-site ${old['chipin-site']}@100 ${next['chipin-site']}@0`,
            `chipin-site ${next['chipin-site']}@100`,
            `chipin-www ${old['chipin-www']}@100 ${next['chipin-www']}@0`,
            `chipin-www ${next['chipin-www']}@100`,
        ]);
        const overridden = world.fetched.filter(
            entry => entry.headers['Cloudflare-Workers-Version-Overrides'],
        );
        expect(overridden.some(entry => entry.url === 'https://app.chipin.one/assets/new.js')).toBe(
            true,
        );
        expect(world.dispatches).toEqual([
            {
                workflow: 'release-after-promote.yml',
                inputs: {
                    tag: 'v1.2.0',
                    release_run_id: '200',
                    targets: 'app+site',
                    kind: 'release',
                },
            },
            { workflow: 'release-followup.yml', inputs: { receipt_run_id: '7000' } },
        ]);
    });

    it('is idempotent: a re-run skips Workers already at 100% on the recorded version and dispatches again', async () => {
        const world = withTmp(standardWorld());
        await run(['v1.2.0'], world.deps);
        const before = deploys(world).length;
        await run(['v1.2.0'], world.deps);
        expect(deploys(world)).toHaveLength(before);
        expect(world.log.filter(line => line.includes('steps 3-6 skipped'))).toHaveLength(3);
        expect(
            world.dispatches.filter(entry => entry.workflow === 'release-after-promote.yml'),
        ).toHaveLength(2);
    });

    it('resumes a leftover <new>@0 at the smoke', async () => {
        const world = withTmp(standardWorld());
        world.deployRaw('chipin-app', [
            [world.old['chipin-app'], 100],
            [world.next['chipin-app'], 0],
        ]);
        await run(['v1.2.0', '--targets', 'app'], world.deps);
        expect(deploys(world)).toEqual([`chipin-app ${world.next['chipin-app']}@100`]);
        expect(world.dispatches[0].inputs.targets).toBe('app');
    });

    it('returns the version to 0% and stops when the override smoke fails', async () => {
        const world = withTmp(standardWorld());
        world.broken.add(world.next['chipin-app']);
        await expect(run(['v1.2.0'], world.deps)).rejects.toThrow(/override smoke failed/u);
        expect(deploys(world)).toEqual([
            `chipin-app ${world.old['chipin-app']}@100 ${world.next['chipin-app']}@0`,
            `chipin-app ${world.old['chipin-app']}@100`,
        ]);
        expect(world.dispatches).toEqual([]);
        expect(
            world.log.some(line => line.startsWith('chipin-site:') && line.includes('not started')),
        ).toBe(true);
    });

    it('reverts to the previous version when the post-promote smoke fails', async () => {
        const world = withTmp(standardWorld());
        const fetchImpl = world.deps.fetch;
        world.deps.fetch = (url, init) => {
            // The public host without the override header serves a tampered page once the new version is live.
            const live =
                world.active('chipin-app').versions[0].version_id === world.next['chipin-app'];
            if (
                url === 'https://app.chipin.one/' &&
                !init.headers['Cloudflare-Workers-Version-Overrides'] &&
                live
            ) {
                return Promise.resolve(new Response('rewritten by the zone', { status: 200 }));
            }
            return fetchImpl(url, init);
        };
        await expect(run(['v1.2.0', '--targets', 'app'], world.deps)).rejects.toThrow(
            /post-promote smoke failed; reverted/u,
        );
        expect(activeOf(world, 'chipin-app')).toBe(`${world.old['chipin-app']}@100`);
        expect(world.dispatches).toEqual([]);
    });

    it('asks before rolling back the other target when a later target fails', async () => {
        const world = withTmp(standardWorld());
        world.broken.add(world.next['chipin-site']);
        world.answers.push('y');
        await expect(run(['v1.2.0'], world.deps)).rejects.toThrow(
            /chipin-site: override smoke failed/u,
        );
        expect(world.prompts.at(-1)).toMatch(/Roll back chipin-app too/u);
        expect(activeOf(world, 'chipin-app')).toBe(`${world.old['chipin-app']}@100`);
    });

    it('rolls back with an older tag, which needs --kind rollback once a newer release is receipted', async () => {
        const world = withTmp(standardWorld());
        await run(['v1.2.0'], world.deps);
        world.receipt({
            runId: 600,
            entries: receiptEntries(world, {
                versions: world.next,
                tag: 'v1.2.0',
                sha: shaOf('c'),
                runId: 200,
            }),
        });
        await expect(run(['v1.1.0'], world.deps)).rejects.toThrow(/--kind rollback/u);
        await run(['v1.1.0', '--kind', 'rollback'], world.deps);
        for (const worker of WORKERS)
            expect(activeOf(world, worker)).toBe(`${world.old[worker]}@100`);
        expect(world.dispatches.at(-2).inputs).toMatchObject({
            tag: 'v1.1.0',
            release_run_id: '100',
            kind: 'rollback',
        });
    });

    it('reports a failed receipt run and dispatches no follow-up', async () => {
        const world = withTmp(standardWorld());
        world.receiptConclusion = 'failure';
        await expect(run(['v1.2.0'], world.deps)).rejects.toThrow(/never GitHub's Re-run/u);
        expect(world.dispatches.map(entry => entry.workflow)).toEqual([
            'release-after-promote.yml',
        ]);
    });
});

describe('trusted code and token', () => {
    it('refuses a dirty checkout and a HEAD that is not origin/master', async () => {
        const dirty = withTmp(standardWorld());
        dirty.git.clean = false;
        await expect(run(['v1.2.0'], dirty.deps)).rejects.toThrow(/not clean/u);
        const behind = withTmp(standardWorld());
        behind.git.head = shaOf('e');
        await expect(run(['v1.2.0'], behind.deps)).rejects.toThrow(
            /not the fetched origin\/master/u,
        );
        expect(behind.wranglerCalls).toEqual([]);
    });

    it('reads the token before any Cloudflare call and never passes it to git or gh', async () => {
        const world = withTmp(standardWorld());
        const order = [];
        world.deps.readToken = async () => order.push('token');
        const wrangler = world.deps.wrangler;
        world.deps.wrangler = (worker, args) => {
            order.push('wrangler');
            return wrangler(worker, args);
        };
        await run(['v1.2.0', '--verify', '--targets', 'app'], world.deps).catch(() => {});
        expect(order[0]).toBe('token');
        expect(Object.keys(world.deps).filter(key => /token/iu.test(key))).toEqual(['readToken']);
    });
});

describe('preflight (§6.2 step 1)', () => {
    it('refuses an unknown deployment in the history unless the owner accepts the drift', async () => {
        const world = withTmp(standardWorld());
        const stray = world.upload('chipin-site', {
            tag: 'v9.9.9',
            sha: shaOf('d'),
            label: 'stray',
        });
        world.deployRaw('chipin-site', [[stray, 100]], 'ci@dev');
        world.deployRaw('chipin-site', [[world.old['chipin-site'], 100]]);
        await expect(run(['v1.2.0'], world.deps)).rejects.toThrow(/unknown version/u);
        expect(deploys(world)).toEqual([]);
        world.answers.push('ACCEPT DRIFT');
        await run(['v1.2.0', '--accept-drift'], world.deps);
        expect(world.prompts[0]).toMatch(/ACCEPT DRIFT/u);
        expect(activeOf(world, 'chipin-site')).toBe(`${world.next['chipin-site']}@100`);
    });

    it('refuses when the listing does not reach the anchor', async () => {
        const world = withTmp(standardWorld());
        world.cf['chipin-app'].deployments.shift();
        world.deployRaw('chipin-app', [[world.old['chipin-app'], 100]]);
        await expect(run(['v1.2.0'], world.deps)).rejects.toThrow(/does not reach the anchor/u);
    });

    it('refuses a disabled or missing drift workflow even with --accept-drift', async () => {
        const world = withTmp(standardWorld());
        world.drift.state = 'disabled_manually';
        await expect(run(['v1.2.0', '--accept-drift'], world.deps)).rejects.toThrow(
            /gh workflow enable workers-drift.yml/u,
        );
        world.drift.state = null;
        await expect(run(['v1.2.0', '--accept-drift'], world.deps)).rejects.toThrow(/missing/u);
    });

    it('refuses a drift workflow with no completed run in 12 hours unless the drift is accepted', async () => {
        const world = withTmp(standardWorld());
        world.drift.lastCompleted = new Date(world.now - 13 * 3_600_000).toISOString();
        await expect(run(['v1.2.0'], world.deps)).rejects.toThrow(/no run in the last 12 hours/u);
        world.answers.push('ACCEPT DRIFT');
        await run(['v1.2.0', '--accept-drift', '--targets', 'app'], world.deps);
        expect(activeOf(world, 'chipin-app')).toBe(`${world.next['chipin-app']}@100`);
    });

    it('anchors on the carry-forward receipt, and a second citation of its run voids it', async () => {
        const world = withTmp(standardWorld());
        await run(['v1.2.0'], world.deps);
        world.receipt({
            runId: 600,
            entries: receiptEntries(world, {
                versions: world.next,
                tag: 'v1.2.0',
                sha: shaOf('c'),
                runId: 200,
            }),
        });
        world.dispatches.length = 0;
        await run(['v1.2.0'], world.deps);
        expect(
            world.log.some(
                line =>
                    line.startsWith('chipin-app: anchor') && line.includes('carry-forward receipt'),
            ),
        ).toBe(true);
        // A forged Deployment citing run 600 voids that receipt: the baseline phase is back.
        world.appReceipts.unshift({
            ...world.appReceipts[0],
            id: 9999,
            creator: { login: 'github-actions[bot]' },
        });
        world.log.length = 0;
        await run(['v1.2.0'], world.deps);
        expect(
            world.log.some(
                line =>
                    line.startsWith('chipin-app: anchor') &&
                    line.includes('WORKERS_DRIFT_BASELINE'),
            ),
        ).toBe(true);
    });
});

describe('candidate by run (§6.2 step 2)', () => {
    it('refuses --run of a run that fails the run rules', async () => {
        const world = withTmp(standardWorld());
        world.release({
            id: 300,
            tag: 'v1.3.0',
            sha: shaOf('a'),
            label: 'x',
            actor: 'someone-else',
        });
        await expect(run(['v1.3.0', '--run', '300'], world.deps)).rejects.toThrow(
            /fails the run rules/u,
        );
        await expect(run(['v1.3.0'], world.deps)).rejects.toThrow(
            /No qualifying release.yml run records v1.3.0/u,
        );
    });

    it('refuses a moved tag and a commit off master (B1 code rules)', async () => {
        const moved = withTmp(standardWorld());
        moved.git.tags['v1.2.0'] = shaOf('e');
        await expect(run(['v1.2.0'], moved.deps)).rejects.toThrow(/refused \(B1\)/u);
        const off = withTmp(standardWorld());
        off.git.onMaster.delete(shaOf('c'));
        await expect(run(['v1.2.0'], off.deps)).rejects.toThrow(/not on origin\/master/u);
    });

    it('needs --run when Cloudflare holds the sha12 tag twice', async () => {
        const world = withTmp(standardWorld());
        world.upload('chipin-app', { tag: 'v1.2.0', sha: shaOf('c'), label: 'again' });
        await expect(run(['v1.2.0'], world.deps)).rejects.toThrow(/--run <id>/u);
        await run(['v1.2.0', '--run', '200', '--targets', 'app'], world.deps);
        expect(activeOf(world, 'chipin-app')).toBe(`${world.next['chipin-app']}@100`);
    });

    it('refuses a version whose tag or message on Cloudflare differs from the record', async () => {
        const world = withTmp(standardWorld());
        world.cf['chipin-app'].versions.get(world.next['chipin-app']).message =
            `v1.2.0 ${shaOf('e')}`;
        await expect(run(['v1.2.0'], world.deps)).rejects.toThrow(/has tag .* message/u);
    });

    it('uses the latest successful attempt of a run', async () => {
        const world = withTmp(createWorld());
        world.release({ id: 400, tag: 'v2.0.0', sha: shaOf('a'), label: 'a', attempts: [1, 2] });
        world.drift.state = 'active';
        const { findCandidate } = await import('./promote.mjs');
        const { createGitHub, readRunRecord } = await import('./github.mjs');
        const { createCloudflare } = await import('./cloudflare.mjs');
        const github = createGitHub(world.deps, world.deps.repository);
        const ctx = {
            deps: world.deps,
            github,
            cloudflare: createCloudflare(world.deps),
            q14: world.q14,
            owner: 'syllik',
            runRecord: runEntry => readRunRecord(github, runEntry, world.deps.tmpRoot),
        };
        const entry = await findCandidate(ctx, { tag: 'v2.0.0', run: null, targets: WORKERS });
        expect(entry.record.run_attempt).toBe(2);
    });
});

describe('untrusted record artifacts (review r3 N9)', () => {
    it('stops on an extra file, a manifest that does not match its digest, or a bad record', async () => {
        const extra = withTmp(standardWorld());
        extra.artifacts.get(200)[0].files['evil.sh'] = 'rm -rf /';
        await expect(run(['v1.2.0'], extra.deps)).rejects.toThrow(/unexpected file evil.sh/u);
        const tampered = withTmp(standardWorld());
        tampered.artifacts.get(200)[0].files['chipin-app.asset-manifest.json'] += ' ';
        await expect(run(['v1.2.0'], tampered.deps)).rejects.toThrow(
            /does not match its recorded digest/u,
        );
        const bad = withTmp(standardWorld());
        const files = bad.artifacts.get(200)[0].files;
        files['release-versions.json'] = files['release-versions.json'].replace(
            '"tag"',
            '"extra": 1, "tag"',
        );
        await expect(run(['v1.2.0'], bad.deps)).rejects.toThrow(/has keys/u);
    });
});

describe('--rehearsal, --cutover, --verify, --verify --records', () => {
    it('--rehearsal smokes the *-cutover hosts, dispatches nothing and prints the new baseline', async () => {
        const world = withTmp(standardWorld());
        const result = await run(['v1.2.0', '--rehearsal'], world.deps);
        expect(
            world.fetched.some(entry => entry.url.startsWith('https://app-cutover.chipin.one/')),
        ).toBe(true);
        expect(world.fetched.some(entry => entry.url.startsWith('https://app.chipin.one/'))).toBe(
            false,
        );
        expect(world.dispatches).toEqual([]);
        expect(result.baseline['chipin-site']).toEqual({
            version_id: world.next['chipin-site'],
            deployment_id: world.active('chipin-site').id,
        });
    });

    it('--cutover promotes on the cut-over hosts without records', async () => {
        const world = withTmp(standardWorld());
        await run(['v1.2.0', '--run', '200', '--cutover'], world.deps);
        expect(world.dispatches).toEqual([]);
        expect(activeOf(world, 'chipin-www')).toBe(`${world.next['chipin-www']}@100`);
    });

    it('--verify changes no traffic and fails when a target is not on the recorded version', async () => {
        const world = withTmp(standardWorld());
        await expect(run(['v1.2.0', '--verify', '--targets', 'app'], world.deps)).rejects.toThrow(
            /not a single version at 100% on the recorded/u,
        );
        await run(['v1.2.0', '--cutover'], world.deps);
        const before = deploys(world).length;
        await run(['v1.2.0', '--verify', '--targets', 'app'], world.deps);
        expect(deploys(world)).toHaveLength(before);
        expect(world.dispatches).toEqual([]);
    });

    it('--verify --records writes the cut-over records (kind cutover, every Worker a target)', async () => {
        const world = withTmp(standardWorld());
        await run(['v1.2.0', '--cutover'], world.deps);
        await expect(
            run(['v1.2.0', '--verify', '--records', '--targets', 'app'], world.deps),
        ).rejects.toThrow(/every Worker must be a target/u);
        const before = deploys(world).length;
        const result = await run(['v1.2.0', '--verify', '--records'], world.deps);
        expect(result.kind).toBe('cutover');
        expect(deploys(world)).toHaveLength(before);
        expect(world.dispatches[0]).toEqual({
            workflow: 'release-after-promote.yml',
            inputs: { tag: 'v1.2.0', release_run_id: '200', targets: 'app+site', kind: 'cutover' },
        });
    });

    it('--verify --records with a receipt needs --kind and checks non-targets against the carry-forward receipt', async () => {
        const world = withTmp(standardWorld());
        await run(['v1.2.0'], world.deps);
        world.receipt({
            runId: 600,
            entries: receiptEntries(world, {
                versions: world.next,
                tag: 'v1.2.0',
                sha: shaOf('c'),
                runId: 200,
            }),
        });
        await expect(
            run(['v1.2.0', '--verify', '--records', '--targets', 'site'], world.deps),
        ).rejects.toThrow(/needs --kind/u);
        world.deployRaw('chipin-app', [[world.old['chipin-app'], 100]]);
        world.answers.push('ACCEPT DRIFT');
        await expect(
            run(
                [
                    'v1.2.0',
                    '--verify',
                    '--records',
                    '--targets',
                    'site',
                    '--kind',
                    'release',
                    '--accept-drift',
                ],
                world.deps,
            ),
        ).rejects.toThrow(/chipin-app \(not a target\)/u);
    });
});

describe('Q14 owner re-deploy on resume (review r4 S-2, r5 N-3)', () => {
    it('re-deploys a version made active by another author, with the two-step fallback when needed', async () => {
        const world = withTmp(standardWorld());
        world.q14 = {
            ownerAuthor: 'owner@example.com',
            releaseAuthor: null,
            ciAuthors: [],
            sameVersionDeployIsNew: false,
        };
        // Break-glass: the backend owner rolled chipin-app to v1.2.0 in the dashboard.
        world.deployRaw('chipin-app', [[world.next['chipin-app'], 100]], 'backend@example.com');
        world.answers.push('ACCEPT DRIFT');
        await run(['v1.2.0', '--targets', 'app', '--accept-drift'], world.deps);
        expect(deploys(world)).toEqual([
            `chipin-app ${world.next['chipin-app']}@100 ${world.old['chipin-app']}@0`,
            `chipin-app ${world.next['chipin-app']}@100`,
        ]);
        expect(world.active('chipin-app').author_email).toBe('owner@example.com');
    });
});

describe('--reanchor (Q17)', () => {
    it('lists the skipped deployments, takes a typed confirmation and writes only that Worker entry', async () => {
        const world = withTmp(standardWorld());
        const stray = world.upload('chipin-app', {
            tag: 'v9.9.9',
            sha: shaOf('d'),
            label: 'stray',
        });
        const strayDeployment = world.deployRaw('chipin-app', [[stray, 100]], 'ci@dev');
        world.deployRaw('chipin-app', [[world.old['chipin-app'], 100]]);
        world.variables.set('WORKERS_DRIFT_REANCHOR', JSON.stringify({}));
        world.answers.push('chipin-app 1');
        await run(['v1.1.0', '--reanchor', 'app'], world.deps);
        expect(
            world.log.some(line => line.includes(strayDeployment.id) && line.endsWith('UNKNOWN')),
        ).toBe(true);
        const written = JSON.parse(world.variablesSet[0].value);
        expect(Object.keys(written)).toEqual(['chipin-app']);
        expect(written['chipin-app']).toMatchObject({
            deployment_id: world.active('chipin-app').id,
            incomplete: false,
        });
        expect(written['chipin-app'].skipped).toEqual([
            expect.objectContaining({
                deployment_id: strayDeployment.id,
                version_id: stray,
                author: 'ci@dev',
            }),
        ]);
        expect(world.variables.has('WORKERS_DRIFT_BASELINE')).toBe(true);
    });

    it('refuses an unknown active version and a wrong confirmation', async () => {
        const world = withTmp(standardWorld());
        const stray = world.upload('chipin-app', {
            tag: 'v9.9.9',
            sha: shaOf('d'),
            label: 'stray',
        });
        world.deployRaw('chipin-app', [[stray, 100]], 'ci@dev');
        await expect(run(['v1.1.0', '--reanchor', 'app'], world.deps)).rejects.toThrow(
            /neither the carry-forward/u,
        );
        world.deployRaw('chipin-app', [[world.old['chipin-app'], 100]]);
        world.answers.push('chipin-app 7');
        await expect(run(['v1.1.0', '--reanchor', 'app'], world.deps)).rejects.toThrow(
            /Not confirmed/u,
        );
        expect(world.variablesSet).toEqual([]);
    });

    it('refuses a stale drift workflow (no --accept-drift in this mode)', async () => {
        const world = withTmp(standardWorld());
        world.drift.lastCompleted = null;
        await expect(run(['v1.1.0', '--reanchor', 'app'], world.deps)).rejects.toThrow(/12 hours/u);
    });
});
