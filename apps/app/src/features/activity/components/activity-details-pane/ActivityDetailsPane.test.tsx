// ACT-043 (#1235): the supporting pane of the desktop Activity page shows the selected row.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { ActivityEvent, ExpenseActivityEvent, GroupActivityEvent } from 'entities/activity';
import type { ActivityHistoryResult } from 'hooks/useActivityHistory';
import { currencyCode, fromUnits } from 'shared/money';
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

const renderPane = (selection: ActivitySelectionItem | null) =>
    renderWithQueryClient(
        <MemoryRouter>
            <ActivityDetailsPane selection={selection} />
        </MemoryRouter>,
    );

const selectionOf = (event: ActivityEvent, activityId = 'p1'): ActivitySelectionItem => ({
    event,
    activityId,
});

beforeEach(() => {
    history.current = baseHistory(domainPreview('p1').parent);
});

test('ACT-043 with no row selected the pane asks to select one', () => {
    renderPane(null);

    expect(screen.getByRole('heading', { level: 2, name: 'Details' })).toBeTruthy();
    expect(screen.getByText('Select an activity to see its details.')).toBeTruthy();
});

test('ACT-043 an expense: the hero, the total, the viewer part, Open expense and Edit', () => {
    const { parent } = domainPreview('p1');

    renderPane(selectionOf(parent));

    const card = screen.getByRole('region', { name: 'Expense p1' });
    const hero = within(card).getByRole('heading', { level: 2, name: 'Expense p1' }).parentElement
        ?.parentElement?.parentElement;

    expect(hero?.getAttribute('aria-live')).toBe('polite');
    expect(within(card).getByText(/^Trip · Owner paid · /)).toBeTruthy();
    // The hero amount is the expense total; the viewer's part is under it in the debt colour.
    expect(within(hero as HTMLElement).getByText(/^10\sUSD$/)).toBeTruthy();
    expect(within(card).getByText(/you borrowed/).textContent).toMatch(/you borrowed 6\sUSD/);
    expect(within(card).getByRole('link', { name: 'Open expense' }).getAttribute('href')).toContain(
        'p1',
    );
    expect(within(card).getByRole('button', { name: 'Edit' })).toHaveProperty('disabled', false);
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

test('ACT-043 while the chain loads the pane shows a busy skeleton and Open', () => {
    history.current = { ...baseHistory(undefined), isLoading: true };
    renderPane(selectionOf(domainPreview('p1').parent));

    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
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
});
