// USR-014 (#1235): from `lg` the Friends page is three-pane: the title row with Add friend, the
// search at rest and the list ("With balances", one row per friend with the net in the default
// currency; "Settled up" folded) in the content pane; Invite a friend and Totals in the pane.
// Below `lg` (a phone width) the same list without the pane and without a currency filter.
import { Theme } from '@radix-ui/themes';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { currencyRatesKeys } from 'entities/currency-rates';
import { useAuthStore } from 'store/authStore';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { setupMswServer } from 'test/mswServer';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { FriendsPage } from './FriendsPage';

import 'i18n/index';

// The viewport: the `lg` query (1280, MEDIA_QUERIES.fromLg) matches only while `isDesktop`; a
// coarse pointer (with `navigator.share`, the native share sheet) only while `isCoarse`.
const layout = vi.hoisted(() => {
    const state = { isDesktop: true, isCoarse: false };

    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
            matches:
                (state.isDesktop && query === '(min-width: 1280px)') ||
                (state.isCoarse && query === '(pointer: coarse)'),
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            addListener: () => undefined,
            removeListener: () => undefined,
        }),
    });
    return state;
});

vi.mock('hooks/useSelfUser', async importOriginal => {
    const original = await importOriginal<typeof import('hooks/useSelfUser')>();
    const self = { id: 'self', inviteToken: 'invite-token-0123456789' };

    return {
        ...original,
        useSelfUser: () => self,
        // No settings: the default currency is USD.
        useUserSetting: <T,>(pick: (settings: null) => T): T => pick(null),
        // The empty list's onboarding (FriendInviteEmptyState) reads the self user's state.
        useSelfUserState: () => ({
            user: self,
            isLoading: false,
            isFetched: true,
            isError: false,
            hasRefreshError: false,
            refetch: () => undefined,
        }),
    };
});

vi.mock('components/AddExpenseButton', () => ({
    AddExpenseButton: () => null,
}));

const named = (
    id: string,
    displayName: string,
    balances: Parameters<typeof createKnownUser>[1] = [],
    overrides: Parameters<typeof createKnownUser>[2] = {},
) => {
    const friend = createKnownUser(id, balances, overrides);

    return { ...friend, user: { ...friend.user, displayName } };
};

const server = setupMswServer();

beforeEach(() => {
    rates = { EUR: '0.5' };
    layout.isDesktop = true;
    layout.isCoarse = false;
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    seedKnownUsers([
        named('friend-1', 'Jo', [['USD', -45_500_000n]]),
        named('friend-2', 'Mia', [
            ['EUR', 250_000n],
            ['USD', 710_000n],
        ]),
        named('friend-3', 'Lee'),
        named('friend-4', 'Kai'),
    ]);
});

afterEach(() => {
    delete (navigator as { share?: unknown }).share;
});

// The display rates against USD (the default currency): 1 USD = 0.5 EUR, so 25 EUR is ~50 USD.
let rates: Record<string, string> = { EUR: '0.5' };

/** `areRatesLoaded: false`: the rates' first load stays pending. */
const renderPage = (client = createTestQueryClient(), { areRatesLoaded = true } = {}) => {
    if (areRatesLoaded) {
        client.setQueryData(currencyRatesKeys.all, {
            base: 'USD',
            rates,
            timestamp: 1,
            fetchedAt: 1,
            stale: false,
        });
    }

    return renderWithQueryClient(
        <MemoryRouter>
            <Theme>
                <FriendsPage />
            </Theme>
        </MemoryRouter>,
        client,
    );
};

const pane = () => screen.getByRole('complementary', { name: 'Invite and totals' });

const settledToggle = () => screen.getByRole('button', { name: /^Settled up/ });

/** The "With balances" row of a friend (its outer element in the list). */
const friendRow = (name: string): HTMLElement => {
    const row = screen.getByText(name).closest('[class*="row"]')?.parentElement;

    if (!(row instanceof HTMLElement)) {
        throw new Error(`No row for ${name}`);
    }
    return row;
};

