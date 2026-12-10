import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, test } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import type { KnownUser } from 'entities/users';
import { useAuthStore } from 'store/authStore';
import { groupUser, testGroup } from 'test/groupFixtures';
import { seedGroupsList } from 'test/groupsList';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { setupMswServer } from 'test/mswServer';
import { seedSelfUser } from 'test/selfUserSeed';

import { FriendPicker } from './FriendPicker';

import 'i18n/index';

const selfUser = {
    id: 'self',
    email: 'self@example.com',
    displayName: 'Me',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token-self',
    createdAt: 1,
    updatedAt: 1,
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
} satisfies SelfUser;

const JOIN_HINT = 'They join right away.';

const server = setupMswServer();

/** `count` friends "Friend f01" … in alphabetical order of their names. */
const friendsOf = (count: number): KnownUser[] =>
    Array.from({ length: count }, (_, index) =>
        createKnownUser(`f${String(index + 1).padStart(2, '0')}`),
    );

interface HarnessProps {
    initial?: string[];
    excludedIds?: readonly string[];
}

const Harness = ({ initial = [], excludedIds }: HarnessProps) => {
    const [selectedIds, setSelectedIds] = useState<string[]>(initial);

    return (
        <Theme>
            <FriendPicker
                selectedIds={selectedIds}
                onSelectedIdsChange={setSelectedIds}
                excludedIds={excludedIds}
                selectionHint={JOIN_HINT}
            />
            <output data-testid="selected">{selectedIds.join(',')}</output>
        </Theme>
    );
};

const grid = () => screen.getByRole('group', { name: 'Frequent' });
const gridCells = () => within(grid()).getAllByRole('button');
const selectedOutput = () => screen.getByTestId('selected').textContent;

beforeEach(() => {
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    seedSelfUser(selfUser);
    seedGroupsList([]);
});

