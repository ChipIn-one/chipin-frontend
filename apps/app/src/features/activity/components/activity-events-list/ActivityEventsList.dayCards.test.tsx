// DSH-030 (#1235): from `lg` a feed puts the entries of one day in one card (a list named by the
// date), the day header is the date alone, and each row reads "Group · who paid" with the viewer's
// share and its word on the right. Below `lg` the feed keeps a card per entry.
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';
import type { ActivityEvent as DomainActivityEvent, ActivityPreview } from 'entities/activity';
import { i18n } from 'i18n';
import { type Money, moneyInputText } from 'shared/money';
import { domainPreview, domainSettlementEvent } from 'test/activityFixtures';
import { getOrThrow } from 'test/getOrThrow';

import { ActivitySelectionContext, type ActivitySelectionItem } from '../activity-event';

import { ActivityEventsList } from './ActivityEventsList';

import 'i18n/index';

vi.mock('basics', importOriginal =>
    importOriginal<typeof import('basics')>().then(basics => ({
        ...basics,
        Amount: ({ money, tokenCode }: { money?: Money; tokenCode?: string }) => (
            <span data-testid="amount">
                {money ? moneyInputText(money) : null} {tokenCode}
            </span>
        ),
    })),
);

// The viewer is user-2: in each fixture expense user-1 ("Owner") paid 10 USD, user-2's share is 6.
vi.mock('hooks/useSelfUser', () => ({
    useSelfUser: () => ({ id: 'user-2' }),
    useUserSetting: () => true,
}));

vi.mock('components/empty-state-preset', () => ({
    EmptyStatePreset: () => null,
}));

afterEach(() => i18n.changeLanguage('en'));

const DAY = 86_400;

/** A fixture preview whose chain starts `daysAgo` days before the fixtures' day. */
const previewOn = (id: string, daysAgo = 0): ActivityPreview => {
    const preview = domainPreview(id);
    const createdAt = preview.parent.createdAt - daysAgo * DAY;

    return {
        parent: { ...preview.parent, createdAt },
        lastEvent: { ...preview.lastEvent, createdAt },
    };
};

const settlement = (): DomainActivityEvent => {
    const event: AppEvent = {
        id: 'settlement-activity',
        seq: 1,
        domain: 'LEDGER',
        action: 'SETTLEMENT_CREATED',
        actorUserId: 'user-1',
        actorSnapshot: { displayName: 'Owner', picture: null },
        subjectType: 'settlement',
        subjectId: 'settlement-1',
        groupId: 'group-1',
        metadata: {
            type: 'settlement',
            entryId: 'settlement-1',
            groupId: 'group-1',
            groupName: 'Trip',
            amount: 5,
            currency: 'USD',
            actorUserId: 'user-1',
            payerId: 'user-1',
            fromDisplayName: 'Owner',
            toDisplayName: 'Member',
        },
        createdAt: 1_700_000_001,
        parentActivityId: null,
    };

    return domainSettlementEvent(event);
};

const renderAt = (path: string, ui: ReactNode) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/" element={ui} />
                <Route path="/groups/:groupId" element={ui} />
            </Routes>
        </MemoryRouter>,
    );

test('DSH-030 the entries of one day share one list named by the date; each day has its own', () => {
    renderAt(
        '/',
        <ActivityEventsList
            previews={[previewOn('p1'), previewOn('p2'), previewOn('p3', 3)]}
            isShowSummary
            isNavigable
            isDayCards
        />,
    );

    const headings = screen.getAllByRole('heading', { level: 3 });
    const lists = screen.getAllByRole('list');

    expect(headings).toHaveLength(2);
    expect(lists).toHaveLength(2);
    expect(screen.getByRole('list', { name: headings[0]?.textContent ?? '' })).toBe(lists[0]);
    expect(screen.getByRole('list', { name: headings[1]?.textContent ?? '' })).toBe(lists[1]);
    expect(within(getOrThrow(lists, 0)).getAllByRole('listitem')).toHaveLength(2);
    expect(within(getOrThrow(lists, 1)).getAllByRole('listitem')).toHaveLength(1);
});

