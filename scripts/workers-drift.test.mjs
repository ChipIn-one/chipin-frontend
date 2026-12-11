import { describe, expect, it } from 'vitest';

import { ciContext, promoteAll, receiptRun } from '../tools/release-promote/testing/ci.mjs';
import { shaOf, standardWorld } from '../tools/release-promote/testing/world.mjs';
import {
    REANCHOR_SCHEDULED_RUNS,
    replayCommand,
    runDrift,
    UNFINISHED_MS,
} from './workers-drift.mjs';
import { annotation } from './workers-production-context.mjs';

// chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2 "Drift check" (review r2 NS3, r3 S2–S4, N4,
// r4 S-1, Nit 6, r5 SF-1/SF-2, r6 SF-A/SF-B, r7 SF-2/SF-3/Nits 1–2, r8 SF-A/Nits 1, 3; r9 follow-ups).

const variablesOf = world => ({
    WORKERS_DRIFT_BASELINE: world.variables.get('WORKERS_DRIFT_BASELINE') ?? null,
    WORKERS_DRIFT_REANCHOR: world.variables.get('WORKERS_DRIFT_REANCHOR') ?? null,
});

const drift = (world, currentRunId = 1) =>
    runDrift(ciContext(world), { currentRunId, variables: variablesOf(world) });

/** The world after the cut-over: v1.2.0 live on all three Workers, its cutover receipt (run 7100) valid. */
const cutOver = async () => {
    const world = standardWorld();
    world.drift.runs = [];
    promoteAll(world, world.next);
    await receiptRun(world);
    return world;
};

describe('the clean states', () => {
    it('baseline phase: the live state equals WORKERS_DRIFT_BASELINE', async () => {
        const world = standardWorld();
        world.drift.runs = [];
        expect(await drift(world)).toEqual([]);
    });

    it('after the cut-over receipt: no drift', async () => {
        expect(await drift(await cutOver())).toEqual([]);
    });
});

describe('receipts', () => {
    it('reports an untrusted newest app receipt after a newer failed receipt run (S1)', async () => {
        const world = await cutOver();
        world.deployRaw('chipin-app', [[world.old['chipin-app'], 100]]);
        await expect(receiptRun(world, { kind: 'release', runId: '7200' })).rejects.toThrow();
        world.deployRaw('chipin-app', [[world.next['chipin-app'], 100]]);
        const problems = await drift(world);
        expect(problems).toEqual(
            expect.arrayContaining([
                expect.stringMatching(
                    /^Untrusted newest app receipt: .*not the newest release-after-promote\.yml run/u,
                ),
            ]),
        );
    });

    it('names a forged citation with the voided run, its values and the records-only replay (r6 SF-B, r8 Nit 1)', async () => {
        const world = await cutOver();
        const own = world.appReceipts[0];
        world.appReceipts.unshift({
            id: 9999,
            sha: shaOf('c'),
            task: 'deploy:workers-production',
            creator: { login: 'github-actions[bot]' },
            created_at: new Date(world.now - 1000).toISOString(),
            payload: { ...own.payload },
        });
        world.statuses.set(9999, [{ state: 'success', log_url: 'https://example.invalid' }]);
        const problems = await drift(world);
        expect(problems).toEqual(
            expect.arrayContaining([
                `Forged citation: Deployment 9999 (github-actions[bot]) cites receipt run 7100, which voids its receipt ${own.id} (tag v1.2.0, release run 200, targets app+site, kind cutover). Recover with: npm run release:promote -- v1.2.0 --run 200 --verify --records`,
                expect.stringMatching(/^Untrusted newest app receipt: Deployment 9999/u),
            ]),
        );
        expect(
            replayCommand({
                targets: 'site',
                kind: 'rollback',
                workers: { 'chipin-site': { tag: 'v1.0.0', release_run_id: '50' } },
            }),
        ).toBe(
            'npm run release:promote -- v1.0.0 --run 50 --verify --records --targets site --kind rollback',
        );
    });

    it('alerts on a forged newer Production – chipin-frontend Deployment (r4 Nit 6)', async () => {
        const world = await cutOver();
        world.vercelReceipts.push({
            id: 4242,
            sha: shaOf('c'),
            creator: { login: 'github-actions[bot]' },
            created_at: new Date(world.now).toISOString(),
        });
        expect(await drift(world)).toEqual([
            expect.stringMatching(/^Forged Production – chipin-frontend Deployment 4242/u),
        ]);
        world.vercelReceipts[0].creator.login = 'vercel[bot]';
        expect(await drift(world)).toEqual([]);
    });

    it('escapes forged text in the ::error:: line, so it cannot start another workflow command (review 1325 finding 5)', async () => {
        const world = await cutOver();
        world.vercelReceipts.push({
            id: 4243,
            sha: shaOf('c'),
            creator: { login: 'x\r\n::stop-commands::token\n%' },
            created_at: new Date(world.now).toISOString(),
        });
        const [problem] = await drift(world);
        expect(problem).toContain('\n::stop-commands::');
        const line = annotation('error', problem);
        expect(line).not.toMatch(/[\r\n]/u);
        expect(line).toMatch(/^::error::Forged .* by x%0D%0A::stop-commands::token%0A%25 is/u);
    });

    it('alerts while WORKERS_DRIFT_BASELINE is left over after a release receipt (r7 Nit 2)', async () => {
        const world = await cutOver();
        const v3 = world.release({ id: 300, tag: 'v1.3.0', sha: shaOf('d'), label: 'v3' });
        promoteAll(world, v3.versions);
        await receiptRun(world, {
            tag: 'v1.3.0',
            releaseRunId: '300',
            kind: 'release',
            runId: '7200',
        });
        expect(await drift(world)).toEqual([
            expect.stringMatching(/^WORKERS_DRIFT_BASELINE is left over/u),
        ]);
        world.variables.delete('WORKERS_DRIFT_BASELINE');
        expect(await drift(world)).toEqual([]);
    });
});

