import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { ROUTES } from 'constants/routes';
import { clearLocalUserIdentity } from 'helpers/localStorage';
import { useAuthStore } from 'store/authStore';
import {
    getSessionSelfLoad,
    loadSelfUserForSession,
    resetSessionSelfLoad,
} from 'store/sessionUser';
import { TEST_INVITE_TOKEN } from 'test/fixtures/inviteToken';
import { wireGroup } from 'test/groupFixtures';
import { setupMswServer } from 'test/mswServer';
import { createTestQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { useJoinInviteLink } from './useJoinInviteLink';

const mocks = vi.hoisted(() => ({
    inviteToken: 'AbCdEfGhIjKlMnOpQrStUvWxYz012345',
    joinGroup: vi.fn<(params: { inviteToken: string }) => Promise<{ id: string }>>(),
    navigate: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
    useNavigate: () => mocks.navigate,
    useParams: () => ({ inviteToken: mocks.inviteToken }),
}));

vi.mock('helpers/errors', async importOriginal => ({
    ...(await importOriginal<typeof import('helpers/errors')>()),
    resolveApiErrorMessageFromError: (_error: unknown, fallbackMessage: string) => fallbackMessage,
}));

vi.mock('i18next', () => ({
    default: { t: (key: string) => key },
}));

const server = setupMswServer();

const statusOf = (error: unknown): number | undefined =>
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof error.response === 'object' &&
    error.response !== null &&
    'status' in error.response &&
    typeof error.response.status === 'number'
        ? error.response.status
        : undefined;

// `POST /groups/invite/{inviteToken}` answered by `mocks.joinGroup`: its `{ id }` becomes that
// group, its rejection with a `response.status` that status, any other rejection no response at
// all (a network failure).
const serveJoin = (): void => {
    server.use(
        http.post('*/groups/invite/:inviteToken', ({ params }) =>
            Promise.resolve()
                .then(() => mocks.joinGroup({ inviteToken: String(params.inviteToken) }))
                .then(
                    ({ id }) => HttpResponse.json(wireGroup(id)),
                    (error: unknown) => {
                        const status = statusOf(error);

                        return status === undefined
                            ? HttpResponse.error()
                            : HttpResponse.json({}, { status });
                    },
                ),
        ),
        http.get('*/groups', () => HttpResponse.json({ items: [], nextCursor: null })),
        http.get('*/groups/invite/:inviteToken', () => {
            previews.count += 1;
            return previews.respond();
        }),
    );
};

// #1289: `GET /groups/invite/{inviteToken}`, the signed-in preview of the JoinScreen.
const PREVIEW = {
    groupId: 'group-1',
    name: 'Lisbon trip',
    coverUrl: null,
    memberCount: 4,
    isAlreadyMember: false,
    inviter: null,
};
const previews: { count: number; respond: () => Response | Promise<Response> } = {
    count: 0,
    respond: () => HttpResponse.json(PREVIEW),
};

beforeEach(() => {
    vi.clearAllMocks();
    previews.count = 0;
    previews.respond = () => HttpResponse.json(PREVIEW);
    mocks.inviteToken = TEST_INVITE_TOKEN;
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    mountAsUserClient();
    serveJoin();
});

afterEach(() => {
    useAuthStore.setState({ status: 'unknown' });
});

test('does not join on mount; confirm joins once and opens the group', async () => {
    mocks.joinGroup.mockResolvedValue({ id: 'group-1' });

    const { result } = renderHook(() => useJoinInviteLink());

    // #1289: Join waits for the preview, which names the group.
    expect(result.current.status).toBe('waiting');
    expect(result.current.isPreviewLoading).toBe(true);
    await waitFor(() => {
        expect(result.current.status).toBe('ready');
    });
    expect(result.current.isPreviewLoading).toBe(false);
    expect(result.current.preview).toEqual({
        groupId: 'group-1',
        name: 'Lisbon trip',
        coverUrl: null,
        memberCount: 4,
        isAlreadyMember: false,
        type: null,
    });
    expect(mocks.joinGroup).not.toHaveBeenCalled();

    act(() => {
        result.current.confirm();
        result.current.confirm();
    });

    return waitFor(() => {
        expect(mocks.joinGroup).toHaveBeenCalledTimes(1);
        expect(mocks.joinGroup).toHaveBeenCalledWith({ inviteToken: TEST_INVITE_TOKEN });
        expect(mocks.navigate).toHaveBeenCalledWith(`${ROUTES.GROUP}/group-1`, { replace: true });
    });
});

test.each(['short', '..%2Fx', '../g/members/u/kick', 'a'.repeat(65)])(
    'reports malformed invite token %s as invalid without calling the API',
    inviteToken => {
        mocks.inviteToken = inviteToken;

        const { result } = renderHook(() => useJoinInviteLink());

        act(() => {
            result.current.confirm();
        });

        expect(result.current.status).toBe('invalid');
        expect(mocks.joinGroup).not.toHaveBeenCalled();
        expect(previews.count).toBe(0);
    },
);

test('a join that gets no response shows the error and a retry joins', async () => {
    mocks.joinGroup
        .mockRejectedValueOnce(new Error('no response'))
        .mockResolvedValueOnce({ id: 'group-1' });
    const { result } = renderHook(() => useJoinInviteLink());
    await waitFor(() => {
        expect(result.current.status).toBe('ready');
    });

    act(() => {
        result.current.confirm();
    });
    await waitFor(() => {
        expect(result.current.status).toBe('error');
    });
    expect(result.current.errorMessage).toBe('toasts:group.inviteJoinError');
    expect(mocks.navigate).not.toHaveBeenCalled();

    act(() => {
        result.current.confirm();
    });
    await waitFor(() => {
        expect(mocks.navigate).toHaveBeenCalledWith(`${ROUTES.GROUP}/group-1`, { replace: true });
    });
    expect(mocks.joinGroup).toHaveBeenCalledTimes(2);
});

test('GRP-030 waits on the anonymous client: confirm sends nothing until the session is restored', async () => {
    const anonymousClient = createTestQueryClient();
    const { result } = renderHook(() => useJoinInviteLink(), {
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
    expect(mocks.joinGroup).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
    // #1289: the preview needs the signed-in client too.
    expect(previews.count).toBe(0);
});

const renderOnAnonymousClient = () => {
    const anonymousClient = createTestQueryClient();

    return renderHook(() => useJoinInviteLink(), {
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

test('GRP-030 keeps waiting while the first-sign-in account load is pending', async () => {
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

test('GRP-030 a failed first-sign-in account load is an error whose Retry loads it again', async () => {
    clearLocalUserIdentity();
    const requests = serveSelf(500);
    const { result } = renderOnAnonymousClient();

    await act(() => loadSelfUserForSession());

    expect(result.current.status).toBe('error');
    expect(result.current.errorMessage).toBe('group:join.sessionLoadError');

    act(() => {
        result.current.confirm();
    });
    await waitFor(() => {
        expect(requests.count).toBe(2);
    });
    await waitFor(() => {
        expect(result.current.status).toBe('error');
    });
    expect(mocks.joinGroup).not.toHaveBeenCalled();
});

test('GRP-030 on the user client a failed account load does not block the invite', async () => {
    // The page runs on the user's client (`mountAsUserClient`): a failed session load does not
    // turn the confirmation into an error there.
    serveSelf(500);
    await loadSelfUserForSession();
    expect(getSessionSelfLoad().status).toBe('failed');

    const { result } = renderHook(() => useJoinInviteLink());

    await waitFor(() => {
        expect(result.current.status).toBe('ready');
    });
});

test('#1289 a person already in the group is taken to it without a join', async () => {
    previews.respond = () => HttpResponse.json({ ...PREVIEW, isAlreadyMember: true });

    const { result } = renderHook(() => useJoinInviteLink());

    await waitFor(() => {
        expect(mocks.navigate).toHaveBeenCalledWith(`${ROUTES.GROUP}/group-1`, { replace: true });
    });
    // Join stays busy while the group opens.
    expect(result.current.status).toBe('waiting');
    act(() => {
        result.current.confirm();
    });
    await act(() => new Promise(resolve => setTimeout(resolve, 20)));
    expect(mocks.joinGroup).not.toHaveBeenCalled();
});

test('#1289 confirm sends nothing while the preview loads', async () => {
    let answer: (() => void) | undefined;
    // Held until the test lets it answer.
    previews.respond = () =>
        new Promise<Response>(resolve => {
            answer = () => resolve(HttpResponse.json(PREVIEW));
        });

    const { result } = renderHook(() => useJoinInviteLink());

    await waitFor(() => {
        expect(answer).toBeDefined();
    });
    expect(result.current.status).toBe('waiting');
    act(() => {
        result.current.confirm();
    });
    await act(() => new Promise(resolve => setTimeout(resolve, 20)));
    expect(mocks.joinGroup).not.toHaveBeenCalled();

    act(() => {
        answer?.();
    });
    await waitFor(() => {
        expect(result.current.status).toBe('ready');
    });
});

test.each([400, 404])('#1289 a %s preview is the invalid link screen', async status => {
    previews.respond = () => HttpResponse.json({}, { status });

    const { result } = renderHook(() => useJoinInviteLink());

    await waitFor(() => {
        expect(result.current.status).toBe('invalid');
    });
    expect(result.current.preview).toBeUndefined();
    expect(mocks.joinGroup).not.toHaveBeenCalled();
});

test('#1289 a failed preview is an inline error whose Retry reads it again', async () => {
    previews.respond = () => HttpResponse.json({}, { status: 429 });

    const { result } = renderHook(() => useJoinInviteLink());

    await waitFor(() => {
        expect(result.current.status).toBe('error');
    });
    expect(result.current.errorMessage).toBe('group:join.previewError');
    expect(previews.count).toBe(1);

    previews.respond = () => HttpResponse.json(PREVIEW);
    act(() => {
        result.current.confirm();
    });

    await waitFor(() => {
        expect(result.current.status).toBe('ready');
    });
    expect(previews.count).toBe(2);
    expect(result.current.preview?.name).toBe('Lisbon trip');
    expect(mocks.joinGroup).not.toHaveBeenCalled();
});
