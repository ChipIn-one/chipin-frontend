import { onlineManager, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { clear, get, set } from 'idb-keyval';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { currencyCode, fromUnits } from 'shared/money';
import { outboxFailedKey, outboxStateKey } from 'shared/offline/constants';
import { stopOutboxDrain } from 'shared/offline/outboxDrain';
import {
    failedOutboxOps,
    notifyOutboxChange,
    pendingOutboxOps,
    RECREATE_CLAIM_TTL_MS,
    RecreateClaimLostError,
    type RecreateClaimRef,
    resetOutbox,
    writeOutbox,
} from 'shared/offline/outboxStore';
import { persistCodec } from 'shared/offline/persistCodec';
import { setupMswServer } from 'test/mswServer';
import { getDefaultTestQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import type { ExpenseDraft } from '../model/types';

import type { LedgerWriteEffects } from './mutations';
import { createExpenseViaOutbox, startLedgerOutbox, updateExpenseViaOutbox } from './outbox';
import {
    claimRecreatedOutboxOp,
    discardOutboxItem,
    discardRecreatedOutboxOp,
    isRecreatableOutboxItem,
    recreatedOutboxExpense,
    releaseRecreatedOutboxOp,
    retryOutboxItem,
    useOutboxOverlay,
} from './outboxOverlay';
import { capabilitiesQueryOptions, ledgerKeys } from './queries';

import 'fake-indexeddb/auto';

vi.mock('helpers/authSession', async importOriginal => ({
    ...(await importOriginal<typeof import('helpers/authSession')>()),
    getAccessTokenUserId: () => 'user-1',
}));

const server = setupMswServer();

const effects: LedgerWriteEffects = {
    onEntryWritten: vi.fn(() => Promise.resolve()),
    onWriteFailed: vi.fn(() => Promise.resolve()),
};

// 30.00 USD split by three: 10.00 each.
const expense: ExpenseDraft = {
    groupId: 'group-1',
    description: 'Dinner',
    amount: fromUnits(300_000n, currencyCode('USD')),
    date: 1_717_200_000,
    payerId: 'user-2',
    participantIds: ['user-1', 'user-2', 'user-3'],
    category: 'food',
    sharingMode: { type: 'AUTO' },
};

const failedRecord = (opId: string, entryId: string, kind: string, reason: string) => ({
    op: {
        opId,
        seq: kind === 'createExpense' ? 1 : 2,
        owner: 'user-1',
        entryKind: 'expense',
        createdAt: Date.now(),
        schema: 1,
        kind,
        entryId,
        groupId: 'group-1',
        parentActivityId: null,
        ...(kind === 'createExpense'
            ? {
                  draft: {
                      description: 'Taxi',
                      amount: { __wireDecimal: '12.0000' },
                      currency: 'USD',
                      date: 1,
                      payerId: 'user-1',
                      participantIds: ['user-1', 'user-2'],
                      sharingMode: { type: 'AUTO' },
                  },
              }
            : { baseVersion: '1', patch: { description: 'Taxi home' } }),
    },
    reason,
    failedAt: Date.now(),
});

let client: QueryClient;

const startOutbox = (): Promise<unknown> => {
    vi.stubEnv('VITE_FEATURE_OFFLINE_WRITES', 'true');
    client.setQueryData(capabilitiesQueryOptions().queryKey, [
        'ledger.clientEntryId',
        'ledger.entryVersion',
        'client.minVersion',
    ]);
    return startLedgerOutbox(client, 'user-1', effects);
};

const queueCreate = (entryId: string): Promise<void> => {
    const queue = createExpenseViaOutbox(client, { expense, clientEntryId: entryId });

    if (!queue) {
        throw new Error('Expected the outbox path');
    }
    return queue();
};

const queueEdit = (entryId: string, description: string): Promise<void> => {
    const queue = updateExpenseViaOutbox(client, { entryId, entry: { description } });

    if (!queue) {
        throw new Error('Expected the outbox path');
    }
    return queue();
};

const opIds = (): string[] => pendingOutboxOps().map(({ opId }) => opId);

// #1274 S4: an "Add as new" save claims the failed edit before it creates the expense.
const claimOf = async (opId = 'op-d'): Promise<RecreateClaimRef> => {
    const outcome = await claimRecreatedOutboxOp(opId);

    if (outcome.status !== 'claimed' || outcome.claim === null) {
        throw new Error(`Expected the claim, got ${outcome.status}`);
    }
    return outcome.claim;
};

beforeEach(async () => {
    client = mountAsUserClient('user-1', getDefaultTestQueryClient());
    await clear();
});

afterEach(async () => {
    await stopOutboxDrain();
    onlineManager.setOnline(true);
    resetOutbox();
    vi.unstubAllEnvs();
});

describe('03-16a part B flag off = master', () => {
    test('the overlay is the constant empty view and re-renders on no outbox change', () => {
        let renders = 0;
        const { result } = renderHook(() => {
            renders += 1;
            return useOutboxOverlay();
        });
        const first = result.current;

        act(() => {
            notifyOutboxChange();
        });
        expect(renders).toBe(1);
        expect(result.current).toBe(first);
        expect(first).toMatchObject({ restore: 'off', count: 0, pending: [], failed: [] });
    });
});

describe('03-16a part B overlay', () => {
    test('a queued create shows with its status, amount and "your share" (split, §3)', async () => {
        await startOutbox();
        onlineManager.setOnline(false);
        const { result } = renderHook(useOutboxOverlay);

        await act(() => queueCreate('entry-a'));

        await waitFor(() => {
            expect(result.current.count).toBe(1);
        });
        const [item] = result.current.pending;

        expect(item).toMatchObject({
            entryId: 'entry-a',
            kind: 'createExpense',
            description: 'Dinner',
            relatedOpIds: [],
            canCancel: true,
        });
        expect(item?.amount?.minor).toBe(300_000n);
        expect(item?.share?.minor).toBe(100_000n);
        expect(result.current.pendingCreates.has('entry-a')).toBe(true);
        expect(['queued', 'waiting-network']).toContain(item?.status);
    });

    test('a discard of a queued create removes it; the overlay re-renders', async () => {
        await startOutbox();
        onlineManager.setOnline(false);
        const { result } = renderHook(useOutboxOverlay);

        await act(() => queueCreate('entry-a'));
        await waitFor(() => {
            expect(result.current.pending).toHaveLength(1);
        });
        const [item] = result.current.pending;

        if (!item) {
            throw new Error('Expected a pending item');
        }
        await act(() => discardOutboxItem(client, item));

        await waitFor(() => {
            expect(result.current.count).toBe(0);
        });
        expect(pendingOutboxOps()).toEqual([]);
    });

    test('C2-15: a failed create lists the edit of its entry as related; its discard cancels both', async () => {
        await set(
            outboxFailedKey('user-1'),
            persistCodec.stringify([
                failedRecord('op-create', 'entry-c', 'createExpense', 'validation'),
                failedRecord('op-edit', 'entry-c', 'updateExpense', 'rejected'),
            ]),
        );
        await startOutbox();
        const { result } = renderHook(useOutboxOverlay);

        await waitFor(() => {
            expect(result.current.failed).toHaveLength(2);
        });
        const create = result.current.failed.find(({ opId }) => opId === 'op-create');

        expect(create).toMatchObject({
            reason: 'validation',
            relatedOpIds: ['op-edit'],
            canRetry: true,
            isRetrying: false,
            description: 'Taxi',
        });
        expect(create?.share?.minor).toBe(60_000n);
        if (!create) {
            throw new Error('Expected the failed create');
        }
        await act(() => discardOutboxItem(client, create));

        await waitFor(() => {
            expect(result.current.count).toBe(0);
        });
        expect(failedOutboxOps()).toEqual([]);
    });

    test('Retry of a failed op requests it once; the overlay shows it retrying', async () => {
        await set(
            outboxFailedKey('user-1'),
            persistCodec.stringify([
                failedRecord('op-edit', 'entry-c', 'updateExpense', 'forbidden'),
            ]),
        );
        onlineManager.setOnline(false);
        await startOutbox();
        const { result } = renderHook(useOutboxOverlay);

        await waitFor(() => {
            expect(result.current.failed).toHaveLength(1);
        });
        const [failed] = result.current.failed;

        if (!failed) {
            throw new Error('Expected the failed edit');
        }
        await expect(act(() => retryOutboxItem(failed))).resolves.toBe(true);
        await waitFor(() => {
            expect(result.current.failed[0]?.isRetrying ?? true).toBe(true);
        });
    });
});

describe('03-16a part B R1 M1/L1: a create is cancelled with its entry, all or nothing', () => {
    // A queued create of `entry-a` and one edit of it, offline; the create's item as rendered.
    const queueCreateAndEdit = async () => {
        await startOutbox();
        onlineManager.setOnline(false);
        const { result } = renderHook(useOutboxOverlay);

        await act(() => queueCreate('entry-a'));
        await act(() => queueEdit('entry-a', 'Dinner, edited'));
        await waitFor(() => {
            expect(result.current.pending).toHaveLength(2);
        });
        const create = result.current.pending.find(({ kind }) => kind === 'createExpense');

        if (!create) {
            throw new Error('Expected the pending create');
        }
        return { create, before: opIds() };
    };

    test('the create claimed (being sent) between render and confirm: nothing is cancelled', async () => {
        const { create, before } = await queueCreateAndEdit();

        // Another tab claims the create after this tab rendered its row.
        await writeOutbox(draft => {
            draft.sending = { opId: create.opId, session: 'another-tab' };
        });

        await expect(discardOutboxItem(client, create)).resolves.toBe(false);
        expect(opIds()).toEqual(before);

        // R2 N3: the claim ends (that tab let go of it) and the network is back: the create is
        // sent, then its edit with the version the create answered.
        const sent: string[] = [];

        server.use(
            http.post('*/ledger/entries', () => {
                sent.push('POST');
                return HttpResponse.json({ id: 'entry-a', type: 'EXPENSE', version: '1' });
            }),
            http.patch('*/ledger/entries/:id', ({ request, params }) => {
                sent.push(`PATCH ${String(params.id)} ${request.headers.get('If-Match')}`);
                return HttpResponse.json({ id: 'entry-a', type: 'EXPENSE', version: '2' });
            }),
        );
        await writeOutbox(draft => {
            draft.sending = null;
        });
        onlineManager.setOnline(true);
        await waitFor(() => {
            expect(sent).toEqual(['POST', 'PATCH entry-a "1"']);
        });
        await waitFor(() => {
            expect(opIds()).toEqual([]);
        });
    });

    test('the create already sent and removed before confirm: its edit is kept', async () => {
        const { create, before } = await queueCreateAndEdit();

        await writeOutbox(draft => {
            draft.ops = draft.ops.filter(({ opId }) => opId !== create.opId);
        });

        await expect(discardOutboxItem(client, create)).resolves.toBe(false);
        expect(opIds()).toEqual(before.filter(opId => opId !== create.opId));
    });

    test('an edit appended after the row was rendered is cancelled with the create', async () => {
        await startOutbox();
        onlineManager.setOnline(false);
        const { result } = renderHook(useOutboxOverlay);

        await act(() => queueCreate('entry-a'));
        await waitFor(() => {
            expect(result.current.pending).toHaveLength(1);
        });
        const [create] = result.current.pending;

        if (!create) {
            throw new Error('Expected the pending create');
        }
        expect(create.relatedOpIds).toEqual([]);
        await act(() => queueEdit('entry-a', 'Dinner, edited'));

        await expect(act(() => discardOutboxItem(client, create))).resolves.toBe(true);
        expect(opIds()).toEqual([]);
        // R1 N4: no optimistic entry of a create that will not exist.
        expect(client.getQueryData(ledgerKeys.entry('entry-a'))).toBeUndefined();
    });
});

describe('03-16a part B R1 L2: unreadable and blocked', () => {
    test('an unreadable record counts toward the badge; an op behind a failed record is blocked', async () => {
        await set(
            outboxFailedKey('user-1'),
            persistCodec.stringify([
                failedRecord('op-create', 'entry-c', 'createExpense', 'validation'),
                { op: { entryId: 'entry-u' }, reason: 'validation', failedAt: 1 },
            ]),
        );
        await startOutbox();
        onlineManager.setOnline(false);
        client.setQueryData(ledgerKeys.entry('entry-c'), {
            id: 'entry-c',
            type: 'EXPENSE',
            version: '1',
            groupId: 'group-1',
            expense: null,
        });
        const { result } = renderHook(useOutboxOverlay);

        await act(() => queueEdit('entry-c', 'Taxi home'));

        await waitFor(() => {
            expect(result.current.pending).toHaveLength(1);
        });
        expect(result.current.unreadableCount).toBe(1);
        expect(result.current.count).toBe(3);
        expect(result.current.pending[0]?.status).toBe('blocked');
    });
});

test('03-16a part B R1 N4: a cancelled edit has its cached entry read again', async () => {
    await startOutbox();
    onlineManager.setOnline(false);
    client.setQueryData(ledgerKeys.entry('entry-e'), {
        id: 'entry-e',
        type: 'EXPENSE',
        version: '1',
        groupId: 'group-1',
        expense: null,
    });
    const { result } = renderHook(useOutboxOverlay);

    await act(() => queueEdit('entry-e', 'Edited'));
    await waitFor(() => {
        expect(result.current.pending).toHaveLength(1);
    });
    const [edit] = result.current.pending;

    if (!edit) {
        throw new Error('Expected the pending edit');
    }
    await expect(act(() => discardOutboxItem(client, edit))).resolves.toBe(true);
    expect(client.getQueryState(ledgerKeys.entry('entry-e'))?.isInvalidated).toBe(true);
});

// 03-16a part C (R1 L4, M2): the groups a group settle-up is refused for.
test('queuedGroupIds: the groups of pending and failed ops; not a personal op, not an unreadable record', async () => {
    const pendingOp = (seq: number, groupId: string | null) => ({
        ...failedRecord(`op-p${seq}`, `entry-p${seq}`, 'createExpense', 'validation').op,
        seq,
        groupId,
    });

    await set(
        outboxStateKey('user-1'),
        persistCodec.stringify({
            nextSeq: 10,
            ops: [pendingOp(3, 'group-pending'), pendingOp(4, null)],
            versions: {},
            cancelled: [],
            retryRequested: [],
            sending: null,
            conflictDrafts: {},
        }),
    );
    await set(
        outboxFailedKey('user-1'),
        persistCodec.stringify([
            {
                ...failedRecord('op-f', 'entry-f', 'createExpense', 'validation'),
                op: {
                    ...failedRecord('op-f', 'entry-f', 'createExpense', 'validation').op,
                    groupId: 'group-failed',
                },
            },
            // An op of a newer build that names a group: unreadable here.
            {
                op: { entryId: 'entry-u', groupId: 'group-unreadable' },
                reason: 'validation',
                failedAt: 1,
            },
        ]),
    );
    await startOutbox();
    onlineManager.setOnline(false);
    const { result } = renderHook(useOutboxOverlay);

    await waitFor(() => {
        expect(result.current.restore).toBe('ok');
    });
    expect(result.current.count).toBe(4);
    expect(result.current.unreadableCount).toBe(1);
    expect([...result.current.queuedGroupIds].sort()).toEqual(['group-failed', 'group-pending']);
});

test('03-16b conflict drafts: listed, counted with the ops (badge, limit), their group queued', async () => {
    await set(
        outboxStateKey('user-1'),
        persistCodec.stringify({
            nextSeq: 1,
            ops: [],
            versions: {},
            cancelled: [],
            retryRequested: [],
            sending: null,
            conflictDrafts: {
                'entry-d': {
                    entryId: 'entry-d',
                    groupId: 'group-draft',
                    parentActivityId: 'activity-d',
                    fields: { description: 'Mine', category: 'food' },
                    createdAt: 3,
                },
            },
        }),
    );
    await startOutbox();
    onlineManager.setOnline(false);
    const { result } = renderHook(useOutboxOverlay);

    await waitFor(() => {
        expect(result.current.restore).toBe('ok');
    });
    expect(result.current.conflictDrafts).toEqual([
        {
            entryId: 'entry-d',
            groupId: 'group-draft',
            parentActivityId: 'activity-d',
            description: 'Mine',
            createdAt: 3,
        },
    ]);
    expect([...result.current.conflictDraftEntryIds]).toEqual(['entry-d']);
    expect(result.current.count).toBe(1);
    expect([...result.current.queuedGroupIds]).toEqual(['group-draft']);
});

describe('NET-009 (#1140) "Add as new" for a failed edit whose expense was deleted remotely', () => {
    // entry-d: 30.00 USD between user-1 and user-2 as cached; its edit changed the description.
    const cacheEntry = (): void => {
        client.setQueryData(ledgerKeys.entry('entry-d'), {
            id: 'entry-d',
            type: 'EXPENSE',
            version: '1',
            updatedAt: 1,
            groupId: 'group-1',
            expense: {
                description: 'Taxi',
                amount: fromUnits(300_000n, currencyCode('USD')),
                category: 'transport',
                date: 1_717_200_000,
                payerId: 'user-2',
                participantIds: ['user-1', 'user-2'],
            },
        });
    };

    const failedItems = async (
        reason: string,
        kind = 'updateExpense',
        opFields: Record<string, unknown> = {},
    ) => {
        const record = failedRecord('op-d', 'entry-d', kind, reason);

        await set(
            outboxFailedKey('user-1'),
            persistCodec.stringify([{ ...record, op: { ...record.op, ...opFields } }]),
        );
        onlineManager.setOnline(false);
        await startOutbox();
        const { result } = renderHook(useOutboxOverlay);

        await waitFor(() => {
            expect(result.current.failed).toHaveLength(1);
        });
        const [failed] = result.current.failed;

        if (!failed) {
            throw new Error('Expected the failed op');
        }
        return { failed, result };
    };

    test('NET-009: only a failed edit with deletedRemotely is recreatable', async () => {
        const { failed } = await failedItems('deletedRemotely');

        expect(isRecreatableOutboxItem(failed)).toBe(true);
        expect(isRecreatableOutboxItem({ ...failed, reason: 'rejected' })).toBe(false);
        expect(isRecreatableOutboxItem({ ...failed, reason: 'stale' })).toBe(false);
        expect(isRecreatableOutboxItem({ ...failed, kind: 'createExpense' })).toBe(false);
        expect(isRecreatableOutboxItem({ ...failed, canRetry: false })).toBe(false);
    });

    test('NET-009: the new expense is the cached entry with the queued patch applied', async () => {
        const { failed } = await failedItems('deletedRemotely');

        expect(recreatedOutboxExpense(client, failed)).toBeNull();
        cacheEntry();
        expect(recreatedOutboxExpense(client, failed)).toEqual({
            groupId: 'group-1',
            description: 'Taxi home',
            amount: fromUnits(300_000n, currencyCode('USD')),
            date: 1_717_200_000,
            payerId: 'user-2',
            participantIds: ['user-1', 'user-2'],
            category: 'transport',
            sharingMode: { type: 'AUTO' },
        });
    });

    test('NET-009 (M2): a queued edit keeps the cached expense with the shares the form opened with', async () => {
        cacheEntry();
        await startOutbox();
        onlineManager.setOnline(false);
        const queue = updateExpenseViaOutbox(client, {
            entryId: 'entry-d',
            entry: { description: 'Taxi home' },
            baseSplit: {
                amount: fromUnits(300_000n, currencyCode('USD')),
                participantIds: ['user-1', 'user-2'],
                sharingMode: { type: 'SHARES', shares: { 'user-1': '2', 'user-2': '1' } },
            },
        });

        await act(() => queue?.());

        expect(pendingOutboxOps()).toEqual([
            expect.objectContaining({
                kind: 'updateExpense',
                snapshot: {
                    groupId: 'group-1',
                    description: 'Taxi',
                    amount: { __wireDecimal: '30.0000' },
                    currency: 'USD',
                    date: 1_717_200_000,
                    payerId: 'user-2',
                    participantIds: ['user-1', 'user-2'],
                    category: 'transport',
                    shares: {
                        'user-1': { __wireDecimal: '20.0000' },
                        'user-2': { __wireDecimal: '10.0000' },
                    },
                },
            }),
        ]);
    });

    test('NET-009 (M2, B2): the stored snapshot is the copy without a cached entry (an app reload)', async () => {
        const { failed } = await failedItems('deletedRemotely', 'updateExpense', {
            patch: { currency: 'EUR' },
            snapshot: {
                groupId: null,
                description: 'Taxi',
                amount: { __wireDecimal: '30.0000' },
                currency: 'USD',
                date: 1_717_200_000,
                payerId: 'user-2',
                participantIds: ['user-1', 'user-2'],
                category: 'transport',
                shares: {
                    'user-1': { __wireDecimal: '20.0000' },
                    'user-2': { __wireDecimal: '10.0000' },
                },
            },
        });
        const eur = (minor: bigint) => fromUnits(minor, currencyCode('EUR'));

        expect(client.getQueryData(ledgerKeys.entry('entry-d'))).toBeUndefined();
        expect(recreatedOutboxExpense(client, failed)).toEqual({
            description: 'Taxi',
            amount: eur(300_000n),
            date: 1_717_200_000,
            payerId: 'user-2',
            participantIds: ['user-1', 'user-2'],
            category: 'transport',
            sharingMode: {
                type: 'EXACT',
                customShares: { 'user-1': eur(200_000n), 'user-2': eur(100_000n) },
            },
        });
    });

    test('NET-009: an unreadable stored snapshot falls back to the cached entry', async () => {
        const { failed } = await failedItems('deletedRemotely', 'updateExpense', {
            snapshot: { amount: 'not money' },
        });

        expect(recreatedOutboxExpense(client, failed)).toBeNull();
        cacheEntry();
        expect(recreatedOutboxExpense(client, failed)?.description).toBe('Taxi home');
    });

    test('NET-009: another failure gives no new expense', async () => {
        cacheEntry();
        const { failed } = await failedItems('rejected');

        expect(recreatedOutboxExpense(client, failed)).toBeNull();
    });

    test('NET-009: once saved, the failed edit leaves the outbox and its entry the cache', async () => {
        cacheEntry();
        const { result } = await failedItems('deletedRemotely');

        const claim = await claimOf();

        await expect(act(() => discardRecreatedOutboxOp(client, claim))).resolves.toBe(true);
        await waitFor(() => {
            expect(result.current.count).toBe(0);
        });
        expect(failedOutboxOps()).toEqual([]);
        expect(client.getQueryData(ledgerKeys.entry('entry-d'))).toBeUndefined();
        // L3: already gone (another tab discarded it) still counts as gone.
        await expect(act(() => discardRecreatedOutboxOp(client, claim))).resolves.toBe(true);
    });

    test('NET-009: flag off there is no failed edit left', async () => {
        await expect(discardRecreatedOutboxOp(client, null)).resolves.toBe(true);
    });
});

// #1274 prerequisites (R2 of #1276): F1 an unreadable snapshot value, F2 the later edits of a
// recreated expense, F3 a Retry of the deleted edit from another tab.
describe('NET-009 (#1274) "Add as new" hardening', () => {
    const cacheEntry = (): void => {
        client.setQueryData(ledgerKeys.entry('entry-d'), {
            id: 'entry-d',
            type: 'EXPENSE',
            version: '1',
            updatedAt: 1,
            groupId: 'group-1',
            expense: {
                description: 'Taxi',
                amount: fromUnits(300_000n, currencyCode('USD')),
                category: 'transport',
                date: 1_717_200_000,
                payerId: 'user-2',
                participantIds: ['user-1', 'user-2'],
            },
        });
    };

    // A later edit of `entryId` (seq 3+), queued after the failed one (seq 2).
    const laterEdit = (opId: string, seq: number, entryId: string, patch: object) => ({
        ...failedRecord(opId, entryId, 'updateExpense', 'rejected').op,
        seq,
        patch,
    });

    // A later delete of `entryId`, queued after the failed edit.
    const laterDelete = (opId: string, seq: number, entryId: string) => {
        const { patch: _patch, ...op } = laterEdit(opId, seq, entryId, {});

        return { ...op, kind: 'deleteExpense' };
    };

    const storeOutbox = async ({
        opFields = {},
        pending = [],
        retryRequested = [],
        otherFailed = [],
        recreating,
    }: {
        opFields?: Record<string, unknown>;
        pending?: readonly unknown[];
        retryRequested?: readonly string[];
        otherFailed?: readonly unknown[];
        recreating?: Record<string, unknown>;
    }): Promise<void> => {
        const record = failedRecord('op-d', 'entry-d', 'updateExpense', 'deletedRemotely');

        await set(
            outboxStateKey('user-1'),
            persistCodec.stringify({
                nextSeq: 10,
                ops: pending,
                versions: {},
                cancelled: [],
                retryRequested,
                sending: null,
                conflictDrafts: {},
                ...(recreating && { recreating }),
            }),
        );
        await set(
            outboxFailedKey('user-1'),
            persistCodec.stringify([
                { ...record, op: { ...record.op, ...opFields } },
                ...otherFailed,
            ]),
        );
    };

    const failedItem = async (failedCount = 1) => {
        await startOutbox();
        const { result } = renderHook(useOutboxOverlay);

        await waitFor(() => {
            expect(result.current.failed).toHaveLength(failedCount);
        });
        const failed = result.current.failed.find(({ opId }) => opId === 'op-d');

        if (!failed) {
            throw new Error('Expected the failed op');
        }
        return { failed, result };
    };

    test.each([
        ['null', null],
        ['an array', []],
    ])(
        'NET-009 (F1): a stored snapshot that is %s keeps the op readable; the cached entry is the copy',
        async (_name, snapshot) => {
            onlineManager.setOnline(false);
            await storeOutbox({ opFields: { snapshot } });
            const { failed, result } = await failedItem();

            expect(result.current.unreadableCount).toBe(0);
            expect(failed).toMatchObject({ reason: 'deletedRemotely', canRetry: true });
            expect(isRecreatableOutboxItem(failed)).toBe(true);
            expect(recreatedOutboxExpense(client, failed)).toBeNull();
            cacheEntry();
            expect(recreatedOutboxExpense(client, failed)?.description).toBe('Taxi home');
        },
    );

    test('NET-009 (F2): the later queued edits of the expense are in the new expense and leave the outbox with the failed edit', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({
            pending: [
                laterEdit('op-e', 3, 'entry-d', { category: 'food' }),
                laterEdit('op-f', 4, 'entry-d', { description: 'Taxi to the airport' }),
                laterEdit('op-other', 5, 'entry-x', { description: 'Other' }),
            ],
        });
        const { failed, result } = await failedItem();

        expect(
            result.current.pending.map(({ opId, status }) => [opId, status === 'blocked']),
        ).toEqual([
            ['op-e', true],
            ['op-f', true],
            ['op-other', false],
        ]);
        expect(recreatedOutboxExpense(client, failed)).toMatchObject({
            description: 'Taxi to the airport',
            category: 'food',
        });

        const claim = await claimOf();

        await expect(act(() => discardRecreatedOutboxOp(client, claim))).resolves.toBe(true);

        expect(failedOutboxOps()).toEqual([]);
        expect(opIds()).toEqual(['op-other']);
        await waitFor(() => {
            expect(result.current.count).toBe(1);
        });
    });

    test('NET-009 (F2): a later edit being sent (claimed by another tab) is refused: the old change is still to discard', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({ pending: [laterEdit('op-e', 3, 'entry-d', { category: 'food' })] });
        await failedItem();
        await writeOutbox(draft => {
            draft.sending = { opId: 'op-e', session: 'another-tab' };
        });

        const claim = await claimOf();

        await expect(act(() => discardRecreatedOutboxOp(client, claim))).resolves.toBe(false);
        expect(failedOutboxOps()).toEqual([]);
        expect(opIds()).toEqual(['op-e']);
    });

    test('NET-009 (F3): a Retry of the deleted edit (any tab) is refused, so "Add as new" is the only write', async () => {
        const sent: string[] = [];

        server.use(
            http.patch('*/ledger/entries/:id', ({ params }) => {
                sent.push(`PATCH ${String(params.id)}`);
                return HttpResponse.json({ code: 'LEDGER.NOT_FOUND' }, { status: 404 });
            }),
        );
        cacheEntry();
        await storeOutbox({});
        const { failed, result } = await failedItem();

        await expect(act(() => retryOutboxItem(failed))).resolves.toBe(false);
        expect(result.current.failed[0]?.isRetrying).toBe(false);

        const claim = await claimOf();

        await expect(act(() => discardRecreatedOutboxOp(client, claim))).resolves.toBe(true);
        expect(failedOutboxOps()).toEqual([]);
        expect(sent).toEqual([]);
    });

    test('NET-009 (F3): a stored Retry request of the deleted edit is never sent', async () => {
        const sent: string[] = [];

        server.use(
            http.patch('*/ledger/entries/:id', ({ params }) => {
                sent.push(`PATCH ${String(params.id)}`);
                return HttpResponse.json({ code: 'LEDGER.NOT_FOUND' }, { status: 404 });
            }),
        );
        await storeOutbox({ retryRequested: ['op-d'] });
        const { result } = await failedItem();

        expect(result.current.failed[0]).toMatchObject({
            reason: 'deletedRemotely',
            isRetrying: false,
        });
        // The drain settles what it adopted; nothing of the deleted edit goes out.
        await new Promise(resolve => {
            setTimeout(resolve, 50);
        });
        expect(sent).toEqual([]);
        expect(failedOutboxOps().map(({ op }) => op.opId)).toEqual(['op-d']);
    });

    test('NET-009 (#1274 S1): a delete queued after the deleted edit: no "Add as new"; Discard lets the delete finish', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({
            pending: [
                laterEdit('op-e', 3, 'entry-d', { category: 'food' }),
                laterDelete('op-del', 4, 'entry-d'),
            ],
        });
        const { failed, result } = await failedItem();

        expect(isRecreatableOutboxItem(failed)).toBe(true);
        expect(recreatedOutboxExpense(client, failed)).toBeNull();
        // The confirmation names the later edit, not the delete (it still goes out: a no-op, 204 or 404).
        expect(failed.relatedOpIds).toEqual(['op-e']);

        await expect(act(() => discardOutboxItem(client, failed))).resolves.toBe(true);
        expect(failedOutboxOps()).toEqual([]);
        expect(opIds()).toEqual(['op-del']);
        // No longer blocked behind the failed edit: it is sent once online.
        await waitFor(() => {
            expect(result.current.pending.map(({ opId, status }) => [opId, status])).toEqual([
                ['op-del', 'queued'],
            ]);
        });
    });

    test('NET-009 (#1274 S3): Discard of the deleted edit discards the later queued edits too: none comes back as a new deleted row', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({
            pending: [
                laterEdit('op-e', 3, 'entry-d', { category: 'food' }),
                laterEdit('op-other', 4, 'entry-x', { description: 'Other' }),
            ],
        });
        const { failed, result } = await failedItem();

        expect(failed.relatedOpIds).toEqual(['op-e']);
        await expect(act(() => discardOutboxItem(client, failed))).resolves.toBe(true);

        expect(failedOutboxOps()).toEqual([]);
        expect(opIds()).toEqual(['op-other']);
        await waitFor(() => {
            expect(result.current.count).toBe(1);
        });
    });

    test('NET-009 (#1274 S3): a later edit being sent: the Discard is refused, nothing of the expense is discarded', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({ pending: [laterEdit('op-e', 3, 'entry-d', { category: 'food' })] });
        const { failed } = await failedItem();

        await writeOutbox(draft => {
            draft.sending = { opId: 'op-e', session: 'another-tab' };
        });

        await expect(act(() => discardOutboxItem(client, failed))).resolves.toBe(false);
        expect(failedOutboxOps().map(({ op }) => op.opId)).toEqual(['op-d']);
        expect(opIds()).toEqual(['op-e']);
    });

    test('NET-009 (#1274 L1): "Send anyway" of a later edit of the deleted expense is not offered and refused', async () => {
        const sent: string[] = [];

        server.use(
            http.patch('*/ledger/entries/:id', ({ params }) => {
                sent.push(`PATCH ${String(params.id)}`);
                return HttpResponse.json({ code: 'LEDGER.NOT_FOUND' }, { status: 404 });
            }),
        );
        cacheEntry();
        await storeOutbox({
            otherFailed: [
                {
                    ...failedRecord('op-s', 'entry-d', 'updateExpense', 'stale'),
                    op: laterEdit('op-s', 3, 'entry-d', { category: 'food' }),
                },
            ],
        });
        const { failed, result } = await failedItem(2);
        const stale = result.current.failed.find(({ opId }) => opId === 'op-s');

        // R2 L1: the row offers no Retry for it; the deleted edit keeps its own (for "Add as new").
        expect(stale).toMatchObject({ reason: 'stale', canRetry: false });
        expect(failed.canRetry).toBe(true);
        expect(isRecreatableOutboxItem(failed)).toBe(true);
        if (!stale) {
            throw new Error('Expected the stale op');
        }
        await expect(act(() => retryOutboxItem(stale))).resolves.toBe(false);
        await new Promise(resolve => {
            setTimeout(resolve, 50);
        });
        expect(sent).toEqual([]);
        expect(failedOutboxOps().map(({ op }) => op.opId)).toEqual(['op-d', 'op-s']);
    });

    test('NET-009 (#1274 L2): the failed edit already gone (another tab): the later queued edits still leave with it', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({
            pending: [
                laterEdit('op-e', 3, 'entry-d', { category: 'food' }),
                laterEdit('op-other', 4, 'entry-x', { description: 'Other' }),
            ],
        });
        await failedItem();
        const claim = await claimOf();

        // Another tab removed the failed edit; this tab has not read it yet.
        await set(outboxFailedKey('user-1'), persistCodec.stringify([]));

        await expect(act(() => discardRecreatedOutboxOp(client, claim))).resolves.toBe(true);
        expect(failedOutboxOps()).toEqual([]);
        expect(opIds()).toEqual(['op-other']);
    });

    test('NET-009 (#1274 R2 L2): Discard of the deleted edit already gone (another tab): the later edits leave, the Discard is done', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({
            pending: [
                laterEdit('op-e', 3, 'entry-d', { category: 'food' }),
                laterEdit('op-other', 4, 'entry-x', { description: 'Other' }),
            ],
        });
        const { failed } = await failedItem();
        const invalidate = vi.spyOn(client, 'invalidateQueries');

        // Another tab removed the failed edit; this tab has not read it yet.
        await set(outboxFailedKey('user-1'), persistCodec.stringify([]));

        await expect(act(() => discardOutboxItem(client, failed))).resolves.toBe(true);
        expect(failedOutboxOps()).toEqual([]);
        expect(opIds()).toEqual(['op-other']);
        expect(invalidate).toHaveBeenCalledWith({
            queryKey: ledgerKeys.entry('entry-d'),
            exact: true,
        });
    });

    test('NET-009 (#1274 R2): "Add as new" saved keeps a queued delete of the expense, as Discard does', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({
            pending: [
                laterEdit('op-e', 3, 'entry-d', { category: 'food' }),
                laterDelete('op-del', 4, 'entry-d'),
            ],
        });
        await failedItem();

        const claim = await claimOf();

        await expect(act(() => discardRecreatedOutboxOp(client, claim))).resolves.toBe(true);
        expect(failedOutboxOps()).toEqual([]);
        expect(opIds()).toEqual(['op-del']);
    });

    test('NET-009 (#1274 F2): a split changed by the failed edit and a currency-only later edit merge into the new expense', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({
            opFields: {
                patch: {
                    amount: { __wireDecimal: '40.0000' },
                    participantIds: ['user-1', 'user-2'],
                    sharingMode: {
                        type: 'EXACT',
                        customShares: {
                            'user-1': { __wireDecimal: '25.0000' },
                            'user-2': { __wireDecimal: '15.0000' },
                        },
                    },
                },
            },
            pending: [laterEdit('op-e', 3, 'entry-d', { currency: 'EUR' })],
        });
        const { failed } = await failedItem();
        const eur = (minor: bigint) => fromUnits(minor, currencyCode('EUR'));

        expect(recreatedOutboxExpense(client, failed)).toMatchObject({
            description: 'Taxi',
            amount: eur(400_000n),
            participantIds: ['user-1', 'user-2'],
            sharingMode: {
                type: 'EXACT',
                customShares: { 'user-1': eur(250_000n), 'user-2': eur(150_000n) },
            },
        });
    });

    // #1274 S4: the outbox is shared by every tab and window of the profile; "Add as new" claims
    // the failed edit in the store before it creates the expense.
    const queueRecreate = (claim: RecreateClaimRef, entryId = 'entry-new'): Promise<void> => {
        const queue = createExpenseViaOutbox(client, {
            expense,
            clientEntryId: entryId,
            recreates: claim,
        });

        if (!queue) {
            throw new Error('Expected the outbox path');
        }
        return queue();
    };

    const otherTabClaim = (claimedAt: number) => ({
        'op-d': { claimId: 'other-tab', claimedAt },
    });

    test('NET-009 (#1274 S4): two saves claim the failed edit: the second is refused, so only one creates', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({ pending: [laterEdit('op-e', 3, 'entry-d', { category: 'food' })] });
        const { result } = await failedItem();
        const claim = await claimOf();

        await expect(claimRecreatedOutboxOp('op-d')).resolves.toEqual({ status: 'taken' });
        await waitFor(() => {
            expect(result.current.failed[0]?.recreatingUntil).toEqual(expect.any(Number));
        });

        // The first save queues its create: the same write takes the failed edit and its later
        // edit out of the outbox (no window where both exist).
        await act(() => queueRecreate(claim));
        expect(failedOutboxOps()).toEqual([]);
        expect(pendingOutboxOps()).toEqual([
            expect.objectContaining({ kind: 'createExpense', entryId: 'entry-new' }),
        ]);
        await expect(act(() => discardRecreatedOutboxOp(client, claim))).resolves.toBe(true);
        // A later save (the second tab pressing again) finds nothing to add.
        await expect(claimRecreatedOutboxOp('op-d')).resolves.toEqual({ status: 'gone' });
    });

    test('NET-009 (#1274 S4): a failed create releases the claim: the row is offered again', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({});
        const { result } = await failedItem();
        const claim = await claimOf();

        await act(() => releaseRecreatedOutboxOp(claim));
        await waitFor(() => {
            expect(result.current.failed[0]?.recreatingUntil).toBeNull();
        });
        expect(failedOutboxOps().map(({ op }) => op.opId)).toEqual(['op-d']);
        // Free again: another save may claim it.
        await expect(claimOf()).resolves.toMatchObject({ opId: 'op-d', entryId: 'entry-d' });
    });

    test("NET-009 (#1274 S4): a release never clears another save's claim; a queued create whose claim was taken is refused", async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({ recreating: otherTabClaim(Date.now()) });
        await failedItem();
        const stale = { opId: 'op-d', claimId: 'this-tab', entryId: 'entry-d', seq: 2 };

        await releaseRecreatedOutboxOp(stale);
        await expect(claimRecreatedOutboxOp('op-d')).resolves.toEqual({ status: 'taken' });
        await expect(queueRecreate(stale)).rejects.toBeInstanceOf(RecreateClaimLostError);
        expect(pendingOutboxOps()).toEqual([]);
        expect(failedOutboxOps().map(({ op }) => op.opId)).toEqual(['op-d']);
    });

    test('NET-009 (#1274 S4): a stale save whose expired claim was taken and whose failed edit was added elsewhere queues nothing', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        // This tab's claim, expired (the tab slept past the TTL).
        await storeOutbox({
            recreating: {
                'op-d': { claimId: 'this-tab', claimedAt: Date.now() - RECREATE_CLAIM_TTL_MS - 1 },
            },
        });
        await failedItem();
        const stale = { opId: 'op-d', claimId: 'this-tab', entryId: 'entry-d', seq: 2 };
        // Another tab takes the expired claim and adds the expense: the failed edit leaves.
        const other = await claimOf();

        await expect(act(() => discardRecreatedOutboxOp(client, other))).resolves.toBe(true);
        expect(failedOutboxOps()).toEqual([]);

        // The stale save queues its create: refused, nothing queued (no second create).
        await expect(queueRecreate(stale)).rejects.toMatchObject({
            name: 'RecreateClaimLostError',
            reason: 'gone',
        });
        expect(pendingOutboxOps()).toEqual([]);
    });

    test('NET-009 (#1274 R3 N-5): a malformed stored claim drops only itself; unknown keys of a claim are kept', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        const claimedAt = Date.now();

        await storeOutbox({
            otherFailed: [failedRecord('op-z', 'entry-z', 'updateExpense', 'deletedRemotely')],
            recreating: {
                'op-d': { claimId: 'other-tab', claimedAt, fromNewerBuild: 'kept' },
                'op-z': { claimId: 42 },
            },
        });
        const { failed, result } = await failedItem(2);

        expect(failed.recreatingUntil).toBe(claimedAt + RECREATE_CLAIM_TTL_MS);
        expect(
            result.current.failed.find(({ opId }) => opId === 'op-z')?.recreatingUntil,
        ).toBeNull();

        // The malformed claim is free; the write that claims it keeps the valid claim as read.
        await expect(claimOf('op-z')).resolves.toMatchObject({ opId: 'op-z' });
        const stored = persistCodec.parse(String(await get(outboxStateKey('user-1')))) as {
            recreating?: Record<string, unknown>;
        };

        expect(stored.recreating).toEqual({
            'op-d': { claimId: 'other-tab', claimedAt, fromNewerBuild: 'kept' },
            'op-z': { claimId: expect.any(String), claimedAt: expect.any(Number) },
        });
    });

    test('NET-009 (#1274 S4): an expired claim (a closed tab) counts as free and can be taken', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        await storeOutbox({
            recreating: otherTabClaim(Date.now() - RECREATE_CLAIM_TTL_MS - 1),
        });
        const { failed } = await failedItem();

        expect(failed.recreatingUntil).toBeNull();
        await expect(claimOf()).resolves.toMatchObject({ opId: 'op-d' });
    });

    test('NET-009 (#1274 S4): Discard is refused while another save holds the failed edit; allowed once it is released', async () => {
        onlineManager.setOnline(false);
        cacheEntry();
        const claimedAt = Date.now();

        await storeOutbox({
            pending: [laterEdit('op-e', 3, 'entry-d', { category: 'food' })],
            recreating: otherTabClaim(claimedAt),
        });
        const { failed } = await failedItem();

        expect(failed.recreatingUntil).toBe(claimedAt + RECREATE_CLAIM_TTL_MS);
        await expect(act(() => discardOutboxItem(client, failed))).resolves.toBe(false);
        expect(failedOutboxOps().map(({ op }) => op.opId)).toEqual(['op-d']);
        expect(opIds()).toEqual(['op-e']);

        await releaseRecreatedOutboxOp({
            opId: 'op-d',
            claimId: 'other-tab',
            entryId: 'entry-d',
            seq: 2,
        });
        await expect(act(() => discardOutboxItem(client, failed))).resolves.toBe(true);
        expect(failedOutboxOps()).toEqual([]);
    });
});