test('USR-014 DSH-029 the title row with Add friend and the search at rest; the title takes the focus', () => {
    renderPage();

    const title = screen.getByRole('heading', { level: 1, name: 'Friends' });
    const search = screen.getByRole('textbox', { name: 'Search friends' });

    expect(document.activeElement).toBe(title);
    expect(document.activeElement).not.toBe(search);
    expect(screen.getByRole('button', { name: 'Add friend' })).toBeTruthy();
    expect(within(pane()).getByRole('heading', { name: 'Invite a friend' })).toBeTruthy();
    expect(within(pane()).getByRole('heading', { name: 'Totals' })).toBeTruthy();
});

test('USR-014 Add friend opens the invite sheet', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Add friend' }));

    expect(screen.getByRole('dialog', { name: 'Invite a friend' })).toBeTruthy();
});

test('USR-014 one row per friend with a converted `~` net; "Settled up" is folded', async () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'With balances' })).toBeTruthy();
    // Mia: 25 EUR (~50 USD) and 71 USD owed to the viewer, one row with ~121 USD.
    expect(screen.getAllByText('Mia')).toHaveLength(1);
    expect(friendRow('Mia').textContent).toMatch(/~121.*USD.*owes you/);
    // Jo: one USD balance, no conversion, so no `~`.
    expect(friendRow('Jo').textContent).toMatch(/4\.55K.*USD.*you owe/);
    expect(friendRow('Jo').textContent).not.toContain('~');
    expect(screen.queryByText('Lee')).toBeNull();

    const toggle = settledToggle();

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(toggle).getByText('2 friends · nothing owed')).toBeTruthy();
    expect(within(toggle).getByText('Show')).toBeTruthy();

    await userEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(within(toggle).getByText('Hide')).toBeTruthy();
    expect(screen.getByText('Lee')).toBeTruthy();
    expect(screen.getByText('Kai')).toBeTruthy();

    await userEvent.click(toggle);

    expect(screen.queryByText('Lee')).toBeNull();
});

test('USR-014 the multi-currency toggle opens the statement in place', async () => {
    renderPage();

    const toggle = screen.getByRole('button', { name: 'Mia: 2 currencies' });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: 'Balances with Mia by currency' })).toBeNull();
    // Not inside a link or another button: the row stays static, its menu stays separate.
    expect(toggle.closest('a')).toBeNull();
    expect(toggle.parentElement?.closest('button')).toBeNull();

    await userEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const statement = screen.getByRole('list', { name: 'Balances with Mia by currency' });

    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toContain(
        statement,
    );
    expect(
        within(statement)
            .getAllByRole('listitem')
            .map(line => line.textContent),
    ).toEqual([
        expect.stringMatching(/^EUR25(\.00)? EUR owes you~50(\.00)? USD$/),
        expect.stringMatching(/^USD71(\.00)? USD owes you$/),
    ]);

    await userEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: 'Balances with Mia by currency' })).toBeNull();
});

test('USR-014 N/A on a missing rate: the row, the totals net, no bar, By currency open', async () => {
    rates = {};
    renderPage();

    // Two currencies: the direction is not taken from one balance (DSH-001), so no words.
    expect(friendRow('Mia').textContent).toMatch(/N\/A$/);
    // A single-currency friend in the default currency needs no rate.
    expect(friendRow('Jo').textContent).toMatch(/4\.55K.*USD.*you owe/);

    await userEvent.click(screen.getByRole('button', { name: 'Mia: 2 currencies' }));
    const statement = screen.getByRole('list', { name: 'Balances with Mia by currency' });

    // The EUR line has no rate: `N/A` where its converted amount goes; USD needs none.
    expect(within(statement).getAllByRole('listitem')[0]?.textContent).toMatch(
        /^EUR25(\.00)? EUR owes youN\/A$/,
    );
    expect(within(statement).getAllByRole('listitem')[1]?.textContent).not.toContain('N/A');

    const totals = within(pane()).getByRole('region', { name: 'Totals' });

    expect(within(totals).getByText('N/A')).toBeTruthy();
    expect(within(totals).queryByRole('button', { name: 'By currency' })).toBeNull();
    expect(within(totals).getAllByRole('listitem')).toHaveLength(2);
    expect(totals.textContent).not.toContain('in total');
});

test('USR-014 the search still finds settled friends', async () => {
    renderPage();

    await userEvent.type(screen.getByRole('textbox', { name: 'Search friends' }), 'Lee');

    expect(screen.getByText('Lee')).toBeTruthy();
    expect(screen.queryByText('Kai')).toBeNull();
    expect(screen.queryByText('Jo')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Settled up/ })).toBeNull();
});

