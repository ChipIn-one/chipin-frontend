import { onlineManager } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { type KnownUser, usersKeys } from 'entities/users';
import { useAuthStore } from 'store/authStore';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { setupMswServer } from 'test/mswServer';
import { getDefaultTestQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { FriendsPage } from './FriendsPage';

const RETRY_LABEL = 'retry';

// The list as its props: the page's job is the view and the loading / empty state.
vi.mock('./components', () => ({
    FriendsTopBar: () => null,
    FriendsList: (props: {
        balanceFriends: readonly KnownUser[];
        isEmpty: boolean;
        isError: boolean;
        isLoading: boolean;
        isOffline: boolean;
        onRetry: () => void;
        settledFriends: readonly KnownUser[];
    }) => (
        <>
            <output>
                {props.isLoading
                    ? 'loading'
                    : props.isOffline
                      ? 'offline'
                      : props.isError
                        ? 'error'
                        : props.isEmpty
                          ? 'empty'
                          : [
                                ...props.balanceFriends.map(
                                    friend =>
                                        `${friend.user.id}:${friend.balances
                                            .map(
                                                ({ net }) =>
                                                    `${net.currency}${net.minor.toString()}`,
                                            )
                                            .join(',')}`,
                                ),
                                ...props.settledFriends.map(friend => `settled:${friend.user.id}`),
                            ].join(' ')}
            </output>
            <button type="button" onClick={props.onRetry}>
                {RETRY_LABEL}
            </button>
        </>
    ),
}));

const server = setupMswServer();

beforeEach(() => {
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
});

afterEach(() => {
    onlineManager.setOnline(true);
});

test('USR-014 passes each friend with a balance once, whatever the currencies, and the settled ones', () => {
    seedKnownUsers([
        createKnownUser('friend-1', [
            ['USD', 8_999_999_999_999_997n],
            ['EUR', -3n],
        ]),
        createKnownUser('friend-2', [['USD', 3n]]),
        createKnownUser('friend-3'),
    ]);

    render(<FriendsPage />);

    expect(screen.getByRole('status').textContent).toBe(
        'friend-1:USD8999999999999997,EUR-3 friend-2:USD3 settled:friend-3',
    );
});

test('USR-013 shows the skeleton before the first load and the invite state for no friends', () => {
    server.use(http.get('*/users/known-users', () => new Promise<never>(() => undefined)));
    mountAsUserClient();
    const { unmount } = render(<FriendsPage />);

    expect(screen.getByRole('status').textContent).toBe('loading');
    unmount();

    seedKnownUsers([]);
    render(<FriendsPage />);

    expect(screen.getByRole('status').textContent).toBe('empty');
});

test('signed in on the anonymous client (before the remount) shows the skeleton', () => {
    // No user client registered: the query is disabled and its data is never read.
    render(<FriendsPage />);

    expect(screen.getByRole('status').textContent).toBe('loading');
});

test('USR-013 a failed first load shows the load error, and Retry refetches the friends', async () => {
    const user = userEvent.setup();
    const requests = { count: 0 };

    server.use(
        http.get('*/users/known-users', () => {
            requests.count += 1;
            return HttpResponse.json({}, { status: 500 });
        }),
    );
    mountAsUserClient();

    render(<FriendsPage />);

    await waitFor(() => {
        expect(screen.getByRole('status').textContent).toBe('error');
    });
    const before = requests.count;

    await user.click(screen.getByRole('button', { name: 'retry' }));

    await waitFor(() => {
        expect(requests.count).toBeGreaterThan(before);
    });
});

test('USR-013 a first load waiting for the network shows the offline state', async () => {
    server.use(http.get('*/users/known-users', () => HttpResponse.json({ friends: [] })));
    mountAsUserClient();
    onlineManager.setOnline(false);

    render(<FriendsPage />);

    await waitFor(() => {
        expect(screen.getByRole('status').textContent).toBe('offline');
    });
});

test('USR-013 cached friends with a failed refetch keep the list', async () => {
    const user = userEvent.setup();
    const requests = { count: 0 };

    seedKnownUsers([createKnownUser('friend-1', [['USD', 5n]])]);
    server.use(
        http.get('*/users/known-users', () => {
            requests.count += 1;
            return HttpResponse.json({}, { status: 500 });
        }),
    );

    render(<FriendsPage />);
    await user.click(screen.getByRole('button', { name: 'retry' }));

    await waitFor(() => {
        expect(getDefaultTestQueryClient().getQueryState(usersKeys.known())).toMatchObject({
            status: 'error',
            fetchStatus: 'idle',
        });
    });
    expect(requests.count).toBeGreaterThan(0);
    expect(screen.getByRole('status').textContent).toBe('friend-1:USD5');
    // #1015: the failed refresh is visible: a Retry line above the kept list.
    expect(screen.getByRole('alert')).toBeTruthy();
    const count = requests.count;

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
        expect(requests.count).toBeGreaterThan(count);
    });
});

test('#1015 pull to refresh at the top refetches the friends from the server', async () => {
    const requests = { count: 0 };

    seedKnownUsers([createKnownUser('friend-1', [['USD', 5n]])]);
    server.use(
        http.get('*/users/known-users', () => {
            requests.count += 1;
            return HttpResponse.json({ friends: [] });
        }),
    );

    render(<FriendsPage />);
    const list = screen.getByRole('status');

    fireEvent.touchStart(list, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(list, { touches: [{ clientY: 300 }] });
    fireEvent.touchEnd(list, { touches: [] });

    await waitFor(() => {
        expect(requests.count).toBe(1);
    });
    // The server's answer replaces the shown list; nothing is patched locally.
    await waitFor(() => {
        expect(screen.getByRole('status').textContent).toBe('empty');
    });
});
