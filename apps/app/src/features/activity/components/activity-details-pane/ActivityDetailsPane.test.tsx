// ACT-043 (#1235): the supporting pane of the desktop Activity page shows the selected row.
import { QueryClientProvider } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { ActivityEvent, ExpenseActivityEvent, GroupActivityEvent } from 'entities/activity';
import type { ActivityHistoryResult } from 'hooks/useActivityHistory';
import { currencyCode, fromUnits } from 'shared/money';
import { useConflictDraftStore } from 'store/conflictDraftStore';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { domainPreview } from 'test/activityFixtures';
import { renderWithQueryClient } from 'test/renderWithQueryClient';

import type { ActivitySelectionItem } from '../activity-event';

import { ActivityDetailsPane } from './ActivityDetailsPane';

import 'i18n/index';

// The viewer is user-2: in the fixture user-1 (Owner) paid 10 USD, user-2's (Member) share is 6.
vi.mock('hooks/useSelfUser', () => ({
    useSelfUser: () => ({ id: 'user-2' }),
    useUserSetting: () => true,
}));

const history = vi.hoisted((): { current: ActivityHistoryResult | null } => ({ current: null }));

vi.mock('hooks/useActivityHistory', () => ({
    useActivityHistory: () => history.current,
}));

const editInit = vi.hoisted(() => ({ current: { editContext: { entryId: 'entry-p1' } } }));

vi.mock('store/activityExpenseEdit', () => ({
    prepareExpenseEdit: () => editInit.current,
    withConflictDraft: (initialization: unknown) => ({ initialization, isDraft: true }),
}));

vi.mock('../group-updated-details/GroupUpdatedDetails', () => ({
    GroupUpdatedDetails: ({ event }: { event: GroupActivityEvent }) => (
        <p data-testid="group-updated-details">{event.id}</p>
    ),
}));

const baseHistory = (
    parent: ActivityEvent | undefined,
    events: ActivityEvent[] = [],
): ActivityHistoryResult => ({
    parent,
    events,
    isLoading: false,
    isError: false,
    isOffline: false,
    hasInvalidEvents: false,
    hasMore: false,
    loadedKey: '1:1',
    isFetching: false,
    isNextPageLoading: false,
    isNextPageError: false,
    loadMore: vi.fn(),
    reload: vi.fn(),
});

const usd = (whole: number) => fromUnits(BigInt(whole) * 10_000n, currencyCode('USD'));

const paneTree = (selection: ActivitySelectionItem | null) => (
    <MemoryRouter>
        <ActivityDetailsPane selection={selection} />
    </MemoryRouter>
);

const renderPane = (selection: ActivitySelectionItem | null) =>
    renderWithQueryClient(paneTree(selection));

/** The pane's live region (the skeleton's busy status is another `status`). */
const liveRegion = (): HTMLElement => {
    const region = screen.getAllByRole('status').find(item => !item.hasAttribute('aria-busy'));

    if (!region) {
        throw new Error('the pane has a live region');
    }
    return region;
};

const selectionOf = (event: ActivityEvent, activityId = 'p1'): ActivitySelectionItem => ({
    event,
    activityId,
});

beforeEach(() => {
    history.current = baseHistory(domainPreview('p1').parent);
    useConflictDraftStore.setState({ requestedEntryId: null, openedEntryId: null });
});

test('ACT-043 with no row selected the pane asks to select one', () => {
    renderPane(null);

    expect(screen.getByRole('heading', { level: 2, name: 'Details' })).toBeTruthy();
    expect(screen.getByText('Select an activity to see its details.')).toBeTruthy();
    expect(liveRegion().textContent).toBe('');
});

test('ACT-043 an expense: the hero, the total, the viewer part, Open expense and Edit', () => {
    const { parent } = domainPreview('p1');

    renderPane(selectionOf(parent));

    const card = screen.getByRole('region', { name: 'Expense p1' });
    const hero = within(card).getByRole('heading', { level: 2, name: 'Expense p1' }).parentElement
        ?.parentElement?.parentElement;

    expect(within(card).getByText(/^Trip · Owner paid · /)).toBeTruthy();
    // The hero amount is the expense total; the viewer's part is under it in the debt colour.
    expect(within(hero as HTMLElement).getByText(/^10\sUSD$/)).toBeTruthy();
    expect(within(card).getByText(/you borrowed/).textContent).toMatch(/you borrowed 6\sUSD/);
    expect(within(card).getByRole('link', { name: 'Open expense' }).getAttribute('href')).toContain(
        'p1',
    );
    expect(within(card).getByRole('button', { name: 'Edit' })).toHaveProperty('disabled', false);
});