test('DSH-030 the day header is the date alone: no day total', () => {
    const { container } = renderAt(
        '/',
        <ActivityEventsList
            previews={[previewOn('p1'), previewOn('p2')]}
            isShowSummary
            isDayCards
        />,
    );

    const heading = screen.getByRole('heading', { level: 3 });

    // The fixtures' day total would read "You borrowed 12 USD" under the phone divider.
    expect(heading.parentElement?.textContent).toBe(heading.textContent);
    expect(container.textContent).not.toMatch(/You borrowed|You lent/);
    expect(container.textContent).not.toMatch(/12 USD/);
});

test('DSH-030 the day header level follows the page headings', () => {
    renderAt(
        '/',
        <ActivityEventsList previews={[previewOn('p1')]} isDayCards dayHeadingLevel="h2" />,
    );

    expect(screen.getByRole('heading', { level: 2 })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
});

test('DSH-030 an expense row reads "Group · who paid", the share first and its word under it', () => {
    renderAt('/', <ActivityEventsList previews={[previewOn('p1')]} isNavigable isDayCards />);

    const row = screen.getByRole('link');

    expect(within(row).getByText('Expense p1')).toBeTruthy();
    expect(within(row).getByText('Trip · Owner paid')).toBeTruthy();

    // No group badge: the group name is only on the second line.
    expect(within(row).queryByText('Trip')).toBeNull();

    const share = within(row).getByText('6 USD');
    const word = within(row).getByText('you borrowed');

    // The amount comes before its word (the word sits under it).
    expect(share.compareDocumentPosition(word) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(share.closest('[data-tone]')?.getAttribute('data-tone')).toBe('owing');
});

test('DSH-030 in the group feed the row names who paid and the total, not the group', () => {
    renderAt(
        '/groups/group-1',
        <ActivityEventsList previews={[previewOn('p1')]} isNavigable isDayCards />,
    );

    const row = screen.getByRole('link');

    expect(row.textContent).toContain('Owner paid 10 USD');
    expect(row.textContent).not.toContain('Trip');
});

test('DSH-030 a settlement row names who paid whom, the group, the amount and its word', () => {
    renderAt('/', <ActivityEventsList log={[settlement()]} isNavigable isDayCards />);

    const row = screen.getByRole('link');

    expect(within(row).getByText('Owner paid Member')).toBeTruthy();
    expect(within(row).getByText('Trip')).toBeTruthy();
    expect(within(row).getByText('5 USD')).toBeTruthy();
    expect(within(row).getByText('payment')).toBeTruthy();
});

test('ACT-043 a day card row still selects itself for the pane and is the current row', () => {
    const onSelect = vi.fn<(item: ActivitySelectionItem) => void>();
    const log = [previewOn('p1').parent, previewOn('p2').parent];

    const { rerender } = render(
        <MemoryRouter>
            <ActivitySelectionContext.Provider value={{ selectedEventId: null, onSelect }}>
                <ActivityEventsList log={log} isNavigable isDayCards />
            </ActivitySelectionContext.Provider>
        </MemoryRouter>,
    );

    fireEvent.click(getOrThrow(screen.getAllByRole('link'), 0));

    expect(onSelect).toHaveBeenCalledWith({ event: log[0], activityId: 'p1' });

    rerender(
        <MemoryRouter>
            <ActivitySelectionContext.Provider value={{ selectedEventId: 'p1', onSelect }}>
                <ActivityEventsList log={log} isNavigable isDayCards />
            </ActivitySelectionContext.Provider>
        </MemoryRouter>,
    );

    const links = screen.getAllByRole('link');

    expect(getOrThrow(links, 0).getAttribute('aria-current')).toBe('true');
    expect(getOrThrow(links, 1).hasAttribute('aria-current')).toBe(false);
});

test('DSH-030 below `lg` each entry keeps its own card under the divider with the day total', () => {
    const { container } = renderAt(
        '/',
        <ActivityEventsList previews={[previewOn('p1'), previewOn('p2')]} isShowSummary />,
    );

    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.textContent).toMatch(/You borrowed/);
    expect(screen.getAllByText('Trip')).toHaveLength(2);
});