test('USR-014 totals: the net and the split converted into the default currency', () => {
    renderPage();

    const totals = within(pane()).getByRole('region', { name: 'Totals' });

    // Owed ~121 USD (EUR converted), owing 4,550 USD: net ~4.43K USD the viewer owes.
    expect(totals.textContent).toMatch(/~4\.43K.*USD.*you owe in total/);
    expect(totals.textContent).toMatch(/4\.55K.*USD you owe.*~121.*USD owed to you/);
    // The owing sum is all USD: no `~` before it.
    expect(totals.textContent).not.toMatch(/~4\.55K/);
    // No currency filter on the desktop page.
    expect(within(totals).queryByRole('button', { name: 'EUR' })).toBeNull();
    expect(within(totals).queryByRole('button', { name: 'All' })).toBeNull();
});

test('USR-014 By currency opens the exact sums per currency, never converted', async () => {
    renderPage();

    const totals = within(pane()).getByRole('region', { name: 'Totals' });
    const toggle = within(totals).getByRole('button', { name: 'By currency' });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(totals).queryAllByRole('listitem')).toHaveLength(0);

    await userEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const list = within(totals).getByRole('list', { name: 'By currency' });

    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toContain(list);
    expect(
        within(list)
            .getAllByRole('listitem')
            .map(row => row.textContent),
    ).toEqual([
        expect.stringMatching(/^USD4,550(\.00)? USD you owe71(\.00)? USD owed to you$/),
        expect.stringMatching(/^EURnothing you owe25(\.00)? EUR owed to you$/),
    ]);
});

test('USR-014 the totals and the rows follow the search', async () => {
    renderPage();

    await userEvent.type(screen.getByRole('textbox', { name: 'Search friends' }), 'Mia');

    expect(screen.queryByText('Jo')).toBeNull();
    expect(friendRow('Mia')).toBeTruthy();

    const totals = within(pane()).getByRole('region', { name: 'Totals' });

    expect(totals.textContent).toMatch(/~121.*USD.*owed to you in total/);
    expect(totals.textContent).toContain('nothing you owe');
});

test('USR-014 at a phone width one row per friend, no pane and no currency filter', async () => {
    layout.isDesktop = false;
    renderPage();

    expect(screen.queryByRole('complementary', { name: 'Invite and totals' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'With balances' })).toBeTruthy();
    // Mia has EUR and USD balances: one row with the net in the default currency, not one per currency.
    expect(screen.getAllByText('Mia')).toHaveLength(1);
    expect(friendRow('Mia').textContent).toMatch(/~121.*USD.*owes you/);
    expect(friendRow('Jo').textContent).toMatch(/4\.55K.*USD.*you owe/);
    // No currency filter chips, no per-currency sections.
    expect(screen.queryByRole('group', { name: 'Filter by currency' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'EUR' })).toBeNull();
    // The search at rest, then "Settled up" folded into one row.
    const search = screen.getByRole('textbox', { name: 'Search friends' });

    expect(document.activeElement).not.toBe(search);
    expect(screen.queryByText('Lee')).toBeNull();
    expect(settledToggle().getAttribute('aria-expanded')).toBe('false');

    await userEvent.click(settledToggle());

    expect(screen.getByText('Lee')).toBeTruthy();
});

test('USR-014 at a phone width the "2 currencies" toggle opens the statement in place', async () => {
    layout.isDesktop = false;
    renderPage();

    const toggle = screen.getByRole('button', { name: 'Mia: 2 currencies' });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    await userEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const statement = screen.getByRole('list', { name: 'Balances with Mia by currency' });

    expect(within(statement).getAllByRole('listitem')).toHaveLength(2);
});

test('USR-014 at a phone width the search filters the rows and finds settled friends', async () => {
    layout.isDesktop = false;
    renderPage();

    await userEvent.type(screen.getByRole('textbox', { name: 'Search friends' }), 'Lee');

    expect(screen.getByText('Lee')).toBeTruthy();
    expect(screen.queryByText('Mia')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Settled up/ })).toBeNull();
});

