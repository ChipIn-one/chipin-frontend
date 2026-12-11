import { describe, expect, it } from 'vitest';

import { ciContext, promoteAll, receiptRun } from '../tools/release-promote/testing/ci.mjs';
import { shaOf, standardWorld } from '../tools/release-promote/testing/world.mjs';
import { dispatchCompletion, markerLine, resolve } from './workers-followup.mjs';

// chipin-frontend#1215, docs/architecture/workers-release-flow.md §6.2 release-followup.yml (review r4 Nit 5, r5 N-4).

const cutOver = async () => {
    const world = standardWorld();
    promoteAll(world, world.next);
    await receiptRun(world);
    return world;
};

/** A completed release-followup.yml run whose notify job logged the marker of (tag, kind). */
const notified = (world, { id, tag, kind }) => {
    world.followupRuns.unshift({ id, status: 'completed', conclusion: 'success' });
    world.jobs.set(id, [
        {
            id: id * 10,
            name: 'notify',
            conclusion: 'success',
            completed_at: new Date(world.tick()).toISOString(),
        },
    ]);
    world.logs.set(id * 10, `##[notice]${markerLine(tag, kind)}\n`);
};

describe('resolve', () => {
    it('reads tag, kind and targets from the newest valid app receipt, never from an input', async () => {
        const world = await cutOver();
        const plan = await resolve(ciContext(world), { receiptRunId: '7100', currentRunId: '1' });
        expect(plan).toEqual({
            tag: 'v1.2.0',
            sha: shaOf('c'),
            kind: 'cutover',
            targets: 'app+site',
            app: 'true',
            site: 'true',
            deployment_id: String(world.appReceipts[0].id),
            receipt_sha: shaOf('c'),
            rolled_back_from: '',
            notify: 'false',
            marker: 'none',
        });
    });

    it('refuses an old receipt run, so a replay cannot repeat the follow-up (review r4 Nit 5)', async () => {
        const world = await cutOver();
        const v3 = world.release({ id: 300, tag: 'v1.3.0', sha: shaOf('d'), label: 'v3' });
        promoteAll(world, v3.versions);
        await receiptRun(world, {
            tag: 'v1.3.0',
            releaseRunId: '300',
            kind: 'release',
            runId: '7200',
        });
        await expect(
            resolve(ciContext(world), { receiptRunId: '7100', currentRunId: '1' }),
        ).rejects.toThrow(/not the newest successful/u);
        await expect(
            resolve(ciContext(world), { receiptRunId: '7200', currentRunId: '1' }),
        ).resolves.toMatchObject({ tag: 'v1.3.0', kind: 'release', notify: 'true' });
    });

    it('notifies once per (tag, kind) until a receipt of another tag or kind comes in between (review r5 N-4)', async () => {
        const world = await cutOver();
        const v3 = world.release({ id: 300, tag: 'v1.3.0', sha: shaOf('d'), label: 'v3' });
        promoteAll(world, v3.versions);
        const release = { tag: 'v1.3.0', releaseRunId: '300', kind: 'release' };
        await receiptRun(world, { ...release, runId: '7200' });
        notified(world, { id: 50, tag: 'v1.3.0', kind: 'release' });

        // A resume writes a new receipt of the same release: no second notify.
        await receiptRun(world, { ...release, runId: '7300' });
        await expect(
            resolve(ciContext(world), { receiptRunId: '7300', currentRunId: '2' }),
        ).resolves.toMatchObject({
            notify: 'false',
            marker: expect.stringMatching(/^v1\.3\.0 release/u),
        });

        // Rollback to v1.2.0, then back to v1.3.0 without a notify in between: notifies again.
        promoteAll(world, world.next);
        await receiptRun(world, {
            tag: 'v1.2.0',
            releaseRunId: '200',
            kind: 'rollback',
            runId: '7400',
        });
        const rollback = await resolve(ciContext(world), {
            receiptRunId: '7400',
            currentRunId: '3',
        });
        expect(rollback).toMatchObject({
            kind: 'rollback',
            rolled_back_from: 'v1.3.0',
            notify: 'true',
        });
        promoteAll(world, v3.versions);
        await receiptRun(world, { ...release, runId: '7500' });
        await expect(
            resolve(ciContext(world), { receiptRunId: '7500', currentRunId: '4' }),
        ).resolves.toMatchObject({ notify: 'true' });
    });

    it('follows a site-only receipt with the site tag and no Sentry deploy', async () => {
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
        await receiptRun(world, {
            tag: 'v1.3.0',
            releaseRunId: '300',
            targets: 'site',
            kind: 'release',
            runId: '7200',
        });
        const plan = await resolve(ciContext(world), { receiptRunId: '7200', currentRunId: '1' });
        expect(plan).toMatchObject({
            tag: 'v1.3.0',
            sha: shaOf('d'),
            kind: 'release',
            targets: 'site',
            app: 'false',
            site: 'true',
            // The registry receipt stays on the carry-forward app SHA.
            receipt_sha: shaOf('c'),
            notify: 'true',
        });
    });

    it('names the replaced site tag as the bad release of a site rollback (review 1325 finding 3)', async () => {
        // app+site v1.2.0 (the cut-over), site v1.3.0, app v1.4.0, then a site rollback to v1.2.0.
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
        await receiptRun(world, {
            tag: 'v1.3.0',
            releaseRunId: '300',
            targets: 'site',
            kind: 'release',
            runId: '7200',
        });
        const v4 = world.release({
            id: 400,
            tag: 'v1.4.0',
            sha: shaOf('e'),
            label: 'v4',
            workers: ['chipin-app'],
        });
        world.deployRaw('chipin-app', [[v4.versions['chipin-app'], 100]]);
        await receiptRun(world, {
            tag: 'v1.4.0',
            releaseRunId: '400',
            targets: 'app',
            kind: 'release',
            runId: '7300',
        });
        world.deployRaw('chipin-site', [[world.next['chipin-site'], 100]]);
        world.deployRaw('chipin-www', [[world.next['chipin-www'], 100]]);
        await receiptRun(world, {
            tag: 'v1.2.0',
            releaseRunId: '200',
            targets: 'site',
            kind: 'rollback',
            runId: '7400',
        });
        const plan = await resolve(ciContext(world), { receiptRunId: '7400', currentRunId: '1' });
        expect(plan).toMatchObject({
            tag: 'v1.2.0',
            kind: 'rollback',
            targets: 'site',
            rolled_back_from: 'v1.3.0',
        });
    });

    it('"Re-run all jobs" reads the marker of an earlier attempt of the same run (review 1325 finding 7)', async () => {
        const world = await cutOver();
        const v3 = world.release({ id: 300, tag: 'v1.3.0', sha: shaOf('d'), label: 'v3' });
        promoteAll(world, v3.versions);
        await receiptRun(world, {
            tag: 'v1.3.0',
            releaseRunId: '300',
            kind: 'release',
            runId: '7200',
        });
        // Attempt 1 of follow-up run 60 posted; the run is in progress again (attempt 2), so the completed-runs
        // listing does not hold it.
        world.jobs.set(60, [
            {
                id: 600,
                name: 'notify',
                conclusion: 'success',
                run_attempt: 1,
                completed_at: new Date(world.tick()).toISOString(),
            },
        ]);
        world.logs.set(600, `##[notice]${markerLine('v1.3.0', 'release')}\n`);
        await expect(
            resolve(ciContext(world), {
                receiptRunId: '7200',
                currentRunId: '60',
                currentAttempt: '2',
            }),
        ).resolves.toMatchObject({ notify: 'false', marker: expect.stringMatching(/^v1\.3\.0/u) });
        // Attempt 1 itself never reads its own run.
        await expect(
            resolve(ciContext(world), {
                receiptRunId: '7200',
                currentRunId: '60',
                currentAttempt: '1',
            }),
        ).resolves.toMatchObject({ notify: 'true', marker: 'none' });
    });
});

