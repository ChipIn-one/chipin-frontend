// GRP-064 (#1235): the group page's supporting pane from `lg` (the #1098 rail's balances, then
// Members with Add people and the Invite card).
import { Theme } from '@radix-ui/themes';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { UserSettings } from 'api/chipin.types';
import { EXPENSE_SPLIT_MODES } from 'constants/chipin';
import { currencyRatesKeys, EMPTY_CURRENCY_RATES } from 'entities/currency-rates';
import type { SelfUser } from 'entities/users';
import { AddExpenseModal } from 'features/add-expense';
import { saveLocalUser } from 'helpers/localStorage';
import { useAuthStore } from 'store/authStore';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { groupBalances, groupUser, testGroup } from 'test/groupFixtures';
import { seedGroupsList } from 'test/groupsList';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';
import { seedSelfUser } from 'test/selfUserSeed';

import { GroupBalancesTab } from './GroupBalancesTab';
import { GroupPane } from './GroupPane';

import 'i18n/index';

const clipboard = vi.hoisted(() => ({
    copyTextToClipboard: vi.fn((): Promise<'copied' | 'unsupported'> => Promise.resolve('copied')),
}));

vi.mock('helpers/clipboard', () => ({
    copyTextToClipboard: clipboard.copyTextToClipboard,
}));