test('USR-014 an empty list: the invite onboarding alone, no pane and no Add friend', () => {
    seedKnownUsers([]);
    renderPage();

    expect(screen.getByTestId('invite-onboarding-scene')).toBeTruthy();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Search friends' })).toBeNull();
});

test('USR-014 a failed first load: the load error, no search over no list', async () => {
    server.use(http.get('*/users/known-users', () => HttpResponse.json({}, { status: 500 })));
    const client = createTestQueryClient();

    // Not seeded: the friends come only from the failing request.
    client.removeQueries();
    mountAsUserClient('user-error', client);
    renderPage(client);

    expect(await screen.findByText("Couldn't load your friends")).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Search friends' })).toBeNull();
});

test('USR-014 the pane invite: Share only with the system share sheet', () => {
    const { unmount } = renderPage();

    expect(within(pane()).getByRole('button', { name: 'Copy link' })).toBeTruthy();
    expect(within(pane()).queryByRole('button', { name: 'Share' })).toBeNull();
    unmount();

    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn() });
    layout.isCoarse = true;
    renderPage();

    expect(within(pane()).getByRole('button', { name: 'Share' })).toBeTruthy();
});

test('USR-014 the pane invite: no Share with `navigator.share` but a fine pointer', () => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn() });
    layout.isCoarse = false;
    renderPage();

    expect(within(pane()).queryByRole('button', { name: 'Share' })).toBeNull();
});

test('USR-014 the pane invite: Show QR code shows the code in place and says it is expanded', async () => {
    renderPage();

    const toggle = within(pane()).getByRole('button', { name: 'Show QR code' });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(pane()).queryByRole('img', { name: 'QR code for the invite link' })).toBeNull();

    await userEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Hide QR code');
    const qr = within(pane()).getByRole('img', { name: 'QR code for the invite link' });

    // The canvas scales down to the card (max-width 100%, up to 200 px), so it is not clipped.
    expect(qr.className).toMatch(/qrCode/);
    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')?.contains(qr)).toBe(
        true,
    );

    await userEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(pane()).queryByRole('img', { name: 'QR code for the invite link' })).toBeNull();
});

test('USR-014 totals stay while a search finds only settled friends', async () => {
    renderPage();

    await userEvent.type(screen.getByRole('textbox', { name: 'Search friends' }), 'Lee');

    const totals = within(pane()).getByRole('region', { name: 'Totals' });

    expect(within(totals).queryAllByRole('listitem')).toHaveLength(0);
    expect(within(totals).getByText('No balances among the friends found')).toBeTruthy();
});