describe('Workers', () => {
    it('alerts on an active version other than the receipt, an unknown version and settings', async () => {
        const world = await cutOver();
        world.deployRaw('chipin-site', [[world.old['chipin-site'], 100]]);
        const stray = world.upload('chipin-www', { tag: 'v9.9.9', sha: shaOf('9'), label: 'x' });
        world.deployRaw('chipin-www', [
            [world.next['chipin-www'], 100],
            [stray, 0],
        ]);
        world.settings['chipin-app'] = { enabled: true, previews_enabled: true };
        const problems = await drift(world);
        expect(problems).toEqual(
            expect.arrayContaining([
                expect.stringMatching(
                    /^chipin-site: the active deployment .* not .*@100 of the carry-forward receipt/u,
                ),
                expect.stringMatching(/^chipin-www: deployment .* uses the unknown version/u),
                expect.stringMatching(/^chipin-www: the active deployment/u),
                'chipin-app: workers_dev is on',
                'chipin-app: preview_urls is on',
                expect.stringMatching(/unfinished promote/u),
            ]),
        );
    });

    it('names a deployment newer than the anchor an unfinished promote only after 6 hours without a receipt', async () => {
        const world = await cutOver();
        const v3 = world.release({ id: 300, tag: 'v1.3.0', sha: shaOf('d'), label: 'v3' });
        const newer = world.deployRaw('chipin-app', [[v3.versions['chipin-app'], 100]]);
        const unfinished = problems =>
            problems.filter(problem => /unfinished promote/u.test(problem));
        world.now = Date.parse(newer.created_on) + UNFINISHED_MS - 60_000;
        const early = await drift(world);
        expect(early).toEqual([
            expect.stringMatching(/^chipin-app: the active deployment .* not .*@100/u),
        ]);
        world.now = Date.parse(newer.created_on) + UNFINISHED_MS + 60_000;
        expect(unfinished(await drift(world))).toEqual([
            expect.stringMatching(
                new RegExp(
                    `^chipin-app: deployment ${newer.id} .* no newer receipt followed within 6 hours`,
                    'u',
                ),
            ),
        ]);
    });

    it('fails closed when the listing no longer reaches the anchor', async () => {
        const world = await cutOver();
        world.cf['chipin-app'].deployments = [];
        world.deployRaw('chipin-app', [[world.next['chipin-app'], 100]]);
        expect(await drift(world)).toEqual(
            expect.arrayContaining([expect.stringMatching(/does not reach the anchor/u)]),
        );
    });
});

