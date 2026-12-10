import { onlineManager, type QueryClient } from '@tanstack/react-query';
import { clear, set } from 'idb-keyval';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { currencyCode, fromUnits } from 'shared/money';
import { outboxStateKey } from 'shared/offline/constants';
import { outboxChannelName } from 'shared/offline/outboxChannel';
import { ledgerEntryKey } from 'shared/offline/outboxRegistry';
import {
    appendOutboxOp,
    claimRecreate,
    failedOutboxOps,
    pendingOutboxOps,
    resetOutbox,
} from 'shared/offline/outboxStore';
import { persistCodec } from 'shared/offline/persistCodec';
import { setupMswServer } from 'test/mswServer';
import { storeFailedOps } from 'test/outbox';
import { getDefaultTestQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { toCreateLedgerEntryWire } from '../model/toExpenseWire';
import type { ExpenseDraft } from '../model/types';

import {
    clearUndeliveredConflictNotices,
    type LedgerConflictNotice,
    onLedgerConflictNotice,
} from './conflictDrafts';
import type { LedgerWriteEffects } from './mutations';
import { ledgerOnlineMutationKeys } from './mutations';
import {
    chooseLedgerWritePath,
    createExpenseViaOutbox,
    deleteExpenseViaOutbox,
    ledgerOutboxMutationKeys,
    startLedgerOutbox,
    updateExpenseViaOutbox,
} from './outbox';
import { capabilitiesQueryOptions } from './queries';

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

const expense: ExpenseDraft = {
    groupId: 'group-1',
    description: 'Dinner',
    amount: fromUnits(200_000n, currencyCode('USD')),
    date: 1_717_200_000,
    payerId: 'user-1',
    participantIds: ['user-1', 'user-2'],
    category: 'food',
    sharingMode: { type: 'AUTO' },
};

interface SentRequest {
    line: string;
    headers: Record<string, string | null>;
    body: unknown;
}

// The ledger endpoints; every write answers the entry with the next version ("1", "2", …).
const serveLedger = (): SentRequest[] => {
    const sent: SentRequest[] = [];
    const record = async (request: Request, id: string): Promise<Response> => {
        const text = await request.text();

        sent.push({
            line: `${request.method} ${new URL(request.url).pathname.replace(/^.*\/ledger/, '/ledger')}`,
            headers: {
                'If-Match': request.headers.get('If-Match'),
                'X-Client-Op-Id': request.headers.get('X-Client-Op-Id'),
            },
            body: text ? JSON.parse(text) : null,
        });
        return request.method === 'DELETE'
            ? new HttpResponse(null, { status: 204 })
            : HttpResponse.json({ id, type: 'EXPENSE', version: String(sent.length) });
    };

    server.use(
        http.post('*/ledger/entries', ({ request }) => record(request, 'entry-new')),
        http.patch('*/ledger/entries/:id', ({ request, params }) =>
            record(request, String(params.id)),
        ),
        http.delete('*/ledger/entries/:id', ({ request, params }) =>
            record(request, String(params.id)),
        ),
    );
    return sent;
};

const withCapabilities = (client: QueryClient): void => {
    client.setQueryData(capabilitiesQueryOptions().queryKey, [
        'ledger.clientEntryId',
        'ledger.entryVersion',
        'client.minVersion',
    ]);
};

let client: QueryClient;

// With the flag on: the user's outbox starts as `clientFor` starts it (defaults, then restore).
const startOutbox = (): Promise<unknown> => {
    vi.stubEnv('VITE_FEATURE_OFFLINE_WRITES', 'true');
    return startLedgerOutbox(client, 'user-1', effects);
};

beforeEach(async () => {
    client = mountAsUserClient('user-1', getDefaultTestQueryClient());
    await clear();
});

afterEach(() => {
    onlineManager.setOnline(true);
    resetOutbox();
    vi.unstubAllEnvs();
});

describe('C1-10 two create paths', () => {
    test('flag off (the default): the online path, nothing of the outbox is read or created', () => {
        withCapabilities(client);
        const fetches = vi.spyOn(client, 'prefetchQuery');

        expect(createExpenseViaOutbox(client, { expense })).toBeNull();
        expect(chooseLedgerWritePath(client, { kind: 'create' })).toBe('online');
        expect(fetches).not.toHaveBeenCalled();
        expect(client.getMutationCache().getAll()).toEqual([]);
        expect(pendingOutboxOps()).toEqual([]);
    });

    test('flag on without the backend capabilities: the online path, the capabilities are fetched', () => {
        vi.stubEnv('VITE_FEATURE_OFFLINE_WRITES', 'true');
        const fetches = vi.spyOn(client, 'prefetchQuery').mockResolvedValue(undefined);

        expect(chooseLedgerWritePath(client, { kind: 'create' })).toBe('online');
        expect(fetches).toHaveBeenCalledTimes(1);
    });

    test('flag on: no mutation in the calling code, one op queued, the adopted mutation has the outbox key, no scope, retry false', async () => {
        await startOutbox();
        withCapabilities(client);
        const sent = serveLedger();
        const queue = createExpenseViaOutbox(client, { expense });

        expect(queue).not.toBeNull();
        expect(client.getMutationCache().getAll()).toEqual([]);
        await queue?.();

        const [mutation, ...others] = client.getMutationCache().getAll();

        expect(others).toEqual([]);
        expect(mutation?.options).toMatchObject({
            mutationKey: ledgerOutboxMutationKeys.createExpense,
            networkMode: 'always',
            retry: false,
        });
        expect(mutation?.options.scope).toBeUndefined();
        await vi.waitFor(() => expect(mutation?.state.status).toBe('success'));
        // §2.7: the outbox create carries the client entry id.
        const [create] = sent;

        expect(create?.line).toBe('POST /ledger/entries');
        expect(create?.body).toMatchObject({
            type: 'EXPENSE',
            id: expect.any(String),
            groupId: 'group-1',
            expense: { amount: 20, currency: 'USD' },
        });
        expect(effects.onEntryWritten).toHaveBeenCalledWith(
            { groupId: 'group-1', parentActivityId: undefined, entryId: expect.any(String) },
            client,
        );
        // The removal is its own IndexedDB write after the 2xx.
        await vi.waitFor(() => expect(pendingOutboxOps()).toEqual([]));
    });
});

describe('NET-009 (#1274 R4 SF-1) a queued create answered with a 200 replay', () => {
    // The stored entry the server answers for the create's id (EXP-008: the stored one, whatever
    // the body says now).
    const serveStored = (groupId: string, amount: number): void => {
        server.use(
            http.post('*/ledger/entries', ({ request }) =>
                request.json().then(body =>
                    HttpResponse.json({
                        id: (body as { id: string }).id,
                        type: 'EXPENSE',
                        version: '1',
                        groupId,
                        expense: {
                            amount,
                            currency: 'USD',
                            date: 1_717_200_000,
                            payer: { id: 'user-1' },
                            participants: [{ id: 'user-2' }, { id: 'user-1' }],
                        },
                    }),
                ),
            ),
        );
    };

    // A failed edit of entry-d whose expense was deleted by someone else: "Add as new" of it.
    const storeDeletedEdit = (): Promise<void> =>
        storeFailedOps('user-1', [
            {
                op: {
                    opId: 'op-d',
                    seq: 1,
                    owner: 'user-1',
                    entryKind: 'expense',
                    createdAt: 1,
                    schema: 1,
                    kind: 'updateExpense',
                    entryId: 'entry-d',
                    groupId: 'group-1',
                    parentActivityId: null,
                    baseVersion: '1',
                    patch: { description: 'Dinner' },
                },
                reason: 'deletedRemotely',
                failedAt: 1,
            },
        ]);

    // Queues the create (an "Add as new" one when `isRecreate`) and waits for its answer.
    const sendCreate = async ({ isRecreate = true } = {}): Promise<LedgerConflictNotice[]> => {
        const notices: LedgerConflictNotice[] = [];

        stopNotices = onLedgerConflictNotice(notice => {
            notices.push(notice);
        });
        await storeDeletedEdit();
        await startOutbox();
        withCapabilities(client);
        const claimed = isRecreate ? await claimRecreate('op-d', 'claim-1') : null;
        const recreates = claimed?.status === 'claimed' ? claimed.claim : undefined;

        expect(recreates === undefined).toBe(!isRecreate);
        await createExpenseViaOutbox(client, { expense, ...(recreates && { recreates }) })?.();
        await vi.waitFor(() => expect(effects.onEntryWritten).toHaveBeenCalled());
        return notices;
    };

    let stopNotices = (): void => undefined;

    afterEach(() => {
        stopNotices();
        clearUndeliveredConflictNotices();
    });

    test('NET-009 (#1274 R4 SF-1): a replay that is the same expense is a normal success', async () => {
        serveStored('group-1', 20);
        const notices = await sendCreate();

        expect(notices).toEqual([]);
        expect(effects.onEntryWritten).toHaveBeenCalledWith(
            expect.objectContaining({ groupId: 'group-1' }),
            client,
        );
    });

    test("NET-009 (#1274 R4 SF-1): a replay that differs is told; the op's group and the stored entry's group are read again", async () => {
        serveStored('group-2', 100);
        const notices = await sendCreate();

        expect(notices).toEqual([expect.objectContaining({ kind: 'differentReplay' })]);
        await vi.waitFor(() => expect(effects.onEntryWritten).toHaveBeenCalledTimes(2));
        expect(
            vi.mocked(effects.onEntryWritten).mock.calls.map(([context]) => context.groupId),
        ).toEqual(['group-1', 'group-2']);
    });

    test('NET-009 (#1274 R5): a plain queued create (not "Add as new") answered with another expense raises no notice', async () => {
        serveStored('group-2', 100);
        const notices = await sendCreate({ isRecreate: false });

        expect(notices).toEqual([]);
        expect(effects.onEntryWritten).toHaveBeenCalledTimes(1);
        expect(effects.onEntryWritten).toHaveBeenCalledWith(
            expect.objectContaining({ groupId: 'group-1' }),
            client,
        );
    });

    // A queued create of entry-q as the outbox key stores it, with these extra fields.
    const queuedCreate = (fields: Record<string, unknown>) => ({
        opId: 'op-q',
        seq: 1,
        owner: 'user-1',
        entryKind: 'expense',
        // Recent: an op older than 14 days fails as `stale` on restore.
        createdAt: Date.now(),
        schema: 1,
        kind: 'createExpense',
        entryId: 'entry-q',
        groupId: 'group-1',
        parentActivityId: null,
        draft: toCreateLedgerEntryWire(expense).expense,
        ...fields,
    });

    test.each([
        ['false', false],
        ['a string', 'yes'],
    ])(
        'NET-009 (#1274 R6 N1): a stored create whose `recreated` is %s still reads, and drains as a plain create',
        async (_name, recreated) => {
            serveStored('group-2', 100);
            const notices: LedgerConflictNotice[] = [];

            stopNotices = onLedgerConflictNotice(notice => {
                notices.push(notice);
            });
            await set(
                outboxStateKey('user-1'),
                persistCodec.stringify({
                    nextSeq: 2,
                    ops: [queuedCreate({ recreated })],
                    versions: {},
                    cancelled: [],
                    retryRequested: [],
                    sending: null,
                    conflictDrafts: {},
                }),
            );
            withCapabilities(client);
            await startOutbox();

            await vi.waitFor(() => expect(effects.onEntryWritten).toHaveBeenCalled());
            await vi.waitFor(() => expect(pendingOutboxOps()).toEqual([]));
            expect(failedOutboxOps()).toEqual([]);
            expect(notices).toEqual([]);
            expect(
                vi.mocked(effects.onEntryWritten).mock.calls.map(([context]) => context.groupId),
            ).toEqual(['group-1']);
        },
    );

    test('NET-009 (#1274 R6 S1): another tab\'s "Add as new" answered with a different replay: both groups read again here, no notice', async () => {
        const notices: LedgerConflictNotice[] = [];

        stopNotices = onLedgerConflictNotice(notice => {
            notices.push(notice);
        });
        await startOutbox();
        withCapabilities(client);
        // The drain tab announces the settled op on the user's channel.
        const drainTab = new BroadcastChannel(outboxChannelName('user-1'));

        drainTab.postMessage({
            type: 'settled',
            op: queuedCreate({ recreated: true }),
            result: 'sent',
            entry: {
                id: 'entry-q',
                type: 'EXPENSE',
                version: '1',
                groupId: 'group-2',
                expense: {
                    amount: { __wireDecimal: '100.0000' },
                    currency: 'USD',
                    date: 1_717_200_000,
                    payer: { id: 'user-1' },
                    participants: [{ id: 'user-2' }, { id: 'user-1' }],
                },
            },
        });
        drainTab.close();

        await vi.waitFor(() => expect(effects.onEntryWritten).toHaveBeenCalledTimes(2));
        expect(
            vi.mocked(effects.onEntryWritten).mock.calls.map(([context]) => context.groupId),
        ).toEqual(['group-1', 'group-2']);
        expect(notices).toEqual([]);
    });
});

test('03 §2.1: an edit and a delete go out with If-Match and X-Client-Op-Id, the second with the version of the first', async () => {
    await startOutbox();
    withCapabilities(client);
    client.setQueryData(ledgerEntryKey('entry-x'), { type: 'EXPENSE', version: '41' });
    const sent = serveLedger();

    // Both queued before the first is sent (an IndexedDB append takes longer than a mocked answer;
    // the 2xx entry reaches the cache only with 03-16a).
    onlineManager.setOnline(false);
    await updateExpenseViaOutbox(client, {
        entryId: 'entry-x',
        entry: { description: 'Lunch' },
        groupId: 'group-1',
    })?.();
    await deleteExpenseViaOutbox(client, { entryId: 'entry-x', groupId: 'group-1' })?.();
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(sent).toHaveLength(2));

    const opIds = sent.map(request => request.headers['X-Client-Op-Id']);

    expect(sent).toEqual([
        {
            line: 'PATCH /ledger/entries/entry-x',
            headers: { 'If-Match': '"41"', 'X-Client-Op-Id': expect.any(String) },
            body: { type: 'EXPENSE', expense: { description: 'Lunch' } },
        },
        {
            line: 'DELETE /ledger/entries/entry-x',
            headers: { 'If-Match': '"1"', 'X-Client-Op-Id': expect.any(String) },
            body: null,
        },
    ]);
    expect(new Set(opIds).size).toBe(2);
});