test('ACT-043 the live region announces the loaded selection and changes with it', async () => {
    const { rerender, client } = renderPane(selectionOf(domainPreview('p1').parent));

    await waitFor(() => expect(liveRegion().textContent).toMatch(/^Expense p1, 10\sUSD$/));
    const region = liveRegion();

    history.current = baseHistory(domainPreview('p2').parent);
    rerender(
        <QueryClientProvider client={client}>
            {paneTree(selectionOf(domainPreview('p2').parent, 'p2'))}
        </QueryClientProvider>,
    );

    await waitFor(() => expect(region.textContent).toMatch(/^Expense p2, 10\sUSD$/));
    // The same always-mounted node: its text change is what a screen reader announces.
    expect(liveRegion()).toBe(region);
});

test('ACT-043 the live region is empty while the chain loads', () => {
    history.current = { ...baseHistory(undefined), isLoading: true };
    renderPane(selectionOf(domainPreview('p1').parent));

    expect(liveRegion().textContent).toBe('');
});

test('ACT-043 More details closes when another row is selected', async () => {
    const { rerender, client } = renderPane(selectionOf(domainPreview('p1').parent));

    await userEvent.click(screen.getByText('More details'));
    expect(screen.getByText('More details').closest('details')?.open).toBe(true);

    history.current = baseHistory(domainPreview('p2').parent);
    rerender(
        <QueryClientProvider client={client}>
            {paneTree(selectionOf(domainPreview('p2').parent, 'p2'))}
        </QueryClientProvider>,
    );

    expect(screen.getByText('More details').closest('details')?.open).toBe(false);
});

test('ACT-043 an expense the viewer paid says "You paid" in the meta line', () => {
    const { parent } = domainPreview('p1');
    const expense = parent as ExpenseActivityEvent;
    const paidByViewer: ExpenseActivityEvent = {
        ...expense,
        metadata: { ...expense.metadata, payerId: 'user-2' },
    };

    history.current = baseHistory(paidByViewer);
    renderPane(selectionOf(paidByViewer));

    expect(screen.getByText(/^Trip · You paid · /)).toBeTruthy();
});

test('ACT-043 the split lists each share; the payer row says what they paid', () => {
    renderPane(selectionOf(domainPreview('p1').parent));

    expect(screen.getByText('Exact amounts · 2 people')).toBeTruthy();
    expect(screen.getByText('Member (you)')).toBeTruthy();
    expect(screen.getByText('Owner')).toBeTruthy();
    expect(screen.getByText(/^paid/).textContent).toMatch(/paid 10\sUSD/);
});

test('ACT-043 More details is closed by default and says who added and last edited it', () => {
    const { parent, lastEvent } = domainPreview('p1', { seq: 2 });
    const last = lastEvent as ExpenseActivityEvent;
    const edited: ExpenseActivityEvent = {
        ...last,
        actorSnapshot: { displayName: 'Member', picture: null },
        metadata: { ...last.metadata, amount: usd(12) },
    };

    history.current = baseHistory(parent, [edited]);
    renderPane(selectionOf(lastEvent));

    const details = screen.getByText('More details').closest('details');

    expect(details?.open).toBe(false);
    expect(within(details as HTMLElement).getByText('Added by')).toBeTruthy();
    expect(within(details as HTMLElement).getByText(/^Owner · /)).toBeTruthy();
    expect(within(details as HTMLElement).getByText(/^Member · /)).toBeTruthy();
    expect(within(details as HTMLElement).getByText(/^Amount/).textContent).toMatch(
        /Amount 10\sUSD → 12\sUSD/,
    );
});

test('ACT-043 Edit opens the expense editor on the latest state', async () => {
    const initializeEdit = vi.fn();

    useExpenseModalStore.setState({ initializeEdit });
    renderPane(selectionOf(domainPreview('p1').parent));

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));

    expect(initializeEdit).toHaveBeenCalledWith(editInit.current);
});

test('ACT-043 R2-L1 a manual Edit answers a waiting "Open my changes" request of the entry', async () => {
    useExpenseModalStore.setState({ initializeEdit: vi.fn() });
    useConflictDraftStore.setState({ requestedEntryId: 'entry-p1' });
    renderPane(selectionOf(domainPreview('p1').parent));

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));

    expect(useConflictDraftStore.getState().requestedEntryId).toBeNull();
});

