import { onlineManager } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
    type ExpenseDraft,
    type FailedOutboxItem,
    type LedgerConflictNotice,
    ledgerKeys,
    type OutboxOverlay,
    type PendingOutboxItem,
} from 'entities/ledger';
import { toast } from 'helpers/toast';
import { currencyCode, fromUnits } from 'shared/money';
import { useConflictDraftStore } from 'store/conflictDraftStore';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { useOutboxSheetStore } from 'store/outboxSheetStore';
import { getDefaultTestQueryClient } from 'test/renderWithQueryClient';

import { OutboxControls } from './index';

import 'i18n/index';

vi.mock('helpers/toast', () => ({
    toast: {
        error: vi.fn(),
        success: vi.fn(),
        warning: vi.fn(),
    },
}));

const ledger = vi.hoisted(() => ({
    overlay: null as OutboxOverlay | null,
    discard: vi.fn<(client: unknown, item: unknown) => Promise<boolean>>(),
    retry: vi.fn<(item: unknown) => Promise<boolean>>(),
    discardDraft: vi.fn<(entryId: string) => Promise<boolean>>(),
    recreated: vi.fn<(client: unknown, item: unknown) => ExpenseDraft | null>(),
    noticeListener: null as ((notice: LedgerConflictNotice) => void) | null,
}));

// KB NET-009 (M1): "Add as new" of a direct expense needs its friend among the known friends.
const people = vi.hoisted(() => ({
    friendIds: ['user-2'] as string[] | undefined,
    isLoading: false,
}));

vi.mock('hooks/useSelfUser', () => ({ useSelfUser: () => ({ id: 'user-1' }) }));
vi.mock('hooks/useKnownUsers', () => ({
    useKnownUsers: () => ({
        friends: people.friendIds?.map(id => ({ user: { id } })),
        isLoading: people.isLoading,
    }),
}));

// The real overlay unless a test sets one (flag off: the real one is the empty view).
vi.mock('entities/ledger', async importOriginal => {
    const actual = await importOriginal<typeof import('entities/ledger')>();

    return {
        ...actual,
        useOutboxOverlay: () => ledger.overlay ?? actual.useOutboxOverlay(),
        discardOutboxItem: ledger.discard,
        retryOutboxItem: ledger.retry,
        discardConflictDraft: ledger.discardDraft,
        recreatedOutboxExpense: ledger.recreated,
        useLedgerConflictNotices: (listener: (notice: LedgerConflictNotice) => void) => {
            ledger.noticeListener = listener;
            actual.useLedgerConflictNotices(listener);
        },
    };
});

const usd = (minor: bigint) => fromUnits(minor, currencyCode('USD'));

const pendingCreate: PendingOutboxItem = {
    opId: 'op-1',
    entryId: 'entry-1',
    kind: 'createExpense',
    description: 'Dinner',
    amount: usd(300_000n),
    share: usd(100_000n),
    relatedOpIds: [],
    canCancel: true,
    status: 'waiting-network',
};

const sendingEdit: PendingOutboxItem = {
    opId: 'op-2',
    entryId: 'entry-2',
    kind: 'updateExpense',
    description: null,
    amount: null,
    share: null,
    relatedOpIds: [],
    canCancel: false,
    status: 'sending',
};

const failedCreate: FailedOutboxItem = {
    opId: 'op-3',
    entryId: 'entry-3',
    kind: 'createExpense',
    description: 'Taxi',
    amount: usd(120_000n),
    share: usd(60_000n),
    relatedOpIds: ['op-4', 'op-5'],
    canCancel: true,
    reason: 'validation',
    isRetrying: false,
    canRetry: true,
    recreatingUntil: null,
};

const overlayOf = (patch: Partial<OutboxOverlay>): OutboxOverlay => ({
    restore: 'ok',
    pending: [],
    failed: [],
    unreadableCount: 0,
    conflictDrafts: [],
    conflictDraftEntryIds: new Set(),
    count: 0,
    pendingCreates: new Set(),
    pendingUpdatesByEntryId: new Map(),
    pendingDeletes: new Set(),
    statusByOpId: new Map(),
    queuedGroupIds: new Set(),
    isStorageNotPersisted: false,
    ...patch,
});

// The controls live inside the router (the internal layout): "Open my changes" navigates.
const renderControls = () => render(<OutboxControls />, { wrapper: MemoryRouter });

