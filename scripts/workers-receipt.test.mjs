import { describe, expect, it } from 'vitest';

import { loadAppReceipts } from '../tools/release-promote/receipts.mjs';
import { ciContext, promoteAll, receiptRun } from '../tools/release-promote/testing/ci.mjs';
import { receiptEntries, shaOf, standardWorld } from '../tools/release-promote/testing/world.mjs';
import { readInputs } from './workers-receipt.mjs';

// chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2 release-after-promote.yml (review r2 NS4,
// r3 S1, r4 S-1/S-3, r5 SF-1/SF-2, r6 SF-A, r7 SF-2/Nit 7, r8 SF-B).

const notices = world =>
    world.log.filter(line => line.startsWith('::notice::Production receipt: deployment'));

describe('inputs', () => {
    const env = {
        GITHUB_REF: 'refs/heads/master',
        TAG: 'v1.2.0',
        RELEASE_RUN_ID: '200',
        TARGETS: 'app+site',
        KIND: 'release',
        GITHUB_RUN_ID: '7100',
        GITHUB_RUN_ATTEMPT: '1',
    };

    it('takes the four dispatch inputs of the promote tool and refuses a re-run attempt (S1)', () => {
        expect(readInputs(env)).toMatchObject({ tag: 'v1.2.0', releaseRunId: '200' });
        expect(() => readInputs({ ...env, GITHUB_RUN_ATTEMPT: '2' })).toThrow(/re-run attempt/u);
        expect(() => readInputs({ ...env, GITHUB_REF: 'refs/heads/x' })).toThrow(/on master/u);
        expect(() => readInputs({ ...env, TARGETS: 'www' })).toThrow(/targets/u);
        expect(() => readInputs({ ...env, KIND: 'promote' })).toThrow(/kind/u);
        expect(() => readInputs({ ...env, TAG: 'v1.2' })).toThrow(/tag/u);
    });
});