test('03 §2.1/§2.5 (N3, N4): a delete with an unknown version whose entry is gone is a success; the open history is read again', async () => {
    await startOutbox();
    withCapabilities(client);
    // Cached without a version: the outbox asks the server for it.
    client.setQueryData(ledgerEntryKey('entry-x'), { type: 'EXPENSE' });
    const sent: string[] = [];

    server.use(
        http.get('*/ledger/entries/:id', () => {
            sent.push('GET');
            return HttpResponse.json({ code: 'LEDGER.NOT_FOUND' }, { status: 404 });
        }),
        http.delete('*/ledger/entries/:id', () => {
            sent.push('DELETE');
            return new HttpResponse(null, { status: 204 });
        }),
    );

    await deleteExpenseViaOutbox(client, {
        entryId: 'entry-x',
        groupId: 'group-1',
        parentActivityId: 'activity-1',
    })?.();
    await vi.waitFor(() =>
        expect(effects.onEntryWritten).toHaveBeenCalledWith(
            { groupId: 'group-1', parentActivityId: 'activity-1', entryId: 'entry-x' },
            client,
        ),
    );
    expect(sent).toEqual(['GET']);
    expect(failedOutboxOps()).toEqual([]);
    // The removal is its own IndexedDB write after the 2xx.
    await vi.waitFor(() => expect(pendingOutboxOps()).toEqual([]));
});