describe('completion dispatch', () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, body: JSON.parse(init.body) });
        return new Response(null, { status: 204 });
    };

    it('sends the frontend-production-deployed hint with the receipt Deployment and SHA', async () => {
        const result = await dispatchCompletion({
            env: { CHIPIN_COMPLETION_DISPATCH_TOKEN: 'token' },
            fetchImpl,
            deploymentId: '9500',
            sha: shaOf('c'),
        });
        expect(result.status).toBe('sent');
        expect(calls).toEqual([
            {
                url: 'https://api.github.com/repos/ChipIn-one/.github/dispatches',
                body: {
                    event_type: 'frontend-production-deployed',
                    client_payload: { deployment_id: 9500, sha: shaOf('c') },
                },
            },
        ]);
    });

    it('a missing token or a failed POST is a warning: the sweep schedule is the fallback', async () => {
        await expect(
            dispatchCompletion({ env: {}, fetchImpl, deploymentId: '1', sha: shaOf('c') }),
        ).resolves.toMatchObject({ status: 'warning' });
        await expect(
            dispatchCompletion({
                env: { CHIPIN_COMPLETION_DISPATCH_TOKEN: 'token' },
                fetchImpl: async () => new Response(null, { status: 500 }),
                deploymentId: '1',
                sha: shaOf('c'),
            }),
        ).resolves.toMatchObject({ status: 'warning' });
    });
});
