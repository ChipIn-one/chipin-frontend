import { onlineManager, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { activityKeys } from 'entities/activity';
import {
    capabilitiesQueryOptions,
    claimRecreatedOutboxOp,
    discardRecreatedOutboxOp,
    type ExpenseDraftSharingMode,
    ledgerKeys,
    RecreateClaimLostError,
    recreatedEntryId,
} from 'entities/ledger';
import {
    getAuthSessionVersion,
    invalidateAuthSession,
    isAuthSessionSwitchedSince,
} from 'helpers/authSession';
import {
    clearExpenseFormTip,
    clearLocalUserIdentity,
    getExpenseFormTip,
    saveLocalUser,
} from 'helpers/localStorage';
import { toast } from 'helpers/toast';
import {
    LedgerWriteRefusedError,
    startUserLedgerOutbox,
    toastLedgerWriteError,
} from 'hooks/useLedgerMutations';
import { currencyCode, fromUnits } from 'shared/money';
import { onAccessTokenRefreshed, useAuthStore } from 'store/authStore';
import { useConflictDraftStore } from 'store/conflictDraftStore';
import { useCreatedExpenseStore } from 'store/createdExpenseStore';
import type { ExpenseModalEditInitialization, ExpenseModalSource } from 'store/expenseModalStore';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { fakeAccessToken } from 'test/fakeAccessToken';
import { wireGroup } from 'test/groupFixtures';
import { setupMswServer } from 'test/mswServer';
import {
    failedOutboxOps,
    outboxConflictDraft,
    pendingOutboxOps,
    resetOutbox,
    storeConflictDrafts,
    storeFailedOps,
} from 'test/outbox';
import { mountAsUserClient } from 'test/userClient';

import { useExpenseModalOpenChange, useExpenseModalSubmit } from './hooks';

import 'fake-indexeddb/auto';
import 'i18n/index';

vi.mock('helpers/toast', () => ({
    toast: {
        error: vi.fn(),
        success: vi.fn(),
        warning: vi.fn(),
    },
}));

// The real module; `toastLedgerWriteError` is also recorded: its call is the moment the caller got
// the outcome of a rejected write.
vi.mock('hooks/useLedgerMutations', async importOriginal => {
    const actual = await importOriginal<typeof import('hooks/useLedgerMutations')>();

    return { ...actual, toastLedgerWriteError: vi.fn(actual.toastLedgerWriteError) };
});

// The real module; `discardRecreatedOutboxOp` is recorded so a test can make it refuse (L3), and
// `claimRecreatedOutboxOp` so a test can hand the save a stale claim (#1274 R4 N-5).
vi.mock('entities/ledger', async importOriginal => {
    const actual = await importOriginal<typeof import('entities/ledger')>();

    return {
        ...actual,
        claimRecreatedOutboxOp: vi.fn(actual.claimRecreatedOutboxOp),
        discardRecreatedOutboxOp: vi.fn(actual.discardRecreatedOutboxOp),
    };
});

const currentUser = {
    id: 'user-1',
    displayName: 'You',
    picture: null,
};

const friend = {
    id: 'user-2',
    displayName: 'Friend',
    picture: null,
};

const originalSharingMode: ExpenseDraftSharingMode = { type: 'AUTO' };

const editInitialization: ExpenseModalEditInitialization = {
    mode: 'edit',
    source: {
        context: 'friends',
        currentUser,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [],
        knownFriends: [friend],
    },
    targetMode: 'friends',
    groupId: '',
    selectedFriendId: friend.id,
    description: 'Dinner',
    amount: '20',
    currency: 'USD',
    category: 'food',
    paidById: currentUser.id,
    splitMode: 'equal',
    percentShares: { [currentUser.id]: '50', [friend.id]: '50' },
    amountShares: { [currentUser.id]: '0', [friend.id]: '0' },
    shareWeights: { [currentUser.id]: '1', [friend.id]: '1' },
    includedParticipantIds: { [currentUser.id]: true, [friend.id]: true },
    isPercentManuallyEdited: false,
    editContext: {
        entryId: 'entry-1',
        parentActivityId: 'activity-1',
        original: {
            description: 'Dinner',
            amount: fromUnits(200_000n, currencyCode('USD')),
            payerId: currentUser.id,
            participantIds: [currentUser.id, friend.id],
            currency: 'USD',
            category: 'food',
            subcategory: 'restaurants',
            sharingMode: originalSharingMode,
        },
    },
};

const server = setupMswServer();

interface Deferred {
    promise: Promise<void>;
    resolve: () => void;
}

const deferred = (): Deferred => {
    let resolve = (): void => undefined;
    const promise = new Promise<void>(done => {
        resolve = done;
    });

    return { promise, resolve };
};

interface SentWrite {
    method: string;
    path: string;
    body: unknown;
}

const selfFeedKey = activityKeys.self({ view: 'previews' });
const historyKey = activityKeys.children('activity-1');

// The expense history of `activity-1` (`activity.children`) was invalidated on this client.
const isHistoryStale = (client: QueryClient): boolean =>
    client.getQueryState(historyKey)?.isInvalidated === true;

// The user's activity feed (`activity.self`) was invalidated on this client.
const isFeedStale = (client: QueryClient): boolean =>
    client.getQueryState(selfFeedKey)?.isInvalidated === true;

// Records every cancel or invalidation on `client` that targets the user's activity feeds
// (`['activity','self']`), whether or not the client is cleared afterwards.
const watchSelfFeedRefreshes = (client: QueryClient): (() => unknown[]) => {
    const invalidations = vi.spyOn(client, 'invalidateQueries');
    const cancels = vi.spyOn(client, 'cancelQueries');

    return () =>
        [...invalidations.mock.calls, ...cancels.mock.calls].filter(([filters]) => {
            const key = filters?.queryKey;

            return key?.[0] === 'activity' && key[1] === 'self';
        });
};

// Signed in as the current user on its persisted client (the only place ledger writes run), with
// the user's activity feed and the expense history of `activity-1` cached.
const signIn = (): QueryClient => {
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    saveLocalUser({
        id: currentUser.id,
        settings: {
            defaultCurrency: 'USD',
            defaultCategory: 'food',
            timeFormat: '24h',
            language: 'en',
            theme: 'system',
            simplifyDebts: true,
            skipCategory: false,
            soloModeByDefault: false,
            saveGroupExpensesToSolo: false,
            sex: 'male',
        },
    });
    const client = mountAsUserClient(currentUser.id);

    client.setQueryData(selfFeedKey, { pages: [], pageParams: [] });
    client.setQueryData(historyKey, { pages: [], pageParams: [] });
    return client;
};

// The ledger writes, recorded in order; `gate` holds the answer, `status` 400 rejects it. The
// group reads answer the refresh after a group expense.
const serveLedger = ({ gate, status = 200 }: { gate?: Deferred; status?: number } = {}) => {
    const sent: SentWrite[] = [];
    const write = async ({ request }: { request: Request }): Promise<Response> => {
        const body: unknown = await request.json();

        sent.push({
            method: request.method,
            path: new URL(request.url).pathname.replace(/^.*\/ledger/, '/ledger'),
            body,
        });
        await gate?.promise;
        return status === 200
            ? HttpResponse.json({ id: 'entry-1' })
            : HttpResponse.json({ code: 'VALIDATION.INVALID' }, { status });
    };

    server.use(
        http.post('*/ledger/entries', write),
        http.patch('*/ledger/entries/:id', write),
        http.get('*/groups/group-1/activity-previews', () =>
            HttpResponse.json({ items: [], nextCursor: null }),
        ),
        http.get('*/groups/group-1', () => HttpResponse.json(wireGroup('group-1'))),
    );
    return sent;
};

const sourceFor = (
    context: ExpenseModalSource['context'],
    overrides: Partial<ExpenseModalSource> = {},
): ExpenseModalSource => ({
    context,
    currentUser,
    defaultCurrency: 'USD',
    defaultCategory: 'food',
    skipCategory: false,
    groups: [{ id: 'group-1', name: 'Trip', members: [currentUser, friend] }],
    knownFriends: [friend],
    ...overrides,
});

// Opens the create form as the entry point does and fills what the user must type.
const openCreate = (source: ExpenseModalSource): void => {
    const store = useExpenseModalStore.getState();

    store.initialize(source);
    store.setDescription('Dinner');
    store.setAmount('20');
    store.setDate(1_717_200_000);
};

const createdExpense = {
    description: 'Dinner',
    amount: 20,
    date: 1_717_200_000,
    payerId: currentUser.id,
    participantIds: [currentUser.id, friend.id],
    currency: 'USD',
    category: 'food',
    sharingMode: { type: 'AUTO' },
};

const submit = (onClose: () => void = vi.fn()) => {
    const hook = renderHook(() => useExpenseModalSubmit(onClose));

    act(() => {
        hook.result.current.onSubmit();
    });
    return hook;
};

beforeEach(() => {
    useCreatedExpenseStore.getState().reset();
    useExpenseModalStore.getState().reset();
    vi.clearAllMocks();
});

afterEach(() => {
    onlineManager.setOnline(true);
    useExpenseModalStore.getState().reset();
    clearLocalUserIdentity();
    useAuthStore.setState({ status: 'unknown' });
});

test('runs the lifecycle callback when the modal is initially open', () => {
    const onOpenChange = vi.fn();

    renderHook(() => useExpenseModalOpenChange(true, onOpenChange));

    expect(onOpenChange).toHaveBeenCalledTimes(1);
});

test('runs the lifecycle callback when the modal opens', () => {
    const onOpenChange = vi.fn();
    const { rerender } = renderHook(
        ({ isOpened }) => useExpenseModalOpenChange(isOpened, onOpenChange),
        { initialProps: { isOpened: false } },
    );

    expect(onOpenChange).not.toHaveBeenCalled();

    rerender({ isOpened: true });

    expect(onOpenChange).toHaveBeenCalledTimes(1);
});

test('does not rerun when only the callback identity changes', () => {
    const firstOnOpenChange = vi.fn();
    const secondOnOpenChange = vi.fn();
    const { rerender } = renderHook(
        ({ onOpenChange }) => useExpenseModalOpenChange(true, onOpenChange),
        { initialProps: { onOpenChange: firstOnOpenChange } },
    );

    rerender({ onOpenChange: secondOnOpenChange });

    expect(firstOnOpenChange).toHaveBeenCalledTimes(1);
    expect(secondOnOpenChange).not.toHaveBeenCalled();
});

test('creates a group expense from the dashboard: one request, the modal closes with a toast, the feeds reload', async () => {
    const client = signIn();
    const sent = serveLedger();
    const onClose = vi.fn();

    openCreate(sourceFor('dashboard'));
    submit(onClose);

    await waitFor(() => {
        expect(onClose).toHaveBeenCalledOnce();
    });
    expect(sent).toEqual([
        {
            method: 'POST',
            path: '/ledger/entries',
            body: { type: 'EXPENSE', groupId: 'group-1', expense: createdExpense },
        },
    ]);
    expect(toast.success).toHaveBeenCalledWith('Expense added successfully!');
    expect(toast.error).not.toHaveBeenCalled();
    expect(isFeedStale(client)).toBe(true);
});

// NET-009 (#1140), the online path: the same request as any create, its own toast.
const openRecreateOnline = (): void => {
    useExpenseModalStore.getState().openRecreate(
        {
            description: 'Dinner',
            amount: fromUnits(200_000n, currencyCode('USD')),
            date: 1_717_200_000,
            payerId: currentUser.id,
            participantIds: [currentUser.id, friend.id],
            category: 'food',
            sharingMode: { type: 'AUTO' },
        },
        'op-d',
    );
    useExpenseModalStore.getState().initialize(sourceFor('dashboard'));
};

test('NET-009: a create opened by "Add as new" sends one create and says "Saved as a new expense"', async () => {
    signIn();
    const sent = serveLedger();
    const onClose = vi.fn();

    openRecreateOnline();
    submit(onClose);

    await waitFor(() => {
        expect(onClose).toHaveBeenCalledOnce();
    });
    expect(sent).toEqual([
        {
            method: 'POST',
            path: '/ledger/entries',
            body: { type: 'EXPENSE', expense: createdExpense },
        },
    ]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([['Saved as a new expense']]);
    expect(toast.error).not.toHaveBeenCalled();
});

test('NET-009: a failed save of "Add as new" keeps the form on the failed edit', async () => {
    signIn();
    serveLedger({ status: 400 });
    const onClose = vi.fn();

    openRecreateOnline();
    submit(onClose);

    await waitFor(() => {
        expect(toastLedgerWriteError).toHaveBeenCalled();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(useExpenseModalStore.getState().recreatedOpId).toBe('op-d');
});

test('creates an expense from a group page in that group', async () => {
    signIn();
    const sent = serveLedger();
    const onClose = vi.fn();

    openCreate(
        sourceFor('group', {
            groups: [
                { id: 'group-0', name: 'Other', members: [currentUser, friend] },
                { id: 'group-1', name: 'Trip', members: [currentUser, friend] },
            ],
            defaultGroupId: 'group-1',
        }),
    );
    submit(onClose);

    await waitFor(() => {
        expect(onClose).toHaveBeenCalledOnce();
    });
    expect(sent.map(({ body }) => body)).toEqual([
        { type: 'EXPENSE', groupId: 'group-1', expense: createdExpense },
    ]);
    expect(toast.success).toHaveBeenCalledWith('Expense added successfully!');
    // #1180: the saved create names its group for that group page's Done sheet.
    expect(useCreatedExpenseStore.getState().lastCreated?.groupId).toBe('group-1');
    expect(useCreatedExpenseStore.getState().pendingGroupId).toBeNull();
});

test('creates an expense with a friend from the friends page: no group in the request', async () => {
    signIn();
    const sent = serveLedger();
    const onClose = vi.fn();

    openCreate(sourceFor('friends', { preferredFriendId: friend.id }));
    submit(onClose);

    await waitFor(() => {
        expect(onClose).toHaveBeenCalledOnce();
    });
    expect(sent.map(({ body }) => body)).toEqual([{ type: 'EXPENSE', expense: createdExpense }]);
    expect(toast.success).toHaveBeenCalledWith('Expense added successfully!');
    // #1180: no group, nothing for a group page's Done sheet.
    expect(useCreatedExpenseStore.getState().lastCreated).toBeNull();
    expect(useCreatedExpenseStore.getState().pendingGroupId).toBeNull();
});

test('edits an expense from the activity history: a patch of the changed fields, the modal closes with a toast, the history reloads', async () => {
    const client = signIn();
    const sent = serveLedger();
    const onClose = vi.fn();

    useExpenseModalStore.getState().initializeEdit(editInitialization);
    useExpenseModalStore.getState().setDescription('Lunch');
    submit(onClose);

    await waitFor(() => {
        expect(onClose).toHaveBeenCalledOnce();
    });
    expect(sent).toEqual([
        {
            method: 'PATCH',
            path: '/ledger/entries/entry-1',
            body: { type: 'EXPENSE', expense: { description: 'Lunch' } },
        },
    ]);
    expect(toast.success).toHaveBeenCalledWith('Expense updated successfully!');
    expect(isHistoryStale(client)).toBe(true);
});

test('an unchanged edit and an invalid form send nothing', () => {
    signIn();
    const sent = serveLedger();
    const onClose = vi.fn();

    useExpenseModalStore.getState().initializeEdit(editInitialization);
    submit(onClose);
    openCreate(sourceFor('dashboard'));
    useExpenseModalStore.getState().setAmount('');
    submit(onClose);

    expect(sent).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
});

test('a double submit sends one request and shows one toast', async () => {
    signIn();
    const gate = deferred();
    const sent = serveLedger({ gate });
    const onClose = vi.fn();

    openCreate(sourceFor('dashboard'));
    const { result } = submit(onClose);

    act(() => {
        result.current.onSubmit();
    });
    await waitFor(() => {
        expect(result.current.isSubmitting).toBe(true);
    });
    act(() => {
        result.current.onSubmit();
    });
    gate.resolve();

    await waitFor(() => {
        expect(onClose).toHaveBeenCalledOnce();
    });
    await waitFor(() => {
        expect(result.current.isSubmitting).toBe(false);
    });
    expect(sent).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledOnce();
    expect(toast.error).not.toHaveBeenCalled();
});

test('the submitting flag is the mutation state: on while the request runs, off after a failure', async () => {
    signIn();
    const gate = deferred();

    serveLedger({ gate, status: 400 });
    useExpenseModalStore.getState().initializeEdit(editInitialization);
    useExpenseModalStore.getState().setDescription('Lunch');
    const { result } = renderHook(() => useExpenseModalSubmit(vi.fn()));

    expect(result.current.isSubmitting).toBe(false);
    act(() => {
        result.current.onSubmit();
    });
    await waitFor(() => {
        expect(result.current.isSubmitting).toBe(true);
    });
    gate.resolve();
    await waitFor(() => {
        expect(result.current.isSubmitting).toBe(false);
    });
});

test('a failed request keeps the modal open with the form intact and shows the translated API error', async () => {
    const client = signIn();
    const sent = serveLedger({ status: 400 });
    const onClose = vi.fn();

    openCreate(sourceFor('dashboard'));
    const before = useExpenseModalStore.getState();

    submit(onClose);

    await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Validation failed for the request');
    });
    expect(sent).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(useExpenseModalStore.getState()).toEqual(before);
    // #1180: a failed create ends the pending create and records nothing.
    expect(useCreatedExpenseStore.getState().pendingGroupId).toBeNull();
    expect(useCreatedExpenseStore.getState().lastCreated).toBeNull();
    // The views of a rejected write are read again (spec 03 §2.1); the toast does not wait.
    await waitFor(() => {
        expect(isFeedStale(client)).toBe(true);
    });
});

test('USR-117 a saved new expense counts once for the form tip; a failed save does not', async () => {
    clearExpenseFormTip(currentUser.id);
    signIn();
    serveLedger({ status: 400 });
    const onFailClose = vi.fn();

    openCreate(sourceFor('dashboard'));
    submit(onFailClose);
    await waitFor(() => {
        expect(toast.error).toHaveBeenCalled();
    });
    expect(getExpenseFormTip(currentUser.id).savedCount).toBe(0);

    serveLedger();
    const onClose = vi.fn();

    submit(onClose);
    await waitFor(() => {
        expect(onClose).toHaveBeenCalledOnce();
    });
    expect(getExpenseFormTip(currentUser.id)).toEqual({ savedCount: 1, isDismissed: false });
    clearExpenseFormTip(currentUser.id);
});

test('a failed update keeps the edit open with the edited form', async () => {
    signIn();
    serveLedger({ status: 400 });
    const onClose = vi.fn();

    useExpenseModalStore.getState().initializeEdit(editInitialization);
    useExpenseModalStore.getState().setDescription('Lunch');
    submit(onClose);

    await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('Validation failed for the request');
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(useExpenseModalStore.getState().description).toBe('Lunch');
    expect(useExpenseModalStore.getState().mode).toBe('edit');
});

test('an offline submit is refused with a toast: the modal stays open and nothing is sent after the reconnect', async () => {
    signIn();
    const sent = serveLedger();
    const onClose = vi.fn();

    onlineManager.setOnline(false);
    openCreate(sourceFor('dashboard'));
    const { result } = submit(onClose);

    await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('No internet connection');
    });
    act(() => {
        onlineManager.setOnline(true);
    });
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(sent).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
    expect(result.current.isSubmitting).toBe(false);
    expect(useExpenseModalStore.getState().description).toBe('Dinner');
});