describe('the cut-over receipt (baseline phase)', () => {
    it('verifies all three Workers and writes one registry receipt that the promote tool reads back as valid', async () => {
        const world = standardWorld();
        promoteAll(world, world.next);
        const { payload, created } = await receiptRun(world);

        expect(notices(world)).toEqual([
            `::notice::Production receipt: deployment ${created[0].id} for ${shaOf('c')}`,
        ]);
        expect(world.log.filter(line => line.includes('Workers receipt: deployment'))).toHaveLength(
            2,
        );
        expect(created.map(deployment => deployment.environment)).toEqual([
            'Workers Production – chipin-app',
            'Workers Production – chipin-site',
            'Workers Production – chipin-www',
        ]);
        expect(payload).toEqual({
            run_id: '7100',
            path: '.github/workflows/release-after-promote.yml',
            kind: 'cutover',
            targets: 'app+site',
            tag: 'v1.2.0',
            sha: shaOf('c'),
            workers: receiptEntries(world, {
                versions: world.next,
                tag: 'v1.2.0',
                sha: shaOf('c'),
                runId: 200,
            }),
            reanchored: {},
        });
        expect(payload.workers['chipin-www'].index_sha256).toBeNull();
        const post = world.posted.find(entry => entry.path.endsWith('/deployments'));
        expect(post.body).toMatchObject({
            task: 'deploy:workers-production',
            production_environment: true,
            ref: shaOf('c'),
        });
        const status = world.posted.find(entry => entry.path.endsWith('/statuses'));
        expect(status.body).toMatchObject({
            state: 'success',
            log_url: 'https://github.com/ChipIn-one/chipin-frontend/actions/runs/7100',
        });

        // The contract with the promote tool and PR G: the new receipt is the carry-forward receipt.
        const receipts = await loadAppReceipts(ciContext(world));
        expect(receipts.skipped).toEqual([]);
        expect(receipts.carryForward.run.id).toBe(7100);
        expect(receipts.carryForward.payload).toEqual(payload);
    });

    it('writes the informational receipts first; a failed one only warns and the app receipt stays valid (review 1325 finding 2)', async () => {
        const world = standardWorld();
        promoteAll(world, world.next);
        world.failPost = (path, body) =>
            path.endsWith('/deployments') &&
            body.environment === 'Workers Production – chipin-site';
        const { created } = await receiptRun(world);

        // Order: the informational receipts (www here; site failed), then the app receipt.
        expect(
            world.posted
                .filter(entry => entry.path.endsWith('/deployments'))
                .map(entry => entry.body.environment),
        ).toEqual(['Workers Production – chipin-www', 'Workers Production – chipin-app']);
        expect(created.map(deployment => deployment.environment)).toEqual([
            'Workers Production – chipin-app',
            'Workers Production – chipin-www',
        ]);
        expect(world.log).toEqual(
            expect.arrayContaining([
                expect.stringMatching(
                    /^::warning::The informational chipin-site receipt was not written/u,
                ),
            ]),
        );
        expect(notices(world)).toEqual([
            `::notice::Production receipt: deployment ${created[0].id} for ${shaOf('c')}`,
        ]);
        const receipts = await loadAppReceipts(ciContext(world));
        expect(receipts.carryForward.deployment.id).toBe(created[0].id);
    });

    it('writes nothing while www.chipin.one does not answer 301 to the apex (review r4 S-3)', async () => {
        const world = standardWorld();
        promoteAll(world, world.next);
        // www served by the site Worker: HTTP 200 instead of the redirect.
        world.hosts['www.chipin.one'] = 'chipin-site';
        await expect(receiptRun(world)).rejects.toThrow(/no receipt was written/u);
        expect(world.log).toEqual(
            expect.arrayContaining([
                expect.stringMatching(
                    /^::error::www\.chipin\.one\/ answers HTTP 200 to null, expected 301 to https:\/\/chipin\.one\//u,
                ),
            ]),
        );
        expect(world.fetched.filter(entry => entry.url === 'https://www.chipin.one/')).toHaveLength(
            3,
        );
        expect(world.posted).toEqual([]);
    });

    it('refuses a kind other than cutover and partial targets while no valid app receipt exists', async () => {
        const world = standardWorld();
        promoteAll(world, world.next);
        await expect(receiptRun(world, { kind: 'release', targets: 'app' })).rejects.toThrow(
            /no receipt was written/u,
        );
        expect(world.log).toEqual(
            expect.arrayContaining([
                expect.stringMatching(/first receipt is kind=cutover/u),
                expect.stringMatching(/every Worker must be a target/u),
            ]),
        );
        expect(world.posted).toEqual([]);
    });

    it('writes nothing while the real hosts do not serve the Workers version (review r4 S-3)', async () => {
        const world = standardWorld();
        promoteAll(world, world.next);
        world.broken.add(world.next['chipin-app']);
        await expect(receiptRun(world)).rejects.toThrow(/no receipt was written/u);
        expect(world.log).toEqual(
            expect.arrayContaining([expect.stringMatching(/app\.chipin\.one\/ answers HTTP 200/u)]),
        );
        // Three attempts (bounded retry, review r5 N-2).
        expect(world.fetched.filter(entry => entry.url === 'https://app.chipin.one/')).toHaveLength(
            3,
        );
        expect(world.posted).toEqual([]);
    });
});