// The hint is a VisuallyHidden span (`position: absolute`), so its computed display is `block`
// (CSS blockification, computed since jsdom 31). A non-inline child adds a space around its text
// in the accessible name, hence the space before the comma.
const openSheet = async (): Promise<HTMLElement> => {
    await userEvent
        .setup()
        .click(screen.getByRole('button', { name: /^Unsent: \d+ , open the list$/ }));
    return screen.findByRole('dialog');
};

beforeEach(() => {
    ledger.overlay = null;
    ledger.noticeListener = null;
    ledger.discard.mockResolvedValue(true);
    ledger.retry.mockResolvedValue(true);
    ledger.discardDraft.mockResolvedValue(true);
    ledger.recreated.mockReturnValue(null);
    people.friendIds = ['user-2'];
    people.isLoading = false;
});

afterEach(() => {
    act(() => {
        useOutboxSheetStore.setState({ isOpen: false });
        useConflictDraftStore.getState().reset();
        useExpenseModalStore.getState().reset();
        onlineManager.setOnline(true);
    });
    vi.unstubAllEnvs();
});

describe('03-16a part B flag off = master', () => {
    test('nothing is rendered: no badge, no banner, no sheet', () => {
        const { container } = renderControls();

        expect(container.innerHTML).toBe('');
        // R2 N2: no row, so no ledger entry is observed or added to the cache.
        expect(getDefaultTestQueryClient().getQueryCache().getAll()).toEqual([]);
    });
});