test('ACT-043 a manual Edit keeps a request of another entry', async () => {
    useExpenseModalStore.setState({ initializeEdit: vi.fn() });
    useConflictDraftStore.setState({ requestedEntryId: 'entry-other' });
    renderPane(selectionOf(domainPreview('p1').parent));

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));

    expect(useConflictDraftStore.getState().requestedEntryId).toBe('entry-other');
});

test('ACT-043 an edit is not offered while the shown state may be stale', () => {
    history.current = { ...baseHistory(domainPreview('p1').parent), hasInvalidEvents: true };
    renderPane(selectionOf(domainPreview('p1').parent));

    expect(screen.getByRole('button', { name: 'Edit' })).toHaveProperty('disabled', true);
});

test('ACT-043 a deleted expense keeps Open and offers no Edit', () => {
    const { parent, lastEvent } = domainPreview('p1', { seq: 2, lastAction: 'EXPENSE_REVERSED' });

    history.current = baseHistory(parent, [lastEvent]);
    renderPane(selectionOf(parent));

    expect(screen.getByText('Owner deleted this expense')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open expense' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
});

test('ACT-043 a settlement: who paid whom, Open settlement, no Edit and no split', () => {
    const { parent } = domainPreview('s1');
    const settlement: ActivityEvent = {
        ...parent,
        action: 'SETTLEMENT_CREATED',
        subjectType: 'settlement',
        metadata: {
            type: 'settlement',
            entryId: 'entry-s1',
            groupId: null,
            groupName: null,
            amount: usd(50),
            actorUserId: 'user-1',
            payerId: 'user-1',
            fromDisplayName: 'Owner',
            toDisplayName: 'Member',
        },
    };

    history.current = baseHistory(settlement);
    renderPane(selectionOf(settlement, 's1'));

    expect(screen.getByRole('heading', { level: 2, name: 'Owner paid Member' })).toBeTruthy();
    expect(screen.getByText(/^Direct · /)).toBeTruthy();
    expect(screen.getByText('payment')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open settlement' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByText(/people/)).toBeNull();
});

test('ACT-043 a settlement the viewer paid reads "You paid …" and "you paid"', () => {
    const { parent } = domainPreview('s2');
    const settlement: ActivityEvent = {
        ...parent,
        action: 'SETTLEMENT_CREATED',
        subjectType: 'settlement',
        metadata: {
            type: 'settlement',
            entryId: 'entry-s2',
            groupId: null,
            groupName: null,
            amount: usd(50),
            actorUserId: 'user-2',
            payerId: 'user-2',
            fromDisplayName: 'Member',
            toDisplayName: 'Owner',
        },
    };

    history.current = baseHistory(settlement);
    renderPane(selectionOf(settlement, 's2'));

    expect(screen.getByRole('heading', { level: 2, name: 'You paid Owner' })).toBeTruthy();
    expect(screen.getByText('you paid')).toBeTruthy();
    expect(screen.queryByText('payment')).toBeNull();
});

test('ACT-043 while the chain loads the pane shows a busy skeleton and Open', () => {
    history.current = { ...baseHistory(undefined), isLoading: true };
    renderPane(selectionOf(domainPreview('p1').parent));

    expect(
        screen.getAllByRole('status').some(item => item.getAttribute('aria-busy') === 'true'),
    ).toBe(true);
    expect(screen.getByRole('link', { name: 'Open expense' }).getAttribute('href')).toContain('p1');
});

test('ACT-043 a failed load of the chain offers Retry and Open', async () => {
    const failed = { ...baseHistory(undefined), isError: true };

    history.current = failed;
    renderPane(selectionOf(domainPreview('p1').parent));

    expect(screen.getByRole('link', { name: 'Open expense' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(failed.reload).toHaveBeenCalledOnce();
});

test('ACT-043 a group update shows what changed (ACT-042)', () => {
    const event: GroupActivityEvent = {
        id: 'group-updated-id',
        seq: 9,
        domain: 'GROUP',
        action: 'GROUP_UPDATED',
        actorUserId: 'user-1',
        actorSnapshot: { displayName: 'Owner', picture: null },
        subjectType: 'group',
        subjectId: 'group-1',
        groupId: 'group-1',
        createdAt: 1_700_000_000,
        parentActivityId: null,
        metadata: { type: 'group', groupId: 'group-1', groupName: 'Trip' },
    };

    renderPane(selectionOf(event, event.id));

    expect(screen.getByTestId('group-updated-details').textContent).toBe('group-updated-id');
    expect(liveRegion().textContent).toBe('Group updated');
});