test('a signed-out submit is refused: nothing is sent, the modal stays, no toast (the session is over)', async () => {
    const sent = serveLedger();
    const onClose = vi.fn();

    openCreate(sourceFor('dashboard'));
    submit(onClose);
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(sent).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
});

// Another tab switched the account: this tab's token refresh returns the other user's token. The
// auth session version moves as a switch, not a session end, and the previous user's data and client
// go (spec 03 §1.5, #641).
const switchAccountInAnotherTab = (): void => {
    const sessionVersion = getAuthSessionVersion();

    // The data of the next user, which the switch loads: none of it matters here.
    server.use(
        http.get('*/users/*', () => HttpResponse.json({}, { status: 500 })),
        http.get('*/groups', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    act(() => {
        onAccessTokenRefreshed(fakeAccessToken('user-2'));
    });
    expect(getAuthSessionVersion()).toBe(sessionVersion + 1);
    expect(isAuthSessionSwitchedSince(sessionVersion)).toBe(true);
};

// The submit rejected as an ended session: the caller has its outcome, whatever the answer was.
const waitForSessionRefusal = (): Promise<void> =>
    waitFor(() => {
        expect(toastLedgerWriteError).toHaveBeenCalledWith(
            new LedgerWriteRefusedError('session'),
            expect.any(String),
        );
    });

describe.each<[string, () => void]>([
    ['a sign-out', invalidateAuthSession],
    ['an account switch in another tab', switchAccountInAnotherTab],
])('a submit answered after %s', (_name, endSession) => {
    test.each<[string, number]>([
        ['saved', 200],
        ['rejected', 400],
    ])(
        'a %s expense shows no toast and does not close the modal of the next session',
        async (_outcome, status) => {
            const selfFeedRefreshes = watchSelfFeedRefreshes(signIn());
            const gate = deferred();
            const sent = serveLedger({ gate, status });
            const onClose = vi.fn();

            openCreate(sourceFor('dashboard'));
            const { result } = submit(onClose);

            await waitFor(() => {
                expect(sent).toHaveLength(1);
            });
            endSession();
            gate.resolve();
            await waitForSessionRefusal();
            expect(result.current.isSubmitting).toBe(false);

            expect(onClose).not.toHaveBeenCalled();
            expect(toast.success).not.toHaveBeenCalled();
            expect(toast.error).not.toHaveBeenCalled();
            expect(selfFeedRefreshes()).toEqual([]);
        },
    );

    test('an edit answered then shows no toast and does not close the modal either', async () => {
        const client = signIn();
        const gate = deferred();
        const sent = serveLedger({ gate });
        const onClose = vi.fn();

        useExpenseModalStore.getState().initializeEdit(editInitialization);
        useExpenseModalStore.getState().setDescription('Lunch');
        submit(onClose);

        await waitFor(() => {
            expect(sent).toHaveLength(1);
        });
        endSession();
        gate.resolve();
        await waitForSessionRefusal();

        expect(onClose).not.toHaveBeenCalled();
        expect(toast.success).not.toHaveBeenCalled();
        expect(toast.error).not.toHaveBeenCalled();
        expect(isHistoryStale(client)).toBe(false);
    });
});

describe('03-16a with offline writes on', () => {
    const signInWithOutbox = async (): Promise<QueryClient> => {
        vi.stubEnv('VITE_FEATURE_OFFLINE_WRITES', 'true');
        const client = signIn();

        await clear();
        await startUserLedgerOutbox(client, currentUser.id);
        client.setQueryData(capabilitiesQueryOptions().queryKey, [
            'ledger.clientEntryId',
            'ledger.entryVersion',
            'client.minVersion',
        ]);
        return client;
    };

    afterEach(() => {
        resetOutbox();
        vi.unstubAllEnvs();
    });

    test('03-15b R1 L5: a queued create shows one toast, the outbox one; the form says nothing of a created expense', async () => {
        await signInWithOutbox();
        const sent = serveLedger();
        const onClose = vi.fn();

        onlineManager.setOnline(false);
        openCreate(sourceFor('dashboard'));
        submit(onClose);

        await waitFor(() => {
            expect(onClose).toHaveBeenCalledOnce();
        });
        expect(vi.mocked(toast.success).mock.calls).toEqual([
            ['Saved, we will send it when the network is back'],
        ]);
        expect(toast.error).not.toHaveBeenCalled();
        expect(sent).toEqual([]);
    });

    test('§2.7: the client entry id is made when the form opens; a repeated submit queues one op with it', async () => {
        await signInWithOutbox();
        serveLedger();
        const onClose = vi.fn();

        onlineManager.setOnline(false);
        openCreate(sourceFor('dashboard'));
        const { clientEntryId } = useExpenseModalStore.getState();
        const { result } = submit(onClose);

        await waitFor(() => {
            expect(onClose).toHaveBeenCalledOnce();
        });
        act(() => {
            result.current.onSubmit();
        });
        await waitFor(() => {
            expect(onClose).toHaveBeenCalledTimes(2);
        });

        expect(clientEntryId).toEqual(expect.any(String));
        expect(pendingOutboxOps()).toEqual([
            expect.objectContaining({ kind: 'createExpense', entryId: clientEntryId }),
        ]);
        // A new opening of the form makes a new id.
        openCreate(sourceFor('dashboard'));
        expect(useExpenseModalStore.getState().clientEntryId).not.toBe(clientEntryId);
    });

    describe('NET-009 (#1140) a create opened by "Add as new"', () => {
        // A failed edit of entry-d (deleted by someone else) waits in the outbox; the form is the
        // new expense opened from it.
        const openRecreate = async (): Promise<QueryClient> => {
            vi.stubEnv('VITE_FEATURE_OFFLINE_WRITES', 'true');
            const client = signIn();

            await clear();
            await storeFailedOps(currentUser.id, [
                {
                    op: {
                        opId: 'op-d',
                        seq: 1,
                        owner: currentUser.id,
                        entryKind: 'expense',
                        createdAt: 1,
                        schema: 1,
                        kind: 'updateExpense',
                        entryId: 'entry-d',
                        groupId: null,
                        parentActivityId: null,
                        baseVersion: '1',
                        patch: { description: 'Dinner' },
                    },
                    reason: 'deletedRemotely',
                    failedAt: 1,
                },
            ]);
            await startUserLedgerOutbox(client, currentUser.id);
            client.setQueryData(capabilitiesQueryOptions().queryKey, [
                'ledger.clientEntryId',
                'ledger.entryVersion',
                'client.minVersion',
            ]);
            client.setQueryData(ledgerKeys.entry('entry-d'), {
                id: 'entry-d',
                type: 'EXPENSE',
                version: '1',
                updatedAt: 1,
                groupId: null,
                expense: null,
            });
            useExpenseModalStore.getState().openRecreate(
                {
                    description: 'Dinner',
                    amount: fromUnits(200_000n, currencyCode('USD')),
                    date: 1_717_200_000,
                    payerId: currentUser.id,
                    participantIds: [currentUser.id, friend.id],
                    category: 'food',
                    sharingMode: { type: 'AUTO' },
                },
                'op-d',
            );
            useExpenseModalStore.getState().initialize(sourceFor('dashboard'));
            return client;
        };

        test('NET-009: queued offline, the failed edit is removed too; the toast is the outbox one', async () => {
            await openRecreate();
            serveLedger();
            const onClose = vi.fn();

            onlineManager.setOnline(false);
            submit(onClose);

            await waitFor(() => {
                expect(failedOutboxOps()).toEqual([]);
            });
            expect(pendingOutboxOps()).toEqual([
                expect.objectContaining({ kind: 'createExpense' }),
            ]);
            expect(vi.mocked(toast.success).mock.calls).toEqual([
                ['Saved, we will send it when the network is back'],
            ]);
        });

        test('NET-009 (L3): the failed edit not removed: the toast says the expense is saved and what is left', async () => {
            const client = await openRecreate();
            // Sent online (a queued create takes the failed edit out in its own append write).
            client.setQueryData(capabilitiesQueryOptions().queryKey, []);
            serveLedger();
            vi.mocked(discardRecreatedOutboxOp).mockResolvedValueOnce(false);
            const onClose = vi.fn();

            submit(onClose);

            await waitFor(() => {
                expect(vi.mocked(toast.error).mock.calls).toEqual([
                    ['Saved as a new expense. Discard the old change in Not synced yet'],
                ]);
            });
            expect(onClose).toHaveBeenCalledOnce();
            expect(failedOutboxOps()).toEqual([
                expect.objectContaining({ op: expect.objectContaining({ opId: 'op-d' }) }),
            ]);
        });

        test('NET-009: queued online too: the failed edit is removed once the create is queued', async () => {
            await openRecreate();
            serveLedger();
            const onClose = vi.fn();

            submit(onClose);

            await waitFor(() => {
                expect(failedOutboxOps()).toEqual([]);
            });
            expect(onClose).toHaveBeenCalledOnce();
            expect(toast.error).not.toHaveBeenCalled();
        });

        // #1274 S4: the outbox is shared by every tab; another tab's save is another claim of
        // the same store.
        test('NET-009 (#1274 S4): another tab is adding the failed edit: the toast says so, the form stays open with the changes, nothing is created', async () => {
            await openRecreate();
            const sent = serveLedger();
            const onClose = vi.fn();

            await expect(claimRecreatedOutboxOp('op-d')).resolves.toMatchObject({
                status: 'claimed',
            });
            submit(onClose);

            await waitFor(() => {
                expect(vi.mocked(toast.error).mock.calls).toEqual([
                    ['Already being added in another tab'],
                ]);
            });
            // R3 N-6: the user's changes are kept; a later save finds it added or free again.
            expect(onClose).not.toHaveBeenCalled();
            expect(useExpenseModalStore.getState().recreatedOpId).toBe('op-d');
            expect(toast.success).not.toHaveBeenCalled();
            expect(sent).toEqual([]);
            expect(pendingOutboxOps()).toEqual([]);
            expect(failedOutboxOps()).toEqual([
                expect.objectContaining({ op: expect.objectContaining({ opId: 'op-d' }) }),
            ]);
        });

        test('NET-009 (#1274 S4): the failed edit already added in another tab: nothing is created', async () => {
            const client = await openRecreate();
            const sent = serveLedger();
            const onClose = vi.fn();
            const claimed = await claimRecreatedOutboxOp('op-d');

            // The other tab saved: its create left the failed edit out of the outbox.
            await discardRecreatedOutboxOp(
                client,
                claimed.status === 'claimed' ? claimed.claim : null,
            );
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(vi.mocked(toast.error).mock.calls).toEqual([
                ['Already added or discarded in another tab'],
            ]);
            expect(sent).toEqual([]);
            expect(pendingOutboxOps()).toEqual([]);
        });

        // R3 S-2: the backend has client entry ids but offline writes are not available (no
        // `ledger.entryVersion`): the create goes online, with the id derived from the failed edit.
        const goOnlineWithClientEntryIds = (client: QueryClient): void => {
            client.setQueryData(capabilitiesQueryOptions().queryKey, ['ledger.clientEntryId']);
        };

        const serveCreate = (status: number, body: object) => {
            const sent: unknown[] = [];

            server.use(
                http.post('*/ledger/entries', async ({ request }) => {
                    sent.push(await request.json());
                    return HttpResponse.json(body, { status });
                }),
            );
            return sent;
        };

        test('NET-009 (#1274 S4): the form and the online create carry the id derived from the failed edit', async () => {
            const client = await openRecreate();
            const sent = serveCreate(201, { id: recreatedEntryId('op-d') });
            const onClose = vi.fn();

            goOnlineWithClientEntryIds(client);
            expect(useExpenseModalStore.getState().clientEntryId).toBe(recreatedEntryId('op-d'));
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(sent).toEqual([
                expect.objectContaining({ type: 'EXPENSE', id: recreatedEntryId('op-d') }),
            ]);
            await waitFor(() => {
                expect(failedOutboxOps()).toEqual([]);
            });
        });

        test('NET-009 (#1274 S4): a form restored after a reload, saved online, sends the derived `id`', async () => {
            const client = await openRecreate();
            const sent = serveCreate(201, { id: recreatedEntryId('op-d') });
            const onClose = vi.fn();

            // The draft as `app/pwa/expenseDraftReload` saves and restores it (its own test covers
            // the session storage round trip): `recreatedOpId` is kept.
            const {
                isOpened: _isOpened,
                source: _source,
                isSubmitAttempted: _isSubmitAttempted,
                isAmountTouched: _isAmountTouched,
                ...draft
            } = useExpenseModalStore.getState();

            useExpenseModalStore.getState().reset();
            useExpenseModalStore.getState().restoreDraft({ ...draft, source: null });
            useExpenseModalStore.getState().initialize(sourceFor('dashboard'));
            expect(useExpenseModalStore.getState().recreatedOpId).toBe('op-d');

            goOnlineWithClientEntryIds(client);
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(sent).toEqual([
                expect.objectContaining({ type: 'EXPENSE', id: recreatedEntryId('op-d') }),
            ]);
            expect(vi.mocked(toast.success).mock.calls).toEqual([['Saved as a new expense']]);
            await waitFor(() => {
                expect(failedOutboxOps()).toEqual([]);
            });
        });

        // EXP-008: the stored entry a repeat of the create's id answers, whatever the body says.
        const storedEntry = (groupId: string | null, amount: number) => ({
            id: recreatedEntryId('op-d'),
            type: 'EXPENSE',
            version: '1',
            groupId,
            expense: {
                amount,
                currency: 'USD',
                date: 1_717_200_000,
                payer: { id: currentUser.id },
                participants: [{ id: friend.id }, { id: currentUser.id }],
            },
        });

        test('NET-009 (#1274 S4): a 200 replay (the same create already landed) counts as success and discards the failed edit', async () => {
            const client = await openRecreate();
            const sent = serveCreate(200, storedEntry(null, 20));
            const onClose = vi.fn();

            goOnlineWithClientEntryIds(client);
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(sent).toHaveLength(1);
            expect(vi.mocked(toast.success).mock.calls).toEqual([['Saved as a new expense']]);
            expect(toast.error).not.toHaveBeenCalled();
            await waitFor(() => {
                expect(failedOutboxOps()).toEqual([]);
            });
        });

        test('NET-009 (#1274 R4 SF-1): a 200 replay that differs from the form: "added earlier, check the expense", the stored group is read again, the failed edit leaves', async () => {
            const client = await openRecreate();
            const sent = serveCreate(200, storedEntry('group-1', 100));
            const groupReads: string[] = [];
            const onClose = vi.fn();

            server.use(
                http.get('*/groups/group-1', ({ request }) => {
                    groupReads.push(new URL(request.url).pathname);
                    return HttpResponse.json(wireGroup('group-1'));
                }),
                http.get('*/groups/group-1/activity-previews', () =>
                    HttpResponse.json({ items: [], nextCursor: null }),
                ),
            );
            goOnlineWithClientEntryIds(client);
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(sent).toHaveLength(1);
            await waitFor(() => {
                expect(vi.mocked(toast.warning).mock.calls).toEqual([
                    ['Already added earlier, check the expense'],
                ]);
            });
            expect(toast.success).not.toHaveBeenCalled();
            expect(toast.error).not.toHaveBeenCalled();
            expect(groupReads).not.toEqual([]);
            await waitFor(() => {
                expect(failedOutboxOps()).toEqual([]);
            });
        });

        test.each([
            ['a 410', 410, { code: 'LEDGER.ENTRY_DELETED' }, 'refused'],
            ['a replay that differs', 200, null, 'refused'],
            // R6 N2: the discard write itself failed.
            ['a 410', 410, { code: 'LEDGER.ENTRY_DELETED' }, 'rejected'],
            ['a replay that differs', 200, null, 'rejected'],
        ] as const)(
            'NET-009 (#1274 R5): %s whose failed edit is not discarded (%s): the one toast says what is left',
            async (_name, status, body, discard) => {
                const client = await openRecreate();

                serveCreate(status, body ?? storedEntry('group-1', 100));
                server.use(
                    http.get('*/groups/group-1', () => HttpResponse.json(wireGroup('group-1'))),
                    http.get('*/groups/group-1/activity-previews', () =>
                        HttpResponse.json({ items: [], nextCursor: null }),
                    ),
                );
                if (discard === 'refused') {
                    vi.mocked(discardRecreatedOutboxOp).mockResolvedValueOnce(false);
                } else {
                    vi.mocked(discardRecreatedOutboxOp).mockRejectedValueOnce(
                        new Error('write failed'),
                    );
                }
                const onClose = vi.fn();

                goOnlineWithClientEntryIds(client);
                submit(onClose);

                await waitFor(() => {
                    expect(vi.mocked(toast.error).mock.calls).toEqual([
                        ['Saved as a new expense. Discard the old change in Not synced yet'],
                    ]);
                });
                expect(toast.warning).not.toHaveBeenCalled();
                expect(toast.success).not.toHaveBeenCalled();
                expect(onClose).toHaveBeenCalledOnce();
            },
        );

        test('NET-009 (#1274 R4 N-5): the queued append refused as gone (added elsewhere after this claim): one toast, the form closes', async () => {
            const client = await openRecreate();
            const sent = serveLedger();
            const onClose = vi.fn();
            const stale = { opId: 'op-d', claimId: 'this-tab', entryId: 'entry-d', seq: 1 };
            // Another tab adds the failed edit: it leaves the outbox.
            const other = await claimRecreatedOutboxOp('op-d');

            await discardRecreatedOutboxOp(client, other.status === 'claimed' ? other.claim : null);
            vi.mocked(discardRecreatedOutboxOp).mockClear();
            // This save's claim was read before that (a stale claim).
            vi.mocked(claimRecreatedOutboxOp).mockResolvedValueOnce({
                status: 'claimed',
                claim: stale,
            });
            onlineManager.setOnline(false);
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(vi.mocked(toast.error).mock.calls).toEqual([
                ['Already added or discarded in another tab'],
            ]);
            expect(toast.success).not.toHaveBeenCalled();
            expect(sent).toEqual([]);
            expect(pendingOutboxOps()).toEqual([]);
        });

        test('NET-009 (#1274 S4): a 410 (added earlier and deleted since): one toast, no second create, the failed edit leaves', async () => {
            const client = await openRecreate();
            const sent = serveCreate(410, { code: 'LEDGER.ENTRY_DELETED' });
            const onClose = vi.fn();

            goOnlineWithClientEntryIds(client);
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(sent).toHaveLength(1);
            await waitFor(() => {
                expect(vi.mocked(toast.error).mock.calls).toEqual([
                    ['Added earlier and deleted since'],
                ]);
            });
            expect(toast.success).not.toHaveBeenCalled();
            expect(toastLedgerWriteError).not.toHaveBeenCalled();
            expect(pendingOutboxOps()).toEqual([]);
            await waitFor(() => {
                expect(failedOutboxOps()).toEqual([]);
            });
        });

        test('NET-009 (#1274 S4): a failed create releases the claim; the row is offered again', async () => {
            const client = await openRecreate();
            // Without the backend capabilities the create goes online.
            client.setQueryData(capabilitiesQueryOptions().queryKey, []);
            const sent = serveLedger({ status: 400 });
            const onClose = vi.fn();

            submit(onClose);

            await waitFor(() => {
                expect(toastLedgerWriteError).toHaveBeenCalled();
            });
            expect(sent).toHaveLength(1);
            expect(onClose).not.toHaveBeenCalled();
            expect(failedOutboxOps()).toEqual([
                expect.objectContaining({ op: expect.objectContaining({ opId: 'op-d' }) }),
            ]);
            // Released: another save can claim it.
            await waitFor(async () => {
                await expect(claimRecreatedOutboxOp('op-d')).resolves.toMatchObject({
                    status: 'claimed',
                });
            });
        });
    });

    describe('03-16b the form opened on a conflict draft (§2.6)', () => {
        // entry-1 has a conflict draft; the form is open on it.
        const openOnDraft = async (): Promise<QueryClient> => {
            vi.stubEnv('VITE_FEATURE_OFFLINE_WRITES', 'true');
            const client = signIn();

            await clear();
            await storeConflictDrafts(currentUser.id, {
                'entry-1': {
                    entryId: 'entry-1',
                    groupId: null,
                    parentActivityId: 'activity-1',
                    fields: { description: 'Lunch' },
                    createdAt: 5,
                },
            });
            await startUserLedgerOutbox(client, currentUser.id);
            client.setQueryData(capabilitiesQueryOptions().queryKey, [
                'ledger.clientEntryId',
                'ledger.entryVersion',
                'client.minVersion',
            ]);
            useExpenseModalStore.getState().initializeEdit(editInitialization);
            useExpenseModalStore.getState().setDescription('Lunch');
            useConflictDraftStore.getState().setOpened('entry-1');
            return client;
        };

        afterEach(() => {
            useConflictDraftStore.getState().reset();
        });

        test('Save queued: one op based on the cached current version, the draft gone in the same write', async () => {
            const client = await openOnDraft();
            const sent = serveLedger();
            const onClose = vi.fn();

            client.setQueryData(ledgerKeys.entry('entry-1'), {
                id: 'entry-1',
                type: 'EXPENSE',
                version: 'v50',
                updatedAt: 100,
                groupId: null,
                expense: null,
            });
            onlineManager.setOnline(false);
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(pendingOutboxOps()).toEqual([
                expect.objectContaining({
                    kind: 'updateExpense',
                    entryId: 'entry-1',
                    baseVersion: 'v50',
                    patch: { description: 'Lunch' },
                }),
            ]);
            expect(outboxConflictDraft('entry-1')).toBeNull();
            expect(useConflictDraftStore.getState().openedEntryId).toBeNull();
            expect(sent).toEqual([]);
        });

        test('NET-009 (M2): a queued edit keeps the cached expense with the split the form opened with', async () => {
            const client = await openOnDraft();
            const onClose = vi.fn();

            serveLedger();
            client.setQueryData(ledgerKeys.entry('entry-1'), {
                id: 'entry-1',
                type: 'EXPENSE',
                version: 'v50',
                updatedAt: 100,
                groupId: null,
                expense: {
                    description: 'Dinner',
                    amount: fromUnits(200_000n, currencyCode('USD')),
                    category: 'food',
                    date: 1_717_200_000,
                    payerId: currentUser.id,
                    participantIds: [currentUser.id, friend.id],
                },
            });
            onlineManager.setOnline(false);
            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(pendingOutboxOps()).toEqual([
                expect.objectContaining({
                    kind: 'updateExpense',
                    snapshot: {
                        groupId: null,
                        description: 'Dinner',
                        amount: { __wireDecimal: '20.0000' },
                        currency: 'USD',
                        date: 1_717_200_000,
                        payerId: currentUser.id,
                        participantIds: [currentUser.id, friend.id],
                        category: 'food',
                        shares: {
                            [currentUser.id]: { __wireDecimal: '10.0000' },
                            [friend.id]: { __wireDecimal: '10.0000' },
                        },
                    },
                }),
            ]);
        });

        test('R1 M1: a form not opened on the draft (opened before the conflict, or on an unreadable draft) keeps it when its edit is queued', async () => {
            const client = await openOnDraft();

            useConflictDraftStore.getState().setOpened(null);
            client.setQueryData(ledgerKeys.entry('entry-1'), {
                id: 'entry-1',
                type: 'EXPENSE',
                version: 'v50',
                updatedAt: 100,
                groupId: null,
                expense: null,
            });
            onlineManager.setOnline(false);
            const onClose = vi.fn();

            submit(onClose);

            await waitFor(() => {
                expect(onClose).toHaveBeenCalledOnce();
            });
            expect(pendingOutboxOps()).toHaveLength(1);
            expect(outboxConflictDraft('entry-1')).toMatchObject({
                fields: { description: 'Lunch' },
            });
        });

        test('Save answered online (the entry not cached): one PATCH, then the draft is removed', async () => {
            await openOnDraft();
            const sent = serveLedger();
            const onClose = vi.fn();

            submit(onClose);

            await waitFor(() => {
                expect(outboxConflictDraft('entry-1')).toBeNull();
            });
            expect(onClose).toHaveBeenCalledOnce();
            expect(sent).toEqual([
                expect.objectContaining({ method: 'PATCH', path: '/ledger/entries/entry-1' }),
            ]);
        });

        test('nothing left to change: the draft is removed and the form closes, no request', async () => {
            await openOnDraft();
            const sent = serveLedger();
            const onClose = vi.fn();

            useExpenseModalStore.getState().setDescription('Dinner');
            submit(onClose);

            await waitFor(() => {
                expect(outboxConflictDraft('entry-1')).toBeNull();
            });
            expect(onClose).toHaveBeenCalledOnce();
            expect(sent).toEqual([]);
        });
    });
});

test.each([
    ['taken', 'Already being added in another tab'],
    ['gone', 'Already added or discarded in another tab'],
] as const)(
    'NET-009 (#1274 R3 N-1): a queued "Add as new" whose claim was lost (%s) says why',
    (reason, message) => {
        toastLedgerWriteError(new RecreateClaimLostError(reason), 'fallback');

        expect(vi.mocked(toast.error).mock.calls).toEqual([[message]]);
    },
);

test('§2.7: an edit has no client entry id', () => {
    useExpenseModalStore.getState().initializeEdit(editInitialization);

    expect(useExpenseModalStore.getState().clientEntryId).toBeNull();
});