test('USR-014 an open "Settled up" stays open after a search is typed and cleared', async () => {
    renderPage();

    await userEvent.click(settledToggle());
    const search = screen.getByRole('textbox', { name: 'Search friends' });

    await userEvent.type(search, 'Lee');
    await userEvent.clear(search);

    expect(settledToggle().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Kai')).toBeTruthy();
});

test('USR-014 a friend whose balances net to zero is under Settled up, not a "0" row', async () => {
    seedKnownUsers([
        named('friend-1', 'Jo', [['USD', -45_500_000n]]),
        named('friend-5', 'Zed', [
            ['USD', 0n],
            ['EUR', 0n],
        ]),
    ]);
    renderPage();

    expect(screen.queryByText('Zed')).toBeNull();
    expect(within(settledToggle()).getByText('1 friend · nothing owed')).toBeTruthy();

    await userEvent.click(settledToggle());

    expect(screen.getByText('Zed')).toBeTruthy();
});

test('USR-014 one balance in another currency: its exact amount under the name, no toggle', () => {
    seedKnownUsers([named('friend-5', 'Eve', [['EUR', 250_000n]])]);
    renderPage();

    expect(friendRow('Eve').textContent).toMatch(/Eve25(\.00)? EUR~50.*USD.*owes you$/);
    expect(screen.queryByRole('button', { name: /\d currenc/ })).toBeNull();
});

test('USR-014 DSH-001 a single-currency N/A row keeps its direction words and its exact amount', () => {
    rates = {};
    seedKnownUsers([named('friend-5', 'Gus', [['GBP', -250_000n]])]);
    renderPage();

    expect(friendRow('Gus').textContent).toMatch(/Gus25(\.00)? GBPN\/Ayou owe$/);
    expect(screen.queryByRole('button', { name: /\d currenc/ })).toBeNull();
});

test('USR-014 debts that cancel out: a neutral zero row and the Totals "debts cancel out"', () => {
    // 25 EUR owed to the viewer (~50 USD) against 50 USD the viewer owes.
    seedKnownUsers([
        named('friend-5', 'Ada', [
            ['EUR', 250_000n],
            ['USD', -500_000n],
        ]),
    ]);
    renderPage();

    expect(friendRow('Ada').textContent).toMatch(/~0.*USD$/);
    expect(friendRow('Ada').textContent).not.toMatch(/owes you|you owe/);

    const totals = within(pane()).getByRole('region', { name: 'Totals' });

    expect(totals.textContent).toContain('debts cancel out');
    expect(totals.textContent).not.toContain('in total');
});

test('USR-014 DSH-001 a friend with 25 EUR and an unreadable balance shows N/A, not the 25 EUR', () => {
    seedKnownUsers([named('friend-5', 'Uma', [['EUR', 250_000n]], { hasUnreadableBalance: true })]);
    renderPage();

    expect(friendRow('Uma').textContent).not.toMatch(/25(\.00)? EUR/);
    expect(friendRow('Uma').textContent).toContain('N/A');
});

test('USR-014 DSH-001 an unreadable balance: the row and the Totals net are N/A, By currency open', () => {
    seedKnownUsers([
        named('friend-1', 'Jo', [['USD', -45_500_000n]]),
        named('friend-5', 'Uma', [['USD', -100_000n]], { hasUnreadableBalance: true }),
    ]);
    renderPage();

    // No partial total and no direction words beside it.
    expect(friendRow('Uma').textContent).toMatch(/UmaN\/A$/);
    expect(friendRow('Jo').textContent).toMatch(/4\.55K.*USD.*you owe/);

    const totals = within(pane()).getByRole('region', { name: 'Totals' });

    expect(within(totals).getByText('N/A')).toBeTruthy();
    expect(totals.textContent).not.toContain('in total');
    expect(within(totals).queryByRole('button', { name: 'By currency' })).toBeNull();
    expect(within(totals).getByRole('list', { name: 'By currency' })).toBeTruthy();
});

test('USR-014 the list shows its skeleton while the rates first load', () => {
    server.use(
        http.get('*/currency-rates', async () => {
            await delay('infinite');
            return HttpResponse.json({});
        }),
    );
    renderPage(createTestQueryClient(), { areRatesLoaded: false });

    expect(screen.getByRole('status', { name: 'Loading friends' })).toBeTruthy();
    expect(screen.queryByText('Mia')).toBeNull();
    expect(within(pane()).queryByRole('region', { name: 'Totals' })).toBeNull();
});

test('USR-014 a friend with only unreadable balances is listed with N/A and shows Totals', () => {
    seedKnownUsers([
        named('friend-5', 'Uma', [], { hasUnreadableBalance: true }),
        named('friend-3', 'Lee'),
    ]);
    renderPage();

    expect(screen.getByRole('heading', { name: 'With balances' })).toBeTruthy();
    expect(friendRow('Uma').textContent).toMatch(/UmaN\/A$/);
    expect(within(settledToggle()).getByText('1 friend · nothing owed')).toBeTruthy();

    const totals = within(pane()).getByRole('region', { name: 'Totals' });

    expect(within(totals).getByText('N/A')).toBeTruthy();
    expect(totals.textContent).not.toContain('No balances among the friends found');
    expect(within(totals).queryByRole('button', { name: 'By currency' })).toBeNull();
});

test('USR-014 zero balances plus an unreadable one: an N/A row, not Settled up', () => {
    seedKnownUsers([named('friend-5', 'Uma', [['USD', 0n]], { hasUnreadableBalance: true })]);
    renderPage();

    expect(friendRow('Uma').textContent).toMatch(/UmaN\/A$/);
    expect(friendRow('Uma').textContent).not.toMatch(/owes you|you owe/);
    expect(screen.queryByRole('button', { name: /^Settled up/ })).toBeNull();
    expect(
        within(within(pane()).getByRole('region', { name: 'Totals' })).getByText('N/A'),
    ).toBeTruthy();
});
