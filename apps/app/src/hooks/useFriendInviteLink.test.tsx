import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { ROUTES } from 'constants/routes';
import { clearLocalUserIdentity } from 'helpers/localStorage';
import { toast } from 'helpers/toast';
import { useAuthStore } from 'store/authStore';
import {
    getSessionSelfLoad,
    loadSelfUserForSession,
    resetSessionSelfLoad,
} from 'store/sessionUser';
import { TEST_INVITE_TOKEN } from 'test/fixtures/inviteToken';
import { setupMswServer } from 'test/mswServer';
import { createTestQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { useFriendInviteLink } from './useFriendInviteLink';

const mocks = vi.hoisted(() => ({
    acceptFriendInvite:
        vi.fn<(params: { inviteToken: unknown }) => Promise<Record<string, unknown>>>(),
    authSessionVersion: 1,
    inviteToken: 'AbCdEfGhIjKlMnOpQrStUvWxYz012345',
    navigate: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
    useNavigate: () => mocks.navigate,
    useParams: () => ({ inviteToken: mocks.inviteToken }),
}));

vi.mock('helpers/authSession', () => ({
    getAuthSessionVersion: () => mocks.authSessionVersion,
    isAuthSessionCurrent: (version: number) => version === mocks.authSessionVersion,
}));

vi.mock('helpers/errors', () => ({
    getApiErrorStatus: () => undefined,
    resolveApiErrorMessageFromError: (_error: unknown, fallbackMessage: string) => fallbackMessage,
}));

vi.mock('i18next', () => ({
    default: {
        t: (key: string, params?: { name?: string }) =>
            params?.name ? `${key}:${params.name}` : key,
    },
}));

vi.mock('helpers/toast', () => ({
    toast: {
        error: vi.fn(),
        success: vi.fn(),
    },
}));

const server = setupMswServer();

// The real accept (`POST /users/invite/{token}`) on the signed-in user's client; the handler
// answers with what `mocks.acceptFriendInvite` resolves, and a rejection is a 400.
beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    mountAsUserClient();
    server.use(
        http.post('*/users/invite/:inviteToken', ({ params }) =>
            Promise.resolve()
                .then(() => mocks.acceptFriendInvite({ inviteToken: params.inviteToken }))
                .then(
                    friend => HttpResponse.json(friend),
                    () => HttpResponse.json({ code: 'USER.INVALID_INVITE' }, { status: 400 }),
                ),
        ),
    );
    mocks.authSessionVersion = 1;
    mocks.inviteToken = TEST_INVITE_TOKEN;
});

test.each(['short', '..%2Fx', '../g/members/u/kick', 'a'.repeat(65)])(
    'reports malformed invite token %s as invalid without calling the API',
    inviteToken => {
        mocks.inviteToken = inviteToken;

        const { result } = renderHook(() => useFriendInviteLink());

        act(() => {
            result.current.confirm();
        });

        expect(result.current.status).toBe('invalid');
        expect(mocks.acceptFriendInvite).not.toHaveBeenCalled();
    },
);

test('USR-003 accepts the invite, shows the friend name and redirects to Friends', () => {
    mocks.acceptFriendInvite.mockResolvedValue({
        id: 'friend-1',
        email: 'alex@example.com',
        displayName: 'Alex',
        createdAt: 1,
        updatedAt: 1,
    });

    const { result } = renderHook(() => useFriendInviteLink());
    expect(mocks.acceptFriendInvite).not.toHaveBeenCalled();
    act(() => {
        result.current.confirm();
    });

    return waitFor(() => {
        expect(mocks.acceptFriendInvite).toHaveBeenCalledWith({
            inviteToken: TEST_INVITE_TOKEN,
        });
        expect(toast.success).toHaveBeenCalledWith('toasts:friend.inviteAcceptedWithName:Alex');
        expect(mocks.navigate).toHaveBeenCalledWith(ROUTES.FRIENDS, {
            replace: true,
        });
    });
});

test('USR-003 keeps invite failures on the join route and shows the error state', () => {
    mocks.acceptFriendInvite.mockRejectedValue(new Error('invalid invite'));

    const { result } = renderHook(() => useFriendInviteLink());
    expect(mocks.acceptFriendInvite).not.toHaveBeenCalled();
    act(() => {
        result.current.confirm();
    });

    return waitFor(() => {
        expect(result.current.status).toBe('error');
        expect(result.current.errorMessage).toBe('toasts:friend.inviteJoinError');
        expect(toast.error).not.toHaveBeenCalled();
        expect(mocks.navigate).not.toHaveBeenCalled();
    });
});

