// Helpers for the tests of the PR 4c CI scripts (scripts/workers-receipt.mjs, workers-drift.mjs,
// workers-followup.mjs) in the fake world of world.mjs: the CI context with the read-only Cloudflare client, and a
// release-after-promote.yml run that completes the way GitHub shows it afterwards.

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    createCloudflareRead,
    createContext,
} from '../../../scripts/workers-production-context.mjs';
import { runReceipt } from '../../../scripts/workers-receipt.mjs';

export const WORKERS = Object.freeze(['chipin-app', 'chipin-site', 'chipin-www']);

export const ciContext = world =>
    createContext({
        deps: { ...world.deps, tmpRoot: mkdtempSync(join(tmpdir(), 'workers-ci-test-')) },
        cloudflare: createCloudflareRead({
            fetchImpl: world.deps.fetch,
            token: world.readToken,
            accountId: world.accountId,
        }),
        variables: null,
        q14: world.q14,
    });

export const receiptInputs = overrides => ({
    tag: 'v1.2.0',
    releaseRunId: '200',
    targets: 'app+site',
    kind: 'cutover',
    runId: '7100',
    runAttempt: '1',
    ...overrides,
});

export const promoteAll = (world, versions) => {
    for (const worker of WORKERS) world.deployRaw(worker, [[versions[worker], 100]]);
};

/** Runs the receipt job as its own run and completes that run the way GitHub would. */
export const receiptRun = async (world, overrides = {}) => {
    const values = receiptInputs(overrides);
    world.startReceiptRun(Number(values.runId));
    const before = world.log.length;
    try {
        const result = await runReceipt(ciContext(world), values);
        world.completeReceiptRun(Number(values.runId), world.log.slice(before));
        return result;
    } catch (error) {
        world.completeReceiptRun(Number(values.runId), world.log.slice(before), {
            conclusion: 'failure',
        });
        throw error;
    }
};
