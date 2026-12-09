// USR-014 (#1235): from `lg` the Friends page is three-pane: the title row with Add friend, the
// search at rest and the list ("With balances", "Settled up" folded) in the content pane; Invite a
// friend and Totals by currency in the supporting pane.
import { Theme } from '@radix-ui/themes';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import { useAuthStore } from 'store/authStore';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { renderWithQueryClient } from 'test/renderWithQueryClient';

import { FriendsPage } from './FriendsPage';

import 'i18n/index';

// The viewport: the `lg` query (1280, MEDIA_QUERIES.fromLg) matches only while `isDesktop`.
const layout = vi.hoisted(() => {
    const state = { isDesktop: true };

    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
            matches: state.isDesktop && query === '(min-width: 1280px)',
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

    return {
        ...original,
        useSelfUser: () => ({ id: 'self', inviteToken: 'invite-token-0123456789' }),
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

beforeEach(() => {
    layout.isDesktop = true;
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

const renderPage = () =>
    renderWithQueryClient(
        <MemoryRouter>
            <Theme>
                <FriendsPage />
            </Theme>
        </MemoryRouter>,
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
