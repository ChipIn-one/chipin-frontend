// #1098 Flow-Group-Desktop: the desktop right rail of the group page.
import { Theme } from '@radix-ui/themes';
import { screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test } from 'vitest';

import type { UserSettings } from 'api/chipin.types';
import { currencyRatesKeys } from 'entities/currency-rates';
import type { SelfUser } from 'entities/users';
import { saveLocalUser } from 'helpers/localStorage';
import { groupBalances, groupUser, testGroup } from 'test/groupFixtures';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';
import { seedSelfUser } from 'test/selfUserSeed';

import { GroupBalanceRail } from './GroupBalanceRail';
import { GroupBalancesTab } from './GroupBalancesTab';

import 'i18n/index';

const settings = {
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
} satisfies UserSettings;

const viewer = groupUser('alex', 'Alex');

const self: SelfUser = {
    id: viewer.id,
    email: viewer.email,
    displayName: viewer.displayName,
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-alex',
    settings,
    createdAt: 1,
    updatedAt: 1,
};

// The board's sums: Sam owes you 30, Jordan owes you 25, you owe Riley 10 (net +45 USD).
const group = {
    ...testGroup('lisbon', { name: 'Lisbon trip', creator: viewer }),
    members: [
        { user: viewer, balancesByCurrency: {} },
        { user: groupUser('sam', 'Sam'), balancesByCurrency: groupBalances({ USD: 30 }) },
        { user: groupUser('jordan', 'Jordan'), balancesByCurrency: groupBalances({ USD: 25 }) },
        { user: groupUser('riley', 'Riley'), balancesByCurrency: groupBalances({ USD: -10 }) },
    ],
};

const renderRailAndTab = () => {
    const client = createTestQueryClient();

    client.setQueryData(currencyRatesKeys.all, {
        base: 'USD',
        timestamp: 1,
        fetchedAt: 1,
        stale: false,
        rates: { USD: '1' },
    });

    return renderWithQueryClient(
        <Theme>
            <MemoryRouter>
                <GroupBalanceRail group={group} isLoading={false} />
                <div data-testid="balances-tab">
                    <GroupBalancesTab group={group} />
                </div>
            </MemoryRouter>
        </Theme>,
        client,
    );
};

/** The rows, in order, of the list that ends `container` (the rows are its children). */
const rowElementsOf = (container: HTMLElement): Element[] =>
    Array.from(container.lastElementChild?.children ?? []);

/** Each row's text without its buttons (the tab's per-row Settle up). */
const rowsOf = (container: HTMLElement): string[] =>
    rowElementsOf(container).map(row => {
        const copy = row.cloneNode(true);

        if (copy instanceof Element) {
            copy.querySelectorAll('button').forEach(button => button.remove());
        }
        return copy.textContent ?? '';
    });

const renderRail = (props: { group?: typeof group; isLoading: boolean }) =>
    renderWithQueryClient(
        <Theme>
            <MemoryRouter>
                <GroupBalanceRail {...props} />
            </MemoryRouter>
        </Theme>,
        createTestQueryClient(),
    );

const railOf = () => screen.getByRole('complementary', { name: 'Group balances' });

beforeEach(() => {
    saveLocalUser({ role: 'USER', settings });
    seedSelfUser(self);
});

test('DSH-020 the rail: the balance card and the per-person balances, matching the Balances tab', () => {
    renderRailAndTab();

    const rail = railOf();
    const card = within(rail).getByRole('region', { name: 'Your balance in Lisbon trip' });

    // The card: net +45 with the split (owed 55, owe 10).
    expect(card.textContent).toContain('45');
    expect(card.textContent).toContain('55');
    expect(card.textContent).toContain('10');

    const balances = within(rail).getByRole('region', { name: 'Balances' });
    const railRows = rowsOf(balances);

    expect(railRows).toHaveLength(3);
    expect(railRows[0]).toContain('Sam');
    expect(railRows[0]).toContain('30');
    expect(railRows[1]).toContain('Jordan');
    expect(railRows[1]).toContain('25');
    expect(railRows[2]).toContain('Riley');
    expect(railRows[2]).toContain('10');
    // One source: the rail lists exactly what the Balances tab lists.
    expect(railRows).toEqual(rowsOf(screen.getByTestId('balances-tab')));
    // #1076 is undecided: the rail rows have no per-row Settle up; the tab keeps it.
    expect(within(balances).queryAllByRole('button')).toHaveLength(0);
    expect(
        within(screen.getByTestId('balances-tab')).getAllByRole('button', { name: 'Settle up' }),
    ).toHaveLength(3);
});

test('DSH-020 the rail of a group without other members shows the Balances empty state', () => {
    renderRail({
        group: { ...group, members: [{ user: viewer, balancesByCurrency: {} }] },
        isLoading: false,
    });

    const balances = within(railOf()).getByRole('region', { name: 'Balances' });

    // DSH-025: the Balances empty state's Invite people opens the InviteSheet, so it is a button.
    expect(within(balances).getByRole('button', { name: /Invite people/ })).toBeTruthy();
});

test('DSH-020 while the group detail loads the rail shows the card skeleton and skeleton rows', () => {
    renderRail({ group, isLoading: true });

    const rail = railOf();
    const balances = within(rail).getByRole('region', { name: 'Balances' });

    expect(rail.getAttribute('aria-busy')).toBe('true');
    // DSH-023: the balance card is the balance header skeleton in a busy labelled group.
    expect(
        within(rail).getByRole('status', { name: 'Loading balance' }).getAttribute('aria-busy'),
    ).toBe('true');
    expect(within(rail).queryByRole('region', { name: 'Your balance in Lisbon trip' })).toBeNull();
    expect(within(balances).queryByText('Sam')).toBeNull();
    expect(rowElementsOf(balances)).toHaveLength(3);
    rowElementsOf(balances).forEach(row => expect(row.hasAttribute('data-skeleton')).toBe(true));
});

test('DSH-020 on the first read (no group yet) the rail shows only the placeholders', () => {
    const { container } = renderRail({ isLoading: true });

    const rail = railOf();

    expect(rail.getAttribute('aria-busy')).toBe('true');
    expect(
        container.querySelector('[data-skeleton-group] [data-balance-header-skeleton]'),
    ).not.toBeNull();
    expect(
        rowElementsOf(within(rail).getByRole('region', { name: 'Balances' })).every(row =>
            row.hasAttribute('data-skeleton'),
        ),
    ).toBe(true);
});