describe('after the cut-over', () => {
    const cutOver = async () => {
        const world = standardWorld();
        promoteAll(world, world.next);
        await receiptRun(world);
        return world;
    };

    it('refuses a target that is not a single version at 100% on the recorded one', async () => {
        const world = await cutOver();
        const v3 = world.release({ id: 300, tag: 'v1.3.0', sha: shaOf('d'), label: 'v3' });
        world.deployRaw('chipin-app', [
            [world.next['chipin-app'], 50],
            [v3.versions['chipin-app'], 50],
        ]);
        await expect(
            receiptRun(world, {
                tag: 'v1.3.0',
                releaseRunId: '300',
                targets: 'app',
                kind: 'release',
                runId: '7200',
            }),
        ).rejects.toThrow(/no receipt/u);
        expect(world.log).toEqual(
            expect.arrayContaining([expect.stringMatching(/chipin-app is not a single version/u)]),
        );
    });

    it('accepts a non-target only at the carry-forward version and moves its anchor (site-only promote)', async () => {
        const world = await cutOver();
        const v3 = world.release({
            id: 300,
            tag: 'v1.3.0',
            sha: shaOf('d'),
            label: 'v3',
            workers: ['chipin-site', 'chipin-www'],
        });
        world.deployRaw('chipin-site', [[v3.versions['chipin-site'], 100]]);
        world.deployRaw('chipin-www', [[v3.versions['chipin-www'], 100]]);
        const { payload } = await receiptRun(world, {
            tag: 'v1.3.0',
            releaseRunId: '300',
            targets: 'site',
            kind: 'release',
            runId: '7200',
        });
        expect(payload.tag).toBe('v1.2.0');
        expect(payload.workers['chipin-app'].tag).toBe('v1.2.0');
        expect(payload.workers['chipin-site']).toMatchObject({
            tag: 'v1.3.0',
            release_run_id: '300',
        });
        // A fresh app receipt on every successful run, also for targets=site.
        expect(notices(world)).toHaveLength(2);

        // The app moves off the carry-forward version: the next site-only run refuses.
        world.deployRaw('chipin-app', [[world.old['chipin-app'], 100]]);
        await expect(
            receiptRun(world, {
                tag: 'v1.3.0',
                releaseRunId: '300',
                targets: 'site',
                kind: 'release',
                runId: '7300',
            }),
        ).rejects.toThrow(/no receipt/u);
        expect(world.log).toEqual(
            expect.arrayContaining([expect.stringMatching(/chipin-app \(not a target\)/u)]),
        );
    });

    it('refuses a deploy-and-revert of an unknown version since the anchor (review r5 SF-1)', async () => {
        const world = await cutOver();
        const stray = world.upload('chipin-app', {
            tag: 'v9.9.9',
            sha: shaOf('9'),
            label: 'stray',
        });
        world.deployRaw('chipin-app', [[stray, 100]]);
        world.deployRaw('chipin-app', [[world.next['chipin-app'], 100]]);
        await expect(receiptRun(world, { kind: 'release', runId: '7200' })).rejects.toThrow(
            /no receipt/u,
        );
        expect(world.log).toEqual(
            expect.arrayContaining([expect.stringMatching(/unknown version/u)]),
        );
    });

    it('a rollback marks only a differing carry-forward app SHA inactive (review r8 SF-B)', async () => {
        const world = await cutOver();
        const cutoverReceipt = world.appReceipts[0];
        promoteAll(world, world.old);
        await receiptRun(world, {
            tag: 'v1.1.0',
            releaseRunId: '100',
            kind: 'rollback',
            runId: '7200',
        });
        expect(world.statuses.get(cutoverReceipt.id).at(-1).state).toBe('inactive');
        // The marking is the last step, after the app receipt's notice.
        const notice = world.log.findLastIndex(line =>
            line.startsWith('::notice::Production receipt'),
        );
        const marked = world.log.findIndex(line =>
            line.startsWith(`Marked Deployment ${cutoverReceipt.id}`),
        );
        expect(marked).toBeGreaterThan(notice);

        // A records-only replay of the same rollback never marks the current SHA inactive.
        const rollbackReceipt = world.appReceipts[0];
        await receiptRun(world, {
            tag: 'v1.1.0',
            releaseRunId: '100',
            kind: 'rollback',
            runId: '7300',
        });
        expect(world.statuses.get(rollbackReceipt.id).at(-1).state).toBe('success');
    });

    it('copies a re-anchor entry whole into reanchored while it is the anchor (review r6 SF-A, r7 Nit 7)', async () => {
        const world = await cutOver();
        const stray = world.upload('chipin-site', {
            tag: 'v9.9.9',
            sha: shaOf('9'),
            label: 'stray',
        });
        const strayDeployment = world.deployRaw('chipin-site', [[stray, 100]]);
        const back = world.deployRaw('chipin-site', [[world.next['chipin-site'], 100]]);
        const entry = {
            deployment_id: back.id,
            set_at: '2026-12-11T10:00:00.000Z',
            incomplete: false,
            skipped: [
                {
                    deployment_id: strayDeployment.id,
                    version_id: stray,
                    author: 'owner@example.com',
                    created_on: strayDeployment.created_on,
                },
            ],
        };
        world.variables.set('WORKERS_DRIFT_REANCHOR', JSON.stringify({ 'chipin-site': entry }));
        // The records-only replay takes the carry-forward receipt's kind (cutover here, review r8 SF-B).
        const replay = await receiptRun(world, { kind: 'cutover', runId: '7200' });
        expect(replay.payload.reanchored).toEqual({ 'chipin-site': entry });
        expect(replay.payload.workers['chipin-site'].cloudflare_deployment_id).toBe(back.id);
    });
});