describe('GRP-007 FriendPicker', () => {
    test('GRP-007 with 10 friends the grid is the whole list: no search, no All friends', () => {
        seedKnownUsers(friendsOf(10));
        render(<Harness />);

        expect(gridCells()).toHaveLength(10);
        gridCells().forEach(cell => {
            expect(cell.getAttribute('type')).toBe('button');
            expect(cell.getAttribute('aria-pressed')).toBe('false');
        });
        expect(screen.queryByRole('textbox', { name: 'Search friends' })).toBeNull();
        expect(screen.queryByText('All friends')).toBeNull();
    });

    test('GRP-007 with 11 friends the grid shows 10, plus search and All friends (11)', () => {
        seedKnownUsers(friendsOf(11));
        render(<Harness />);

        expect(gridCells()).toHaveLength(10);
        expect(screen.getByRole('textbox', { name: 'Search friends' })).toBeTruthy();
        expect(screen.getByRole('button', { name: /All friends/ }).textContent).toContain('11');
    });

    test('GRP-007 nothing is focused when the picker shows, nor when All friends opens', async () => {
        const user = userEvent.setup();

        seedKnownUsers(friendsOf(12));
        render(<Harness />);

        expect(document.activeElement?.tagName).not.toBe('INPUT');
        await user.click(screen.getByRole('button', { name: /All friends/ }));

        const sheet = await screen.findByRole('dialog', { name: 'All friends' });

        expect(within(sheet).getByRole('textbox', { name: 'Search friends' })).toBeTruthy();
        expect(document.activeElement?.tagName).not.toBe('INPUT');
    });

    test('GRP-007 a tap toggles a cell (pressed, count, hint) and Clear drops the selection', async () => {
        const user = userEvent.setup();

        seedKnownUsers(friendsOf(3));
        render(<Harness />);

        const first = screen.getByRole('button', { name: 'Friend f01' });

        await user.click(first);
        expect(first.getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByText('1 selected')).toBeTruthy();
        expect(screen.getByText(JOIN_HINT)).toBeTruthy();
        expect(selectedOutput()).toBe('f01');

        await user.click(screen.getByRole('button', { name: 'Friend f03' }));
        expect(screen.getByText('2 selected')).toBeTruthy();

        await user.click(first);
        expect(first.getAttribute('aria-pressed')).toBe('false');
        expect(selectedOutput()).toBe('f03');

        await user.click(screen.getByRole('button', { name: 'Clear' }));
        expect(selectedOutput()).toBe('');
        expect(screen.queryByText(/selected/)).toBeNull();
    });

    test('GRP-007 at 50 picks the other cells and rows are disabled with the limit hint', async () => {
        const user = userEvent.setup();
        const friends = friendsOf(52);
        // Picked: f02 … f50 and f52; f01 and f51 are not.
        const picked = friends
            .map(friend => friend.user.id)
            .filter(id => id !== 'f01' && id !== 'f51');

        seedKnownUsers(friends);
        render(<Harness initial={picked} />);

        // Picked friends are never pushed out of the grid: all 10 cells are picks.
        expect(gridCells()).toHaveLength(10);
        gridCells().forEach(cell => {
            expect(cell.getAttribute('aria-pressed')).toBe('true');
        });
        expect(screen.queryByRole('button', { name: 'Friend f01' })).toBeNull();
        expect(screen.getByText('You can add up to 50 at a time')).toBeTruthy();

        // A search result past the limit is disabled and a tap picks nothing.
        await user.type(screen.getByRole('textbox', { name: 'Search friends' }), 'f01');
        const blockedResult = screen.getByRole('checkbox', { name: 'Friend f01' });

        expect(blockedResult.hasAttribute('disabled')).toBe(true);
        await user.click(blockedResult);
        expect(selectedOutput()?.split(',')).toHaveLength(50);

        await user.click(screen.getByRole('button', { name: /All friends/ }));
        const sheet = await screen.findByRole('dialog', { name: 'All friends' });
        const blockedRow = within(sheet).getByRole('checkbox', { name: 'Friend f51' });

        expect(blockedRow.hasAttribute('disabled')).toBe(true);

        // A picked one can still be dropped, which frees the rest.
        await user.click(within(sheet).getByRole('checkbox', { name: 'Friend f02' }));
        expect(blockedRow.hasAttribute('disabled')).toBe(false);
    });

    test('GRP-007 picked cells stay in the grid when a list pick joins the front', async () => {
        const user = userEvent.setup();

        seedKnownUsers(friendsOf(12));
        render(<Harness />);

        await user.click(screen.getByRole('button', { name: 'Friend f10' }));
        await user.click(screen.getByRole('button', { name: /All friends/ }));
        const sheet = await screen.findByRole('dialog', { name: 'All friends' });

        await user.click(within(sheet).getByRole('checkbox', { name: 'Friend f12' }));
        await user.click(within(sheet).getByRole('button', { name: 'Done' }));

        const labels = gridCells().map(cell => cell.getAttribute('aria-label'));

        expect(labels).toHaveLength(10);
        expect(labels[0]).toBe('Friend f12');
        // f10 was the last cell; it stays, f09 (unpicked) makes room.
        expect(labels).toContain('Friend f10');
        expect(labels).not.toContain('Friend f09');
    });

    test('GRP-007 a placed pick dropped by a tap keeps its cell, its place and the focus', async () => {
        const user = userEvent.setup();

        seedKnownUsers(friendsOf(12));
        render(<Harness />);

        await user.click(screen.getByRole('button', { name: 'Friend f09' }));
        await user.click(screen.getByRole('button', { name: 'Friend f10' }));
        await user.click(screen.getByRole('button', { name: /All friends/ }));
        const sheet = await screen.findByRole('dialog', { name: 'All friends' });

        await user.click(within(sheet).getByRole('checkbox', { name: 'Friend f12' }));
        await user.click(within(sheet).getByRole('button', { name: 'Done' }));

        const labels = () => gridCells().map(cell => cell.getAttribute('aria-label'));
        const before = labels();

        // f12 leads; f09 is the last cell; f10 is placed in the last unpicked cell before it.
        expect(before).toEqual([
            'Friend f12',
            'Friend f01',
            'Friend f02',
            'Friend f03',
            'Friend f04',
            'Friend f05',
            'Friend f06',
            'Friend f07',
            'Friend f10',
            'Friend f09',
        ]);

        // Drop the placed f10, then f09 whose cell would otherwise free a place for f10.
        for (const name of ['Friend f10', 'Friend f09']) {
            const cell = screen.getByRole('button', { name });

            await user.click(cell);
            expect(cell.isConnected).toBe(true);
            expect(cell.getAttribute('aria-pressed')).toBe('false');
            expect(document.activeElement).toBe(cell);
            expect(labels()).toEqual(before);
        }
        expect(selectedOutput()).toBe('f12');

        // A second tap picks it again in the same cell.
        const placed = screen.getByRole('button', { name: 'Friend f10' });

        await user.click(placed);
        expect(placed.getAttribute('aria-pressed')).toBe('true');
        expect(labels()).toEqual(before);

        // Clear keeps every cell in place too.
        await user.click(screen.getByRole('button', { name: 'Clear' }));
        expect(selectedOutput()).toBe('');
        expect(labels()).toEqual(before);
    });

    test('GRP-007 a reload that reorders the friends drops the kept cells: every pick stays in the grid', async () => {
        const user = userEvent.setup();

        seedKnownUsers(friendsOf(15));
        render(<Harness />);

        for (let index = 1; index <= 9; index += 1) {
            await user.click(screen.getByRole('button', { name: `Friend f0${String(index)}` }));
        }
        for (const name of ['Friend f11', 'Friend f12']) {
            await user.click(screen.getByRole('button', { name: /All friends/ }));
            const sheet = await screen.findByRole('dialog', { name: 'All friends' });

            await user.click(within(sheet).getByRole('checkbox', { name }));
            await user.click(within(sheet).getByRole('button', { name: 'Done' }));
        }
        // 11 picks, f09 out of the full grid; f01 and f02 are then dropped and kept in place.
        await user.click(screen.getByRole('button', { name: 'Friend f01' }));
        await user.click(screen.getByRole('button', { name: 'Friend f02' }));
        expect(gridCells().map(cell => cell.getAttribute('aria-label'))).toContain('Friend f01');

        // A reload: f13 and f14 now share a group with the user and lead the frequent order.
        act(() => {
            seedGroupsList([
                testGroup('g1', {
                    members: ['f13', 'f14'].map(id => ({
                        user: groupUser(id),
                        balancesByCurrency: {},
                    })),
                }),
            ]);
        });

        await screen.findByRole('button', { name: 'Friend f13' });
        const labels = gridCells().map(cell => cell.getAttribute('aria-label'));
        const picks = selectedOutput()?.split(',') ?? [];

        expect(picks).toHaveLength(9);
        expect(labels).toHaveLength(10);
        expect(labels).toEqual(expect.arrayContaining(picks.map(id => `Friend ${id}`)));
    });

    test('GRP-007 a friend picked in All friends joins the grid at the front, selected', async () => {
        const user = userEvent.setup();

        seedKnownUsers(friendsOf(12));
        render(<Harness />);

        // The grid shows f01 … f10 (no shared groups, no balances: by name).
        expect(screen.queryByRole('button', { name: 'Friend f12' })).toBeNull();
        await user.click(screen.getByRole('button', { name: /All friends/ }));
        const sheet = await screen.findByRole('dialog', { name: 'All friends' });
        const row = within(sheet).getByRole('checkbox', { name: 'Friend f12' });

        expect(row).toHaveProperty('checked', false);
        await user.click(row);
        expect(row).toHaveProperty('checked', true);
        await user.click(within(sheet).getByRole('button', { name: 'Done' }));

        const cells = gridCells();

        expect(cells).toHaveLength(10);
        expect(cells[0]?.getAttribute('aria-label')).toBe('Friend f12');
        expect(cells[0]?.getAttribute('aria-pressed')).toBe('true');
        expect(selectedOutput()).toBe('f12');
    });

    test('GRP-007 search filters by name and keeps the selection', async () => {
        const user = userEvent.setup();

        seedKnownUsers(friendsOf(12));
        render(<Harness initial={['f01']} />);

        await user.type(screen.getByRole('textbox', { name: 'Search friends' }), 'f11');
        const result = screen.getByRole('checkbox', { name: 'Friend f11' });

        expect(screen.queryByRole('checkbox', { name: 'Friend f02' })).toBeNull();
        await user.click(result);
        expect(selectedOutput()).toBe('f01,f11');
        expect(screen.getByText('2 selected')).toBeTruthy();
    });

    test('GRP-007 never offers the signed-in user or an excluded id', () => {
        seedKnownUsers([createKnownUser('self'), ...friendsOf(3)]);
        render(<Harness excludedIds={['f02']} />);

        expect(gridCells().map(cell => cell.getAttribute('aria-label'))).toEqual([
            'Friend f01',
            'Friend f03',
        ]);
    });

    test('GRP-007 one friend is one cell; no friends shows the invite prompt instead of a grid', () => {
        seedKnownUsers(friendsOf(1));
        const { unmount } = render(<Harness />);

        expect(gridCells()).toHaveLength(1);
        expect(screen.queryByRole('textbox')).toBeNull();
        unmount();

        seedKnownUsers([]);
        render(<Harness />);
        expect(screen.queryByRole('group', { name: 'Frequent' })).toBeNull();
        expect(screen.getByText('No friends on ChipIn yet')).toBeTruthy();
        expect(screen.getByText('Invite by link after creating')).toBeTruthy();
    });

    test('GRP-007 while the friends load: the header and grid as skeletons, the search shown but disabled and not focused', () => {
        server.use(http.get('*/users/known-users', () => delay('infinite')));
        render(<Harness />);

        const loading = screen.getByRole('status', { name: 'Loading friends' });

        expect(loading.getAttribute('aria-busy')).toBe('true');
        // #1101 board 2 f: the header bar and the 10 grid cells (avatar and name) as blocks.
        expect(loading.querySelectorAll('[data-skeleton-block]')).toHaveLength(21);
        const search = screen.getByRole('textbox', { name: 'Search friends' });

        expect(search).toHaveProperty('disabled', true);
        expect(document.activeElement).not.toBe(search);
        expect(screen.queryByRole('group', { name: 'Frequent' })).toBeNull();
    });

    test('GRP-007 a failed friends load shows the inline error; Retry reloads the friends', async () => {
        const user = userEvent.setup();
        let requests = 0;

        server.use(
            http.get('*/users/known-users', () => {
                requests += 1;
                return requests === 1
                    ? HttpResponse.json({ code: 'SYSTEM.INTERNAL' }, { status: 500 })
                    : HttpResponse.json({
                          friends: [
                              {
                                  user: friendsOf(1)[0]?.user,
                                  balances: [],
                                  lastUsedCurrency: null,
                                  lastSelectedCurrency: null,
                              },
                          ],
                      });
            }),
        );
        render(<Harness />);

        const banner = await screen.findByRole('alert');

        expect(banner.textContent).toContain("Couldn't load your friends.");
        expect(screen.queryByRole('group', { name: 'Frequent' })).toBeNull();
        await user.click(screen.getByRole('button', { name: 'Retry' }));

        expect(await screen.findByRole('button', { name: 'Friend f01' })).toBeTruthy();
        expect(requests).toBe(2);
    });

    test('GRP-007 the limit hint is a live region that stays in the tree, empty below 50', () => {
        seedKnownUsers(friendsOf(3));
        render(<Harness />);

        const region = document.querySelector('[aria-live="polite"]');

        expect(region).not.toBeNull();
        expect(region?.textContent).toBe('');
    });
});