describe('C2-02 settlement guard', () => {
    test('deleting or editing a settlement takes the online path: 0 outbox ops', () => {
        vi.stubEnv('VITE_FEATURE_OFFLINE_WRITES', 'true');
        withCapabilities(client);
        client.setQueryData(ledgerEntryKey('entry-s'), { type: 'SETTLEMENT', version: '3' });

        expect(chooseLedgerWritePath(client, { kind: 'delete', entryId: 'entry-s' })).toBe(
            'online',
        );
        expect(deleteExpenseViaOutbox(client, { entryId: 'entry-s' })).toBeNull();
        expect(updateExpenseViaOutbox(client, { entryId: 'entry-s', entry: {} })).toBeNull();
        expect(pendingOutboxOps()).toEqual([]);
        expect(ledgerOnlineMutationKeys.deleteEntry).toEqual(['ledger', 'online', 'deleteEntry']);
    });

    test('a queued op of an entry cached as a settlement is moved to failed on adoption and never sent', async () => {
        await startOutbox();
        withCapabilities(client);
        const sent = serveLedger();

        // As another tab would have written it before the entry was known to be a settlement.
        const foreign = await appendOutboxOp(seq => ({
            opId: 'op-settlement',
            seq,
            owner: 'user-1',
            entryKind: 'expense',
            createdAt: 1,
            schema: 1,
            kind: 'deleteExpense',
            entryId: 'entry-s',
            groupId: null,
            parentActivityId: null,
            baseVersion: '3',
        }));

        client.setQueryData(ledgerEntryKey('entry-s'), { type: 'SETTLEMENT', version: '3' });
        await createExpenseViaOutbox(client, { expense })?.();
        await vi.waitFor(() => expect(sent).toHaveLength(1));

        expect(sent.map(request => request.line)).toEqual(['POST /ledger/entries']);
        expect(failedOutboxOps()).toEqual([
            { op: foreign, reason: 'unreadable', failedAt: expect.any(Number) },
        ]);
    });
});