vi.mock('helpers/toast', () => ({
    toast: { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock('components/OfflineQRCode', () => ({
    OfflineQRCode: () => <div data-testid="qr-code" />,
}));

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

type PaneProps = Parameters<typeof GroupPane>[0];

/** The pane as the page shows it: inside the supporting pane landmark. */
const paneTree = (props: PaneProps) => (
    <aside aria-label="Group balances and members">
        <GroupPane {...props} />
    </aside>
);

const renderPaneAndTab = () => {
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
                {paneTree({ group, isLoading: false })}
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

const renderPane = (props: PaneProps) =>
    renderWithQueryClient(
        <Theme>
            <MemoryRouter>{paneTree(props)}</MemoryRouter>
        </Theme>,
        createTestQueryClient(),
    );

const paneOf = () => screen.getByRole('complementary', { name: 'Group balances and members' });

beforeEach(() => {
    saveLocalUser({ role: 'USER', settings });
    seedSelfUser(self);
    clipboard.copyTextToClipboard.mockClear();
    useExpenseModalStore.getState().reset();
});

test('GRP-064 the pane: the balance card and the per-person balances, matching the Balances tab', () => {
    renderPaneAndTab();

    const pane = paneOf();
    const card = within(pane).getByRole('region', { name: 'Your balance in Lisbon trip' });

    // #1235 G6: labelled "Your balance", the net +45 without the owed/owing split (55 and 10).
    expect(card.textContent).toContain('Your balance');
    expect(card.textContent).not.toContain('In Lisbon trip');
    expect(card.textContent).toContain('45');
    expect(card.querySelector('[data-split]')).toBeNull();
    expect(card.textContent).not.toContain('55');

    const balances = within(pane).getByRole('region', { name: 'Balances' });
    const paneRows = rowsOf(balances);
    const tabRows = rowsOf(screen.getByTestId('balances-tab'));

    // One source: the pane lists the same people with the same numbers as the Balances tab.
    expect(paneRows).toHaveLength(3);
    expect(tabRows).toHaveLength(3);
    for (const [index, [name, amount]] of [
        ['Sam', '30'],
        ['Jordan', '25'],
        ['Riley', '10'],
    ].entries()) {
        expect(paneRows[index]).toContain(name);
        expect(paneRows[index]).toContain(amount);
        expect(tabRows[index]).toContain(name);
        expect(tabRows[index]).toContain(amount);
    }
    // #1076 is undecided: the pane rows have no per-row Settle up; the tab keeps it.
    expect(within(balances).queryAllByRole('button')).toHaveLength(0);
    expect(
        within(screen.getByTestId('balances-tab')).getAllByRole('button', { name: 'Settle up' }),
    ).toHaveLength(3);
});

test('GRP-064 a pane Balances row shows the balance as its trailing amount, with no Owner badge', () => {
    // #1235 G7: the owner (Sam here) has no badge in the Balances card; Members keeps it.
    const ownedBySam = {
        ...group,
        creator: groupUser('sam', 'Sam'),
        members: [
            ...group.members,
            { user: groupUser('kim', 'Kim'), balancesByCurrency: groupBalances({}) },
            {
                user: groupUser('lee', 'Lee'),
                balancesByCurrency: groupBalances({ USD: 5, EUR: -3 }),
            },
        ],
    };

    renderPane({ group: ownedBySam, isLoading: false });

    const balances = within(paneOf()).getByRole('region', { name: 'Balances' });
    const [sam, , riley, kim, lee] = rowElementsOf(balances);

    expect(balances.textContent).not.toContain('Owner');
    // One debt: the amount over its words on screen, one phrase in the text (the e2e
    // `expectBalance` reads "You owe 10 USD"), as the row's trailing.
    expect(sam?.querySelector('[data-tone="owed"]')?.textContent).toBe('You are owed 30 USD');
    expect(riley?.querySelector('[data-tone="owing"]')?.textContent).toBe('You owe 10 USD');
    expect(
        within(balances).getAllByText(/^You owe\b/, { selector: '[data-tone]' })[0]?.textContent,
    ).toBe('You owe 10 USD');
    // Settled up, or debts in more than one currency: the exact balance lines, trailing.
    expect(kim?.textContent).toContain('Settled up');
    expect(lee?.textContent).toContain('You are owed 5 USD');
    expect(lee?.textContent).toContain('You owe 3 EUR');
    expect(within(paneOf()).getByRole('region', { name: 'Members' }).textContent).toContain(
        'Owner',
    );
});

test('GRP-064 the pane lists every member, the owner and you marked, and Add people opens the sheet', () => {
    const onAddPeople = vi.fn();

    renderPane({ group, isLoading: false, onAddPeople });

    const members = within(paneOf()).getByRole('region', { name: 'Members' });
    const text = members.textContent ?? '';

    for (const name of ['Alex', 'Sam', 'Jordan', 'Riley']) {
        expect(text).toContain(name);
    }
    expect(text).toContain('Owner');
    expect(text).toContain('You');

    fireEvent.click(within(members).getByRole('button', { name: 'Add people' }));

    expect(onAddPeople).toHaveBeenCalledTimes(1);
});

test('GRP-064 the Invite card copies the group link and shows the QR code in place', async () => {
    renderPane({ group, isLoading: false });

    const invite = within(paneOf()).getByRole('region', { name: 'Invite to Lisbon trip' });

    expect(invite.textContent).toContain('Anyone with the link can join this group.');

    fireEvent.click(within(invite).getByRole('button', { name: 'Copy link' }));

    await within(invite).findByRole('button', { name: 'Copied' });
    expect(clipboard.copyTextToClipboard).toHaveBeenCalledTimes(1);
    expect(clipboard.copyTextToClipboard.mock.calls[0]).toEqual([
        expect.stringContaining(group.inviteToken),
    ]);

    const qrButton = within(invite).getByRole('button', { name: 'Show QR code' });

    expect(qrButton.getAttribute('aria-expanded')).toBe('false');
    expect(within(invite).queryByTestId('qr-code')).toBeNull();

    fireEvent.click(qrButton);

    expect(
        within(invite).getByRole('button', { name: 'Hide QR code' }).getAttribute('aria-expanded'),
    ).toBe('true');
    expect(within(invite).getByTestId('qr-code')).toBeTruthy();
});

test('GRP-064 the pane of a group without other members shows the Balances empty state', () => {
    renderPane({
        group: { ...group, members: [{ user: viewer, balancesByCurrency: {} }] },
        isLoading: false,
    });

    const balances = within(paneOf()).getByRole('region', { name: 'Balances' });

    // DSH-025: the Balances empty state's Invite people opens the InviteSheet, so it is a button.
    expect(within(balances).getByRole('button', { name: /Invite people/ })).toBeTruthy();
});

test('GRP-064 while the group detail loads the pane shows the card skeleton and skeleton rows', () => {
    renderPane({ group, isLoading: true });

    const pane = paneOf();
    const balances = within(pane).getByRole('region', { name: 'Balances' });

    // DSH-023: the balance card is the balance header skeleton in a busy labelled group.
    expect(
        within(pane).getByRole('status', { name: 'Loading balance' }).getAttribute('aria-busy'),
    ).toBe('true');
    expect(within(pane).queryByRole('region', { name: 'Your balance in Lisbon trip' })).toBeNull();
    expect(within(balances).queryByText('Sam')).toBeNull();
    expect(balances.lastElementChild?.getAttribute('aria-busy')).toBe('true');
    expect(rowElementsOf(balances)).toHaveLength(3);
    rowElementsOf(balances).forEach(row => expect(row.hasAttribute('data-skeleton')).toBe(true));
});

test('GRP-064 on the first read (no group yet) the pane shows only the placeholders', () => {
    const { container } = renderPane({ isLoading: true });

    const pane = paneOf();

    expect(
        container.querySelector('[data-skeleton-group] [data-balance-header-skeleton]'),
    ).not.toBeNull();
    expect(
        rowElementsOf(within(pane).getByRole('region', { name: 'Balances' })).every(row =>
            row.hasAttribute('data-skeleton'),
        ),
    ).toBe(true);
    expect(within(pane).queryByRole('region', { name: 'Members' })).toBeNull();
});

const membersOf = () => within(paneOf()).getByRole('region', { name: 'Members' });

const openMemberMenu = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    act(() => {
        within(membersOf())
            .getByRole('button', { name: `More for ${name}` })
            .focus();
    });
    await user.keyboard('{Enter}');

    return screen.findByRole('menu');
};

const menuItemNames = (menu: HTMLElement): string[] =>
    within(menu)
        .getAllByRole('menuitem')
        .map(item => item.textContent ?? '');

test('GRP-064 each other member row has a More button; the viewer row has none', () => {
    renderPane({ group, isLoading: false, canAddExpense: true });

    const members = membersOf();

    for (const name of ['Sam', 'Jordan', 'Riley']) {
        expect(within(members).getByRole('button', { name: `More for ${name}` })).toBeTruthy();
    }
    expect(within(members).queryByRole('button', { name: 'More for Alex' })).toBeNull();
});

test('GRP-064 the owner sees Settle up, Add expense and Remove from group for a member with a debt', async () => {
    const user = userEvent.setup();

    renderPane({ group, isLoading: false, canAddExpense: true });

    const menu = await openMemberMenu(user, 'Sam');

    expect(menuItemNames(menu)).toEqual(['Settle up', 'Add expense', 'Remove from group']);
});

test('GRP-064 Settle up opens the settle-up flow on the member debt, skipping Choose a debt', async () => {
    const user = userEvent.setup();

    renderPane({ group, isLoading: false, canAddExpense: true });

    const menu = await openMemberMenu(user, 'Sam');

    await user.click(within(menu).getByRole('menuitem', { name: 'Settle up' }));

    const dialog = await screen.findByRole('dialog', { name: 'Settle up' });

    // The payment of Sam's one debt, not the list of debts to choose from.
    expect(within(dialog).queryByRole('heading', { name: 'Choose a debt' })).toBeNull();
    expect(dialog.textContent).toContain('Sam');
    expect(document.activeElement?.tagName).not.toBe('INPUT');
});

test('GRP-064 Add expense opens the group editor split between you and the member, the others unselected', async () => {
    const user = userEvent.setup();
    const client = createTestQueryClient();

    client.setQueryData(currencyRatesKeys.all, EMPTY_CURRENCY_RATES);
    useAuthStore.setState({ status: 'authenticated' });
    seedGroupsList([group]);
    renderWithQueryClient(
        <Theme>
            <MemoryRouter initialEntries={[`/group/${group.id}`]}>
                {paneTree({ group, isLoading: false, canAddExpense: true })}
                <AddExpenseModal />
            </MemoryRouter>
        </Theme>,
        client,
    );

    const menu = await openMemberMenu(user, 'Jordan');

    await user.click(within(menu).getByRole('menuitem', { name: 'Add expense' }));

    const dialog = await screen.findByRole('dialog', { name: 'New expense' });

    await waitFor(() => expect(useExpenseModalStore.getState().groupId).toBe(group.id));
    const state = useExpenseModalStore.getState();

    expect(state.targetMode).toBe('group');
    // Every member is listed; only you and Jordan are in the equal split, you paid.
    expect(state.includedParticipantIds).toEqual({
        alex: true,
        jordan: true,
        sam: false,
        riley: false,
    });
    expect(state.paidById).toBe('alex');
    expect(state.splitMode).toBe(EXPENSE_SPLIT_MODES.EQUAL);
    // #1123: opening the editor focuses no text field.
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
    expect(document.activeElement).not.toBeInstanceOf(HTMLTextAreaElement);
});

test('GRP-064 Remove from group asks the kick confirmation; Cancel returns the focus to More', async () => {
    const user = userEvent.setup();

    renderPane({ group, isLoading: false, canAddExpense: true });

    const menu = await openMemberMenu(user, 'Riley');

    act(() => {
        within(menu).getByRole('menuitem', { name: 'Remove from group' }).focus();
    });
    await user.keyboard('{Enter}');

    const dialog = await screen.findByRole('alertdialog');

    expect(dialog.textContent).toContain('Riley');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(document.activeElement).toBe(
        within(membersOf()).getByRole('button', { name: 'More for Riley' }),
    );
});

test('GRP-064 a member (not the owner) gets no Remove, and no Settle up without a debt', async () => {
    const user = userEvent.setup();
    const owner = groupUser('sam', 'Sam');

    renderPane({
        group: {
            ...group,
            creator: owner,
            members: [
                { user: viewer, balancesByCurrency: {} },
                { user: owner, balancesByCurrency: {} },
            ],
        },
        isLoading: false,
        canAddExpense: true,
    });

    const menu = await openMemberMenu(user, 'Sam');

    expect(menuItemNames(menu)).toEqual(['Add expense']);
});

test('GRP-064 a row without any item has no More button', () => {
    const owner = groupUser('sam', 'Sam');

    renderPane({
        group: {
            ...group,
            creator: owner,
            members: [
                { user: viewer, balancesByCurrency: {} },
                { user: owner, balancesByCurrency: {} },
            ],
        },
        isLoading: false,
        canAddExpense: false,
    });

    expect(within(membersOf()).queryByRole('button', { name: /^More for/ })).toBeNull();
});