describe('03-16a part B OutboxSheet', () => {
    test('nothing queued and the restore ok: nothing is rendered', () => {
        ledger.overlay = overlayOf({});
        const { container } = renderControls();

        expect(container.innerHTML).toBe('');
    });

    test('the badge counts pending and failed ops and opens the sheet with their status and reason', async () => {
        ledger.overlay = overlayOf({
            pending: [pendingCreate, sendingEdit],
            failed: [failedCreate],
            count: 3,
        });
        renderControls();

        // R1 N1: the accessible name starts with the visible text (the hint's space: openSheet).
        expect(screen.getByRole('button', { name: 'Unsent: 3 , open the list' }));
        const sheet = await openSheet();

        // #1140 card layout B: one flat list, failed first; amount, badge, title, action note.
        const rows = within(sheet).getAllByRole('listitem');

        expect(rows.map(row => row.textContent)).toEqual([
            '12 USDNot sentTaxiThe server rejected the dataRetryDiscard',
            '30 USDWaitingDinnerSends by itselfDiscard',
            // R1 N3: no description and no cached entry: the kind is the title, once.
            'WaitingExpense editSending',
        ]);
        expect(within(sheet).getByRole('heading', { name: 'Not synced yet' })).toBeTruthy();
        expect(within(sheet).queryByText(/Your share:/)).toBeNull();
        expect(within(sheet).queryByText('The browser may delete', { exact: false })).toBeNull();
    });

    test('an op being sent offers no Cancel; Retry only for a failed op', async () => {
        ledger.overlay = overlayOf({ pending: [sendingEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();

        expect(within(sheet).queryByRole('button', { name: /^Discard/ })).toBeNull();
        expect(within(sheet).queryByRole('button', { name: /^Retry/ })).toBeNull();
    });

    test('Retry of a failed op goes through the outbox Retry', async () => {
        ledger.overlay = overlayOf({ failed: [failedCreate], count: 1 });
        renderControls();
        const sheet = await openSheet();

        // L4: named by its row, like Discard.
        await userEvent.setup().click(within(sheet).getByRole('button', { name: 'Retry: Taxi' }));
        expect(ledger.retry).toHaveBeenCalledWith(failedCreate);
    });

    test('C2-15: a discard of a failed create confirms "and N related edits" and cancels them together', async () => {
        ledger.overlay = overlayOf({ failed: [failedCreate], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const user = userEvent.setup();

        await user.click(within(sheet).getByRole('button', { name: 'Discard: Taxi' }));
        const confirm = await screen.findByRole('alertdialog');

        expect(
            within(confirm).getByText(
                'It will not be sent, and neither will 2 related edits. This cannot be undone.',
            ),
        ).toBeTruthy();
        expect(ledger.discard).not.toHaveBeenCalled();
        await user.click(within(confirm).getByRole('button', { name: 'Discard' }));
        await waitFor(() => {
            expect(ledger.discard).toHaveBeenCalledWith(expect.anything(), failedCreate);
        });
    });

    test('R1 M1: a cancel that did not cancel the item (sent, being sent or gone) says so', async () => {
        ledger.discard.mockResolvedValue(false);
        ledger.overlay = overlayOf({ pending: [pendingCreate], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const user = userEvent.setup();

        await user.click(within(sheet).getByRole('button', { name: /^Discard/ }));
        const confirm = await screen.findByRole('alertdialog');

        expect(
            within(confirm).getByText('It will not be sent. This cannot be undone.'),
        ).toBeTruthy();
        await user.click(within(confirm).getByRole('button', { name: /^Discard/ }));
        await waitFor(() => {
            expect(vi.mocked(toast.error).mock.calls).toEqual([
                ['It is already being sent and can no longer be cancelled'],
            ]);
        });
    });

    test('R1 N3: a delete without a description is named by the cached entry, as it is read', async () => {
        ledger.overlay = overlayOf({
            pending: [
                {
                    ...sendingEdit,
                    opId: 'op-9',
                    entryId: 'entry-9',
                    kind: 'deleteExpense',
                    status: 'queued',
                },
            ],
            count: 1,
        });
        renderControls();
        const sheet = await openSheet();

        // R2 N2: the row follows the cache (the entry is read after the sheet opened).
        act(() => {
            getDefaultTestQueryClient().setQueryData(ledgerKeys.entry('entry-9'), {
                id: 'entry-9',
                type: 'EXPENSE',
                version: '3',
                groupId: null,
                expense: { description: 'Lunch' },
            });
        });
        expect(await within(sheet).findByText('Lunch')).toBeTruthy();
        // R2 N2: observed, not fetched.
        expect(getDefaultTestQueryClient().isFetching()).toBe(0);
        expect(within(sheet).getByText('Sends by itself')).toBeTruthy();
    });

    test('R1 L2: unreadable records count on the badge and have one row without actions', async () => {
        ledger.overlay = overlayOf({ unreadableCount: 2, count: 2 });
        renderControls();
        const sheet = await openSheet();

        expect(
            within(sheet).getByText(
                "2 records can't be read on this device (maybe from a newer app version); they are kept",
            ),
        ).toBeTruthy();
        expect(within(sheet).queryByRole('button', { name: /^Discard/ })).toBeNull();
        expect(within(sheet).queryByRole('button', { name: /^Retry/ })).toBeNull();
    });

    test('C3-10: persisted() === false shows the storage caption', async () => {
        ledger.overlay = overlayOf({
            pending: [pendingCreate],
            count: 1,
            isStorageNotPersisted: true,
        });
        renderControls();
        const sheet = await openSheet();

        expect(within(sheet).getByText('The browser may delete', { exact: false })).toBeTruthy();
    });
});

describe('03-16a part B outboxUnavailable (§1.6)', () => {
    test('a failed restore shows the non-blocking banner and no badge', () => {
        ledger.overlay = overlayOf({ restore: 'failed' });
        renderControls();

        expect(
            screen.getByText(
                'Offline saving is unavailable. Operations on the device are preserved — restart the app',
            ),
        ).toBeTruthy();
        expect(screen.queryByRole('button')).toBeNull();
    });
});

describe('03-16b conflict drafts (§2.6, D28)', () => {
    const draft = {
        entryId: 'entry-9',
        groupId: 'group-1',
        parentActivityId: 'activity-9',
        description: 'Mine',
        createdAt: 1,
    };

    // The route the app is on ("Open my changes" navigates to the expense history).
    const LocationProbe = () => <output aria-label="location">{useLocation().pathname}</output>;

    const renderInRouter = () =>
        render(
            <>
                <OutboxControls />
                <LocationProbe />
            </>,
            { wrapper: MemoryRouter },
        );

    test('the badge counts drafts; a draft row offers "Open my changes" and "Discard my changes" (no request)', async () => {
        ledger.overlay = overlayOf({
            conflictDrafts: [draft],
            conflictDraftEntryIds: new Set(['entry-9']),
            count: 1,
        });
        renderInRouter();
        const sheet = await openSheet();

        expect(within(sheet).getByText('Mine')).toBeTruthy();
        await userEvent
            .setup()
            .click(within(sheet).getByRole('button', { name: 'Discard my changes' }));
        expect(ledger.discardDraft).toHaveBeenCalledWith('entry-9');

        await userEvent
            .setup()
            .click(within(sheet).getByRole('button', { name: 'Open my changes' }));
        expect(useConflictDraftStore.getState().requestedEntryId).toBe('entry-9');
        expect(useOutboxSheetStore.getState().isOpen).toBe(false);
        expect(screen.getByLabelText('location').textContent).toBe('/activity/activity-9');
    });

    test('a conflict is a toast, never a dialog: changed (with "Open my changes"), not deleted, deleted, a different replay', async () => {
        ledger.overlay = overlayOf({});
        renderInRouter();

        act(() => {
            ledger.noticeListener?.({
                kind: 'changed',
                entryId: 'entry-9',
                parentActivityId: 'activity-9',
            });
            ledger.noticeListener?.({
                kind: 'notDeleted',
                entryId: 'entry-8',
                parentActivityId: null,
            });
            ledger.noticeListener?.({
                kind: 'deleted',
                entryId: 'entry-7',
                parentActivityId: null,
            });
            // #1274 R4 SF-1: a queued "Add as new" answered with a replay that differs.
            ledger.noticeListener?.({
                kind: 'differentReplay',
                entryId: 'entry-6',
                parentActivityId: null,
            });
        });

        const calls = vi.mocked(toast.warning).mock.calls;

        expect(calls.map(([message]) => message)).toEqual([
            'This expense was changed by another member',
            'This expense was changed by another member, so it was not deleted',
            'The expense was deleted',
            'Already added earlier, check the expense',
        ]);
        expect(screen.queryByRole('dialog')).toBeNull();
        const action = calls[0]?.[1]?.action;

        expect(action).toMatchObject({ label: 'Open my changes' });
        // The toast's button: its handler ignores the click event.
        const onClick: unknown =
            action && typeof action === 'object' && 'onClick' in action ? action.onClick : null;

        act(() => {
            if (typeof onClick === 'function') {
                Reflect.apply(onClick, undefined, []);
            }
        });
        await waitFor(() => {
            expect(screen.getByLabelText('location').textContent).toBe('/activity/activity-9');
        });
        expect(useConflictDraftStore.getState().requestedEntryId).toBe('entry-9');
    });
});

describe('NET-009 (#1140) a failed edit whose expense was deleted remotely', () => {
    const deletedEdit: FailedOutboxItem = {
        opId: 'op-7',
        entryId: 'entry-7',
        kind: 'updateExpense',
        description: 'Dinner at Taberna',
        amount: null,
        share: null,
        relatedOpIds: [],
        canCancel: true,
        reason: 'deletedRemotely',
        isRetrying: false,
        canRetry: true,
        recreatingUntil: null,
    };

    const prefill: ExpenseDraft = {
        description: 'Dinner at Taberna',
        amount: usd(1_200_000n),
        date: 1_717_200_000,
        payerId: 'user-1',
        participantIds: ['user-1', 'user-2'],
        category: 'food',
        sharingMode: { type: 'AUTO' },
    };

    const cacheEntry = (entryId: string): void => {
        getDefaultTestQueryClient().setQueryData(ledgerKeys.entry(entryId), {
            id: entryId,
            type: 'EXPENSE',
            version: '3',
            updatedAt: 1,
            groupId: null,
            expense: {
                description: 'Dinner',
                amount: usd(1_100_000n),
                category: 'food',
                date: 1_717_200_000,
                payerId: 'user-1',
                participantIds: ['user-1', 'user-2'],
            },
        });
    };

    afterEach(() => {
        getDefaultTestQueryClient().clear();
    });

    test('NET-009: the row shows Deleted and "Add as new" instead of Retry; it opens the prefilled create', async () => {
        cacheEntry('entry-7');
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const [row] = within(sheet).getAllByRole('listitem');

        expect(row?.textContent).toBe('110 USDDeletedDinner at TabernaAdd as newDiscard');
        expect(within(sheet).queryByRole('button', { name: /^Retry/ })).toBeNull();
        await userEvent
            .setup()
            .click(within(sheet).getByRole('button', { name: 'Add as new: Dinner at Taberna' }));

        expect(ledger.recreated).toHaveBeenCalledWith(expect.anything(), deletedEdit);
        expect(useExpenseModalStore.getState()).toMatchObject({
            isOpened: true,
            mode: 'create',
            recreatedOpId: 'op-7',
        });
        // The sheet stays open under the form (it shows again when the form closes).
        expect(useOutboxSheetStore.getState().isOpen).toBe(true);
    });

    test('NET-009 (#1274 S4): while another tab adds it as new the row says so, with no "Add as new" and no Discard, until the claim expires', async () => {
        cacheEntry('entry-7');
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({
            failed: [{ ...deletedEdit, recreatingUntil: Date.now() + 300 }],
            count: 1,
        });
        renderControls();
        const sheet = await openSheet();
        const [row] = within(sheet).getAllByRole('listitem');

        expect(row?.textContent).toBe('110 USDDeletedDinner at TabernaBeing added as new…');
        expect(within(sheet).queryByRole('button', { name: /^Add as new/ })).toBeNull();
        expect(within(sheet).queryByRole('button', { name: /^Discard/ })).toBeNull();
        // A closed or crashed tab: the claim expires and the row is offered again.
        await waitFor(() => {
            expect(row?.textContent).toBe('110 USDDeletedDinner at TabernaAdd as newDiscard');
        });
    });

    test('NET-009: without the cached entry it cannot be restored: only Discard and a caption', async () => {
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const [row] = within(sheet).getAllByRole('listitem');

        expect(row?.textContent).toBe(
            "DeletedDinner at TabernaThis expense was deleted and can't be restored.Discard",
        );
        expect(within(sheet).queryByRole('button', { name: /^Add as new/ })).toBeNull();
        expect(within(sheet).queryByRole('button', { name: /^Retry/ })).toBeNull();
        expect(
            within(sheet).getByRole('button', { name: 'Discard: Dinner at Taberna' }),
        ).toBeTruthy();
    });

    test('NET-009: the prefill no longer readable (the op gone): an error toast, no form', async () => {
        cacheEntry('entry-7');
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const action = within(sheet).getByRole('button', { name: /^Add as new/ });

        ledger.recreated.mockReturnValue(null);
        await userEvent.setup().click(action);

        expect(vi.mocked(toast.error).mock.calls).toEqual([
            ['Could not change the operation, try again'],
        ]);
        expect(useExpenseModalStore.getState().isOpened).toBe(false);
    });

    test.each([
        [
            'another failure of an edit',
            { reason: 'rejected' as const },
            'Not sent',
            'Retry: Dinner at Taberna',
        ],
        ['a stale edit', { reason: 'stale' as const }, 'Too old', 'Send anyway: Dinner at Taberna'],
        [
            'a deleted create',
            { kind: 'createExpense' as const },
            'Deleted',
            'Retry: Dinner at Taberna',
        ],
        ['an op of another user', { canRetry: false }, 'Deleted', null],
    ])('NET-009: %s keeps its own actions, no "Add as new"', async (_name, patch, chip, action) => {
        cacheEntry('entry-7');
        ledger.overlay = overlayOf({ failed: [{ ...deletedEdit, ...patch }], count: 1 });
        renderControls();
        const sheet = await openSheet();

        expect(within(sheet).getByText(chip)).toBeTruthy();
        expect(within(sheet).queryByRole('button', { name: /^Add as new/ })).toBeNull();
        if (action) {
            expect(within(sheet).getByRole('button', { name: action })).toBeTruthy();
        }
        expect(
            within(sheet).getByRole('button', { name: 'Discard: Dinner at Taberna' }),
        ).toBeTruthy();
    });
    test('NET-009 (M2): the copy saved with the edit names the row when nothing is cached', async () => {
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [{ ...deletedEdit, description: null }], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const [row] = within(sheet).getAllByRole('listitem');

        expect(row?.textContent).toBe('120 USDDeletedDinner at TabernaAdd as newDiscard');
    });

    test('NET-009 (M1): a direct expense whose friend is not known: no "Add as new", it cannot be restored', async () => {
        people.friendIds = ['user-9'];
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const [row] = within(sheet).getAllByRole('listitem');

        expect(row?.textContent).toBe(
            "120 USDDeletedDinner at TabernaThis expense was deleted and can't be restored.Discard",
        );
    });

    test('NET-009 (M1): while the friends load, neither "Add as new" nor a caption', async () => {
        people.friendIds = undefined;
        people.isLoading = true;
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const [row] = within(sheet).getAllByRole('listitem');

        expect(row?.textContent).toBe('120 USDDeletedDinner at TabernaDiscard');
    });

    test('NET-009 (#1274 F6): the friends not loaded and not loading (offline after a reload): the caption says why only Discard is offered', async () => {
        act(() => {
            onlineManager.setOnline(false);
        });
        people.friendIds = undefined;
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const [row] = within(sheet).getAllByRole('listitem');

        expect(row?.textContent).toBe(
            "120 USDDeletedDinner at TabernaAdd as new needs your friends list, which loads when you're online.Discard",
        );
        expect(within(sheet).queryByRole('button', { name: /^Add as new/ })).toBeNull();
        expect(within(sheet).queryByRole('button', { name: /^Retry/ })).toBeNull();
    });

    test('NET-009 (#1274 N1): online with the friends not loaded (a failed load): a neutral caption', async () => {
        people.friendIds = undefined;
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const [row] = within(sheet).getAllByRole('listitem');

        expect(row?.textContent).toBe(
            "120 USDDeletedDinner at TabernaAdd as new needs your friends list, which hasn't loaded yet.Discard",
        );
    });

    test('NET-009 (#1274 S3): the Discard of a deleted edit with later edits says they go too', async () => {
        const item = { ...deletedEdit, relatedOpIds: ['op-8'] };

        ledger.overlay = overlayOf({ failed: [item], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const user = userEvent.setup();

        await user.click(within(sheet).getByRole('button', { name: 'Discard: Dinner at Taberna' }));
        const confirm = await screen.findByRole('alertdialog');

        expect(
            within(confirm).getByText(
                'It will not be sent, and neither will the other unsent changes to this expense. This cannot be undone.',
            ),
        ).toBeTruthy();
        await user.click(within(confirm).getByRole('button', { name: 'Discard' }));
        await waitFor(() => {
            expect(ledger.discard).toHaveBeenCalledWith(expect.anything(), item);
        });
    });

    test('NET-009 (#1274 R2 L1): the other failed edits of the deleted expense offer no Retry or Send anyway, only Discard', async () => {
        cacheEntry('entry-7');
        ledger.recreated.mockReturnValue(prefill);
        // As the overlay builds them: the deleted edit keeps `canRetry`, its siblings lose it.
        const staleSibling: FailedOutboxItem = {
            ...deletedEdit,
            opId: 'op-8',
            description: 'Stale edit',
            reason: 'stale',
            canRetry: false,
        };
        const rejectedSibling: FailedOutboxItem = {
            ...deletedEdit,
            opId: 'op-9',
            description: 'Rejected edit',
            reason: 'rejected',
            canRetry: false,
        };

        ledger.overlay = overlayOf({
            failed: [deletedEdit, staleSibling, rejectedSibling],
            count: 3,
        });
        renderControls();
        const sheet = await openSheet();

        expect(within(sheet).queryByRole('button', { name: /^Send anyway/ })).toBeNull();
        expect(within(sheet).queryByRole('button', { name: /^Retry/ })).toBeNull();
        expect(
            within(sheet).getByRole('button', { name: 'Add as new: Dinner at Taberna' }),
        ).toBeTruthy();
        expect(within(sheet).getByRole('button', { name: 'Discard: Stale edit' })).toBeTruthy();
        expect(within(sheet).getByRole('button', { name: 'Discard: Rejected edit' })).toBeTruthy();
    });

    test('NET-009 (#1274 F6): the friends load later: the caption gives way to "Add as new"', async () => {
        people.friendIds = undefined;
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        const view = renderControls();
        const sheet = await openSheet();

        expect(within(sheet).getByText(/^Add as new needs your friends list/)).toBeTruthy();
        people.friendIds = ['user-2'];
        view.rerender(<OutboxControls />);

        expect(within(sheet).queryByText(/^Add as new needs your friends list/)).toBeNull();
        expect(within(sheet).getByRole('button', { name: /^Add as new/ })).toBeTruthy();
    });

    test('NET-009 (M1): a group expense opens on its group whatever the friends', async () => {
        people.friendIds = [];
        ledger.recreated.mockReturnValue({ ...prefill, groupId: 'group-1' });
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();

        expect(within(sheet).getByRole('button', { name: /^Add as new/ })).toBeTruthy();
    });

    test('NET-009 (L3): while its form is open, "Add as new" of the same edit is disabled', async () => {
        ledger.recreated.mockReturnValue(prefill);
        ledger.overlay = overlayOf({ failed: [deletedEdit], count: 1 });
        renderControls();
        const sheet = await openSheet();
        const action = within(sheet).getByRole('button', { name: /^Add as new/ });

        act(() => {
            useExpenseModalStore.getState().openRecreate(prefill, 'op-7');
        });
        expect(action.hasAttribute('disabled')).toBe(true);
        act(() => {
            useExpenseModalStore.getState().close();
        });
        expect(action.hasAttribute('disabled')).toBe(false);
    });
});
