// USR-014 (#1235): from `lg` the Friends page is three-pane: the title row with Add friend, the
// search at rest and the list ("With balances", "Settled up" folded) in the content pane; Invite a
// friend and Totals by currency in the supporting pane.
import { Theme } from '@radix-ui/themes';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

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
) => {
    const friend = createKnownUser(id, balances);

    return { ...friend, user: { ...friend.user, displayName } };
};

const server = setupMswServer();

beforeEach(() => {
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

const renderPage = (client = createTestQueryClient()) =>
    renderWithQueryClient(
        <MemoryRouter>
            <Theme>
                <FriendsPage />
            </Theme>
        </MemoryRouter>,
        client,
    );

const pane = () => screen.getByRole('complementary', { name: 'Invite and totals' });

const settledToggle = () => screen.getByRole('button', { name: /^Settled up/ });

test('USR-014 DSH-029 the title row with Add friend and the search at rest; the title takes the focus', () => {
    renderPage();

    const title = screen.getByRole('heading', { level: 1, name: 'Friends' });
    const search = screen.getByRole('textbox', { name: 'Search friends' });

    expect(document.activeElement).toBe(title);
    expect(document.activeElement).not.toBe(search);
    expect(screen.getByRole('button', { name: 'Add friend' })).toBeTruthy();
    expect(within(pane()).getByRole('heading', { name: 'Invite a friend' })).toBeTruthy();
    expect(within(pane()).getByRole('heading', { name: 'Totals by currency' })).toBeTruthy();
});

test('USR-014 Add friend opens the invite sheet', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Add friend' }));

    expect(screen.getByRole('dialog', { name: 'Invite a friend' })).toBeTruthy();
});

test('USR-014 "With balances" lists one row per friend and currency; "Settled up" is folded', async () => {
    renderPage();

    const balances = screen.getByRole('heading', { name: 'With balances' });

    expect(balances).toBeTruthy();
    expect(screen.getByText('Jo')).toBeTruthy();
    expect(screen.getAllByText('Mia')).toHaveLength(2);
    expect(screen.getAllByText('2 currencies')).toHaveLength(2);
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

test('USR-014 the search still finds settled friends', async () => {
    renderPage();

    await userEvent.type(screen.getByRole('textbox', { name: 'Search friends' }), 'Lee');

    expect(screen.getByText('Lee')).toBeTruthy();
    expect(screen.queryByText('Kai')).toBeNull();
    expect(screen.queryByText('Jo')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Settled up/ })).toBeNull();
});

test('USR-014 totals by currency: owed and owing per currency, never converted; chips filter the list', async () => {
    renderPage();

    const totals = within(pane()).getByRole('region', { name: 'Totals by currency' });
    const rows = within(totals).getAllByRole('listitem');

    expect(rows.map(row => row.textContent)).toEqual([
        expect.stringMatching(/^USD.*4,550.*you owe.*71.*owed to you$/),
        expect.stringMatching(/^EUR.*nothing you owe.*25.*owed to you$/),
    ]);

    await userEvent.click(within(totals).getByRole('button', { name: 'EUR' }));

    expect(screen.queryByText('Jo')).toBeNull();
    expect(screen.getAllByText('Mia')).toHaveLength(1);
    expect(within(totals).getAllByRole('listitem')).toHaveLength(1);
});

test('USR-014 below `lg` the layout is unchanged: no pane, no folded "Settled up"', () => {
    layout.isDesktop = false;
    renderPage();

    expect(screen.queryByRole('complementary', { name: 'Invite and totals' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'With balances' })).toBeNull();
    expect(screen.getByText('Lee')).toBeTruthy();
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

    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')?.contains(qr)).toBe(
        true,
    );

    await userEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(within(pane()).queryByRole('img', { name: 'QR code for the invite link' })).toBeNull();
});

test('USR-014 totals by currency stay while a search finds only settled friends', async () => {
    renderPage();

    await userEvent.type(screen.getByRole('textbox', { name: 'Search friends' }), 'Lee');

    const totals = within(pane()).getByRole('region', { name: 'Totals by currency' });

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