describe('re-anchor (review r6 SF-A, r7 SF-3, r8 SF-A, r9 follow-ups)', () => {
    /** A stray deployment on chipin-site, reverted; the owner re-anchors on the revert. */
    const reanchored = async ({ skippedOverride = null } = {}) => {
        const world = await cutOver();
        const stray = world.upload('chipin-site', { tag: 'v9.9.9', sha: shaOf('9'), label: 'x' });
        const strayDeployment = world.deployRaw('chipin-site', [[stray, 100]]);
        const back = world.deployRaw('chipin-site', [[world.next['chipin-site'], 100]]);
        world.now = Date.parse(back.created_on) + 60_000;
        const entry = {
            deployment_id: back.id,
            set_at: new Date(world.now).toISOString(),
            incomplete: false,
            skipped: skippedOverride ?? [
                {
                    deployment_id: strayDeployment.id,
                    version_id: stray,
                    author: 'owner@example.com',
                    created_on: strayDeployment.created_on,
                },
            ],
        };
        world.variables.set('WORKERS_DRIFT_REANCHOR', JSON.stringify({ 'chipin-site': entry }));
        return { world, back };
    };

    it('fails with the distinct message while the entry is the anchor, and on a careless hand edit', async () => {
        const { world, back } = await reanchored();
        expect(await drift(world)).toEqual([
            expect.stringMatching(
                new RegExp(
                    `^Re-anchored: chipin-site is anchored on WORKERS_DRIFT_REANCHOR deployment ${back.id}`,
                    'u',
                ),
            ),
        ]);
        const edited = await reanchored({ skippedOverride: [] });
        expect(await drift(edited.world)).toEqual(
            expect.arrayContaining([
                expect.stringMatching(
                    /^Re-anchored: the WORKERS_DRIFT_REANCHOR entry of chipin-site lists 0 skipped/u,
                ),
            ]),
        );
        edited.world.variables.set(
            'WORKERS_DRIFT_REANCHOR',
            '{"chipin-site":{"deployment_id":"x"}}',
        );
        expect(await drift(edited.world)).toEqual(
            expect.arrayContaining([
                expect.stringMatching(/^Re-anchored: WORKERS_DRIFT_REANCHOR is not shaped/u),
            ]),
        );
    });

    it('scheduled drift runs 1–4 after the receipt are red, run 5 is green; dispatched runs are red but not counted', async () => {
        const { world } = await reanchored();
        // The records-only receipt of the active release, with the carry-forward receipt's kind.
        await receiptRun(world, { kind: 'cutover', runId: '7200' });
        const receipt = world.appReceipts[0];
        expect(Object.keys(receipt.payload.reanchored)).toEqual(['chipin-site']);
        let id = 0;
        const finish = (event, conclusion) => {
            id += 1;
            world.drift.runs.push({
                id,
                event,
                status: 'completed',
                conclusion,
                created_at: new Date(Date.parse(receipt.created_at) + id * 1000).toISOString(),
            });
        };
        const results = [];
        for (let scheduled = 1; scheduled <= REANCHOR_SCHEDULED_RUNS + 1; scheduled += 1) {
            // A dispatched run in between: red while the window is open, never counted.
            const dispatched = await drift(world, id + 1);
            finish('workflow_dispatch', dispatched.length > 0 ? 'failure' : 'success');
            // A cancelled or skipped scheduled run never mailed the alert: never counted (review 1325 finding 6).
            finish('schedule', 'cancelled');
            finish('schedule', 'skipped');
            const problems = await drift(world, id + 1);
            finish('schedule', problems.length > 0 ? 'failure' : 'success');
            results.push({
                scheduled,
                red: problems.length > 0,
                dispatchedRed: dispatched.length > 0,
            });
            if (problems.length > 0) {
                expect(problems).toEqual([
                    expect.stringMatching(
                        new RegExp(
                            `^Re-anchored: receipt Deployment ${receipt.id}, created by github-actions\\[bot\\] at .*chipin-site on .*skipped 1: .*This alert stays for ${REANCHOR_SCHEDULED_RUNS - scheduled + 1} more scheduled drift run`,
                            'u',
                        ),
                    ),
                ]);
            }
        }
        expect(results).toEqual([
            { scheduled: 1, red: true, dispatchedRed: true },
            { scheduled: 2, red: true, dispatchedRed: true },
            { scheduled: 3, red: true, dispatchedRed: true },
            { scheduled: 4, red: true, dispatchedRed: true },
            { scheduled: 5, red: false, dispatchedRed: false },
        ]);
    });

    it('a second receipt dispatch or a forged copy cannot clear the window (valid or not)', async () => {
        const { world } = await reanchored();
        await receiptRun(world, { kind: 'cutover', runId: '7200' });
        const recorded = world.appReceipts[0];
        await receiptRun(world, { kind: 'cutover', runId: '7300' });
        const problems = await drift(world);
        expect(
            problems.filter(problem =>
                problem.startsWith(`Re-anchored: receipt Deployment ${recorded.id}`),
            ),
        ).toHaveLength(1);
    });
});