test('ignores a successful invite completion after the join route unmounts', () => {
    let resolveInvite:
        | ((friend: {
              id: string;
              email: string;
              displayName: string;
              createdAt: number;
              updatedAt: number;
          }) => void)
        | undefined;
    mocks.acceptFriendInvite.mockImplementation(
        () =>
            new Promise(resolve => {
                resolveInvite = resolve;
            }),
    );

    const { result, unmount } = renderHook(() => useFriendInviteLink());
    act(() => {
        result.current.confirm();
    });
    unmount();

    // msw 3 calls the handler a few ticks after the request; settle the accept only once it runs.
    return waitFor(() => expect(mocks.acceptFriendInvite).toHaveBeenCalled())
        .then(() =>
            act(() => {
                resolveInvite?.({
                    id: 'friend-1',
                    email: 'alex@example.com',
                    displayName: 'Alex',
                    createdAt: 1,
                    updatedAt: 1,
                });

                return Promise.resolve();
            }),
        )
        .then(() => {
            expect(toast.success).not.toHaveBeenCalled();
            expect(toast.error).not.toHaveBeenCalled();
            expect(mocks.navigate).not.toHaveBeenCalled();
        });
});

test('ignores a failed invite completion after the auth session changes', () => {
    let rejectInvite: ((error: unknown) => void) | undefined;
    mocks.acceptFriendInvite.mockImplementation(
        () =>
            new Promise((_resolve, reject) => {
                rejectInvite = reject;
            }),
    );

    const { result } = renderHook(() => useFriendInviteLink());
    expect(mocks.acceptFriendInvite).not.toHaveBeenCalled();
    act(() => {
        result.current.confirm();
    });
    mocks.authSessionVersion += 1;

    // msw 3 calls the handler a few ticks after the request; settle the accept only once it runs.
    return waitFor(() => expect(mocks.acceptFriendInvite).toHaveBeenCalled())
        .then(() =>
            act(() => {
                rejectInvite?.(new Error('stale failure'));

                return Promise.resolve();
            }),
        )
        .then(() => {
            expect(toast.error).not.toHaveBeenCalled();
            expect(mocks.navigate).not.toHaveBeenCalled();
        });
});

test('USR-003 waits on the anonymous client: confirm sends nothing until the session is restored', async () => {
    const anonymousClient = createTestQueryClient();
    const { result } = renderHook(() => useFriendInviteLink(), {
        wrapper: ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={anonymousClient}>{children}</QueryClientProvider>
        ),
    });

    expect(result.current.status).toBe('waiting');

    act(() => {
        result.current.confirm();
    });
    await act(() => new Promise(resolve => setTimeout(resolve, 20)));

    expect(result.current.status).toBe('waiting');
    expect(mocks.acceptFriendInvite).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
});

const renderOnAnonymousClient = () => {
    const anonymousClient = createTestQueryClient();

    return renderHook(() => useFriendInviteLink(), {
        wrapper: ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={anonymousClient}>{children}</QueryClientProvider>
        ),
    });
};

// Counts `GET /users/self`; each answer is `status` (a first sign-in whose load fails).
const serveSelf = (status: number): { count: number } => {
    const requests = { count: 0 };

    server.use(
        http.get('*/users/self', () => {
            requests.count += 1;
            return HttpResponse.json({}, { status });
        }),
    );
    return requests;
};

afterEach(() => {
    resetSessionSelfLoad();
    clearLocalUserIdentity();
});

test('USR-003 keeps waiting while the first-sign-in account load is pending', async () => {
    clearLocalUserIdentity();
    serveSelf(500);
    const { result } = renderOnAnonymousClient();
    let load: Promise<unknown> = Promise.resolve();

    act(() => {
        load = loadSelfUserForSession();
    });

    expect(result.current.status).toBe('waiting');
    await act(() => load);
    expect(result.current.status).toBe('error');
});

test('USR-003 a failed first-sign-in account load is an error whose Retry loads it again', async () => {
    clearLocalUserIdentity();
    const requests = serveSelf(500);
    const { result } = renderOnAnonymousClient();

    await act(() => loadSelfUserForSession());

    expect(result.current.status).toBe('error');
    expect(result.current.errorMessage).toBe('friends:join.sessionLoadError');

    act(() => {
        result.current.confirm();
    });
    await waitFor(() => {
        expect(requests.count).toBe(2);
    });
    await waitFor(() => {
        expect(result.current.status).toBe('error');
    });
    expect(mocks.acceptFriendInvite).not.toHaveBeenCalled();
});

test('USR-003 on the user client a failed account load does not block the invite', async () => {
    // The page runs on the user's client (`mountAsUserClient`): a failed session load does not
    // turn the confirmation into an error there.
    serveSelf(500);
    await loadSelfUserForSession();
    expect(getSessionSelfLoad().status).toBe('failed');

    const { result } = renderHook(() => useFriendInviteLink());

    expect(result.current.status).toBe('ready');
});
