import { StrictMode } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, expect, test, vi } from 'vitest';

import type { Group as LegacyGroup, SelfUser } from 'api/chipin.types';
import { ROUTES } from 'constants/routes';
import { type GroupActivityData, groupsKeys } from 'entities/groups';
import { forgetGroup } from 'entities/groups/api/groupCache';
import { useAuthStore } from 'store/authStore';
import { domainPreview, legacyPreview, wirePreview } from 'test/activityFixtures';
import { toTestGroup } from 'test/groupFixtures';
import { seedGroupsList } from 'test/groupsList';
import { setupMswServer } from 'test/mswServer';
import { getDefaultTestQueryClient } from 'test/renderWithQueryClient';
import { seedSelfUser } from 'test/selfUserSeed';

import { useAddExpenseAvailability } from './useAddExpenseAvailability';
import { useGroupActivity, useGroupDetail } from './useGroupDetail';
import { useInfiniteScroll } from './useInfiniteScroll';

const server = setupMswServer();

const owner = {
    id: 'user-1',
    email: 'owner@example.com',
    displayName: 'Owner',
    firstName: 'Owner',
    lastName: null,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const member = { ...owner, id: 'user-2', email: 'member@example.com', displayName: 'Member' };

const selfUser = {
    id: owner.id,
    email: owner.email,
    displayName: owner.displayName,
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token-user',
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

const group = {
    id: 'group-1',
    name: 'Trip',
    inviteToken: 'invite-token',
    description: null,
    creator: owner,
    members: [
        { user: owner, balancesByCurrency: {} },
        { user: member, balancesByCurrency: {} },
    ],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [legacyPreview('listed')], nextCursor: 3 },
} satisfies LegacyGroup;

// The same group as the queries cache it (domain).
const cachedGroup = toTestGroup(group);

const detailKey = groupsKeys.detail(group.id);
const activityKey = groupsKeys.activity(group.id);

beforeEach(() => {
    useAuthStore.setState({ status: 'authenticated' });
    seedSelfUser(selfUser);
    seedGroupsList([cachedGroup]);
});

test('a 403/404 refetch wins over the cached detail: no group, no Add Expense target', async () => {
    getDefaultTestQueryClient().setQueryData(detailKey, cachedGroup);
    server.use(
        http.get('*/groups/group-1', () =>
            HttpResponse.json({ code: 'FORBIDDEN' }, { status: 403 }),
        ),
    );
    const { result } = renderHook(() => ({
        detail: useGroupDetail(group.id),
        availability: useAddExpenseAvailability(`${ROUTES.GROUP}/${group.id}`),
    }));

    expect(result.current.detail.group).toEqual(cachedGroup);
    expect(result.current.availability.isVisible).toBe(true);

    await act(() => getDefaultTestQueryClient().refetchQueries({ queryKey: detailKey }));

    await waitFor(() => {
        expect(result.current.detail.isDenied).toBe(true);
    });
    expect(result.current.detail.group).toBeUndefined();
    expect(result.current.detail.hasDetail).toBe(false);
    expect(result.current.availability.isVisible).toBe(false);
});

test('a failed detail read without a denial keeps the listed group and its recent activity', async () => {
    server.use(http.get('*/groups/group-1', () => HttpResponse.json({}, { status: 500 })));
    const { result } = renderHook(() => {
        const detail = useGroupDetail(group.id);

        return {
            detail,
            activity: useGroupActivity(group.id, detail.hasDetail, detail.group?.recentActivities),
        };
    });

    await waitFor(() => {
        expect(result.current.detail.isLoading).toBe(false);
    });
    expect(result.current.detail.isDenied).toBe(false);
    expect(result.current.detail.hasDetail).toBe(false);
    expect(result.current.detail.group).toEqual(cachedGroup);
    expect(result.current.activity.items).toEqual([domainPreview('listed')]);
    expect(result.current.activity.hasMore).toBe(false);
});

test('retry reads a failed detail again', async () => {
    let reads = 0;
    server.use(
        http.get('*/groups/group-1', () => {
            reads += 1;
            return reads === 1 ? HttpResponse.json({}, { status: 500 }) : HttpResponse.json(group);
        }),
    );
    const { result } = renderHook(() => useGroupDetail(group.id));

    await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.isPaused).toBe(false);
    expect(result.current.hasDetail).toBe(false);

    act(() => {
        result.current.retry();
    });

    await waitFor(() => {
        expect(result.current.hasDetail).toBe(true);
    });
    expect(reads).toBe(2);
});

test('a detail read offline is paused, not loading, and not denied', async () => {
    onlineManager.setOnline(false);

    try {
        const { result } = renderHook(() => useGroupDetail(group.id));

        await waitFor(() => {
            expect(result.current.isPaused).toBe(true);
        });
        expect(result.current.isLoading).toBe(false);
        expect(result.current.isDenied).toBe(false);
    } finally {
        act(() => {
            onlineManager.setOnline(true);
        });
    }
});

test('a route without a group creates no detail query', () => {
    const { result } = renderHook(() => useGroupDetail(undefined));

    expect(result.current.group).toBeUndefined();
    expect(
        getDefaultTestQueryClient()
            .getQueryCache()
            .findAll({ queryKey: groupsKeys.all })
            .filter(query => query.queryKey[1] === 'detail'),
    ).toHaveLength(0);
});

test('a scroll trigger waits for a running refetch, then loads the next page', async () => {
    const cursors: (string | null)[] = [];
    let answerRefetch: (() => void) | undefined;
    server.use(
        http.get('*/groups/group-1/activity-previews', ({ request }) => {
            const cursor = new URL(request.url).searchParams.get('cursor');

            cursors.push(cursor);
            if (cursor === null) {
                return new Promise<Response>(resolve => {
                    answerRefetch = () => {
                        resolve(HttpResponse.json({ items: [wirePreview('p1')], nextCursor: 5 }));
                    };
                });
            }
            return HttpResponse.json({ items: [wirePreview('p2')], nextCursor: null });
        }),
    );
    getDefaultTestQueryClient().setQueryData<GroupActivityData>(activityKey, {
        pages: [{ items: [domainPreview('p1')], nextCursor: 5 }],
        pageParams: [null],
    });
    const { result } = renderHook(() => useGroupActivity(group.id, true));

    act(() => {
        void getDefaultTestQueryClient().refetchQueries({ queryKey: activityKey });
    });
    await waitFor(() => {
        expect(result.current.isFetching).toBe(true);
    });
    expect(result.current.isNextPageLoading).toBe(false);

    act(() => {
        result.current.loadMore();
    });
    expect(cursors).toEqual([null]);

    act(() => {
        answerRefetch?.();
    });
    await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
    });

    act(() => {
        result.current.loadMore();
    });
    await waitFor(() => {
        expect(result.current.items).toEqual([domainPreview('p1'), domainPreview('p2')]);
    });
    expect(cursors).toEqual([null, '5']);
});

// The detail and activity handlers of one opened group; `requests` lists what was sent.
const serveGroup = (detail: LegacyGroup, requests: string[]): void => {
    server.use(
        http.get('*/groups/group-1', () => {
            requests.push('detail');
            return HttpResponse.json(detail);
        }),
        http.get('*/groups/group-1/activity-previews', ({ request }) => {
            requests.push(`activity:${String(new URL(request.url).searchParams.get('cursor'))}`);
            return HttpResponse.json({ items: [wirePreview('d2')], nextCursor: null });
        }),
    );
};

const renderGroupActivity = (options?: { wrapper: typeof StrictMode }) =>
    renderHook(() => {
        const read = useGroupDetail(group.id);

        return useGroupActivity(group.id, read.hasDetail, read.group?.recentActivities);
    }, options);

test.each([
    ['', undefined],
    [' (StrictMode)', { wrapper: StrictMode }],
])(
    'ACT-023 opening a group seeds its activity from the detail: one request, then the cursor%s',
    async (_mode, options) => {
        const requests: string[] = [];
        serveGroup(
            { ...group, recentActivities: { items: [legacyPreview('d1')], nextCursor: 9 } },
            requests,
        );
        const { result } = renderGroupActivity(options);

        await waitFor(() => {
            expect(result.current.hasMore).toBe(true);
        });
        expect(result.current.items).toEqual([domainPreview('d1')]);
        expect(requests).toEqual(['detail']);

        act(() => {
            result.current.loadMore();
        });
        await waitFor(() => {
            expect(result.current.items).toEqual([domainPreview('d1'), domainPreview('d2')]);
        });
        expect(requests).toEqual(['detail', 'activity:9']);
    },
);

test('a seed from an old cached detail is stale: the first activity page loads again', async () => {
    const requests: string[] = [];
    const detail = { ...group, recentActivities: { items: [legacyPreview('d1')], nextCursor: 9 } };
    serveGroup(detail, requests);
    getDefaultTestQueryClient().setQueryData(detailKey, toTestGroup(detail), {
        updatedAt: Date.now() - 600_000,
    });

    const { result } = renderGroupActivity();

    await waitFor(() => {
        expect(requests).toContain('activity:null');
    });
    await waitFor(() => {
        expect(result.current.items).toEqual([domainPreview('d2')]);
    });
});

test('a denied group neither seeds its activity nor shows the cached activity', async () => {
    const requests: string[] = [];
    server.use(
        http.get('*/groups/group-1', () => {
            requests.push('detail');
            return HttpResponse.json({ code: 'FORBIDDEN' }, { status: 403 });
        }),
        http.get('*/groups/group-1/activity-previews', () => {
            requests.push('activity');
            return HttpResponse.json({ items: [], nextCursor: null });
        }),
    );
    getDefaultTestQueryClient().setQueryData(detailKey, cachedGroup, { updatedAt: 0 });
    getDefaultTestQueryClient().setQueryData<GroupActivityData>(activityKey, {
        pages: [{ items: [domainPreview('cached')], nextCursor: null }],
        pageParams: [null],
    });
    const { result } = renderHook(() => {
        const read = useGroupDetail(group.id);

        return {
            read,
            activity: useGroupActivity(group.id, read.hasDetail, read.group?.recentActivities),
        };
    });

    await waitFor(() => {
        expect(result.current.read.isDenied).toBe(true);
    });
    expect(result.current.activity.items).toEqual([]);
    expect(result.current.activity.hasMore).toBe(false);
    expect(requests).not.toContain('activity');
});

test('a group denied on its first read seeds nothing and reads no activity', async () => {
    const requests: string[] = [];
    server.use(
        http.get('*/groups/group-1', () => {
            requests.push('detail');
            return HttpResponse.json({ code: 'FORBIDDEN' }, { status: 403 });
        }),
        http.get('*/groups/group-1/activity-previews', () => {
            requests.push('activity');
            return HttpResponse.json({ items: [], nextCursor: null });
        }),
    );
    const { result } = renderHook(() => {
        const read = useGroupDetail(group.id);

        return {
            read,
            activity: useGroupActivity(group.id, read.hasDetail, read.group?.recentActivities),
        };
    });

    await waitFor(() => {
        expect(result.current.read.isDenied).toBe(true);
    });
    expect(result.current.activity.items).toEqual([]);
    expect(getDefaultTestQueryClient().getQueryData(activityKey)).toBeUndefined();
    expect(requests).toEqual(['detail']);
});

test('the detail never replaces activity already cached', async () => {
    getDefaultTestQueryClient().setQueryData<GroupActivityData>(activityKey, {
        pages: [{ items: [domainPreview('cached')], nextCursor: null }],
        pageParams: [null],
    });
    getDefaultTestQueryClient().setQueryData(detailKey, cachedGroup);
    const { result } = renderHook(() =>
        useGroupActivity(group.id, true, cachedGroup.recentActivities),
    );

    await waitFor(() => {
        expect(result.current.items).toEqual([domainPreview('cached')]);
    });
});

const seedActivity = (nextCursor: number | null = 5) => {
    getDefaultTestQueryClient().setQueryData<GroupActivityData>(activityKey, {
        pages: [{ items: [domainPreview('p1')], nextCursor }],
        pageParams: [null],
    });
};

test('a loaded page changes loadedKey even when it adds no visible item; a failed one does not', async () => {
    let isFailing = false;
    server.use(
        http.get('*/groups/group-1/activity-previews', () =>
            isFailing
                ? HttpResponse.json({ code: 'SYSTEM.BAD_REQUEST' }, { status: 400 })
                : // The page repeats the parent already listed: no new row.
                  HttpResponse.json({ items: [wirePreview('p1')], nextCursor: 4 }),
        ),
    );
    // A frozen clock: the key may not depend on the time of the load.
    vi.useFakeTimers({ toFake: ['Date'] });

    try {
        seedActivity();
        const { result } = renderHook(() => useGroupActivity(group.id, true));
        const seededKey = result.current.loadedKey;

        act(() => {
            result.current.loadMore();
        });
        await waitFor(() => {
            expect(result.current.loadedKey).not.toBe(seededKey);
        });
        expect(result.current.items).toEqual([domainPreview('p1')]);
        const loadedKey = result.current.loadedKey;

        isFailing = true;
        act(() => {
            result.current.loadMore();
        });
        await waitFor(() => {
            expect(result.current.isNextPageError).toBe(true);
        });
        expect(result.current.loadedKey).toBe(loadedKey);
    } finally {
        vi.useRealTimers();
    }
});

// The group feed's scroll trigger as `GroupTabsContent` wires it, always in view.
const ScrolledActivity = () => {
    const activity = useGroupActivity(group.id, true);
    const sentinelRef = useInfiniteScroll({
        hasMore: activity.hasMore && !activity.isNextPageError,
        isLoading: activity.isFetching,
        onLoadMore: activity.loadMore,
        loadedKey: activity.loadedKey,
    });

    return <div ref={sentinelRef} />;
};

class VisibleSentinelObserver {
    private readonly report: (entries: IntersectionObserverEntry[]) => void;

    constructor(report: (entries: IntersectionObserverEntry[]) => void) {
        this.report = report;
    }

    observe(target: Element): void {
        this.report([{ isIntersecting: true, target } as IntersectionObserverEntry]);
    }

    disconnect(): void {
        // Nothing to release.
    }
}

test('a next page paused offline is requested once while offline, then appended once on reconnect', async () => {
    const client = getDefaultTestQueryClient();
    const cursors: (string | null)[] = [];
    let isBack = false;

    // As in production (`createQueryClient`): the first attempt is sent offline, its retry pauses.
    client.setQueryDefaults(activityKey, { networkMode: 'offlineFirst', retry: 1, retryDelay: 0 });
    server.use(
        http.get('*/groups/group-1/activity-previews', ({ request }) => {
            cursors.push(new URL(request.url).searchParams.get('cursor'));
            return isBack
                ? HttpResponse.json({ items: [wirePreview('p2')], nextCursor: null })
                : HttpResponse.error();
        }),
    );
    seedActivity();
    vi.stubGlobal('IntersectionObserver', VisibleSentinelObserver);
    onlineManager.setOnline(false);

    try {
        render(<ScrolledActivity />);

        await waitFor(
            () => {
                expect(client.getQueryState(activityKey)?.fetchStatus).toBe('paused');
            },
            { timeout: 5000 },
        );
        await new Promise(resolve => setTimeout(resolve, 150));
        expect(cursors).toEqual(['5']);
        expect(client.getQueryState(activityKey)?.fetchStatus).toBe('paused');

        isBack = true;
        act(() => {
            onlineManager.setOnline(true);
        });

        await waitFor(
            () => {
                expect(client.getQueryData<GroupActivityData>(activityKey)?.pages).toHaveLength(2);
            },
            { timeout: 5000 },
        );
        expect(cursors).toEqual(['5', '5']);
    } finally {
        onlineManager.setOnline(true);
        vi.unstubAllGlobals();
    }
});

test('a scroll trigger on the page of a group just left loads nothing more', () => {
    const cursors: (string | null)[] = [];
    server.use(
        http.get('*/groups/group-1/activity-previews', ({ request }) => {
            cursors.push(new URL(request.url).searchParams.get('cursor'));
            return HttpResponse.json({ items: [wirePreview('p2')], nextCursor: null });
        }),
    );
    getDefaultTestQueryClient().setQueryData<GroupActivityData>(activityKey, {
        pages: [{ items: [domainPreview('p1')], nextCursor: 5 }],
        pageParams: [null],
    });
    const { result, unmount } = renderHook(() => useGroupActivity(group.id, true));
    expect(result.current.hasMore).toBe(true);

    forgetGroup(getDefaultTestQueryClient(), group.id);
    act(() => {
        result.current.loadMore();
    });

    expect(result.current.isNextPageLoading).toBe(false);
    expect(cursors).toEqual([]);
    unmount();
    expect(getDefaultTestQueryClient().getQueryState(activityKey)).toBeUndefined();
});

test.each([
    ['expired', true],
    ['invalid', true],
    ['signed_out', false],
    ['missing', false],
    ['error', false],
    [undefined, false],
] as const)(
    'AUTH-077: signed out with reason %s the cached detail is shown: %s (no request either way)',
    async (reason, isShown) => {
        getDefaultTestQueryClient().setQueryData(detailKey, cachedGroup);
        let requests = 0;
        server.use(
            http.get('*/groups/group-1', () => {
                requests += 1;
                return HttpResponse.json(group);
            }),
        );
        useAuthStore.setState({ status: 'unauthenticated', unauthReason: reason });

        const { result } = renderHook(() => useGroupDetail(group.id));

        expect(result.current.group).toEqual(isShown ? cachedGroup : undefined);
        await Promise.resolve();
        expect(requests).toBe(0);
    },
);

test('AUTH-077: an expiry after a 401 refetch keeps the cached detail (only a 403/404 denies)', async () => {
    getDefaultTestQueryClient().setQueryData(detailKey, cachedGroup);
    server.use(
        http.get('*/groups/group-1', () =>
            HttpResponse.json({ code: 'UNAUTHORIZED' }, { status: 401 }),
        ),
    );
    const { result } = renderHook(() => useGroupDetail(group.id));

    await act(() =>
        getDefaultTestQueryClient()
            .refetchQueries({ queryKey: detailKey })
            .catch(() => undefined),
    );
    act(() => {
        useAuthStore.setState({ status: 'unauthenticated', unauthReason: 'expired' });
    });

    expect(result.current.isDenied).toBe(false);
    expect(result.current.group).toEqual(cachedGroup);
});

test('#1015 refresh reads the detail again and settles; a failed one is a refresh error with data', async () => {
    getDefaultTestQueryClient().setQueryData(detailKey, cachedGroup);
    let reads = 0;
    server.use(
        http.get('*/groups/group-1', () => {
            reads += 1;
            return HttpResponse.json({}, { status: 500 });
        }),
    );
    const { result } = renderHook(() => useGroupDetail(group.id));

    expect(result.current.hasRefreshError).toBe(false);
    await act(() => result.current.refresh());

    expect(reads).toBeGreaterThan(0);
    await waitFor(() => {
        expect(result.current.hasRefreshError).toBe(true);
    });
    // The shown detail stays.
    expect(result.current.group?.name).toBe(group.name);
});

test('#1015 the activity refresh reads the first page again; none for a group just left', async () => {
    const cursors: (string | null)[] = [];
    server.use(
        http.get('*/groups/group-1/activity-previews', ({ request }) => {
            cursors.push(new URL(request.url).searchParams.get('cursor'));
            return HttpResponse.json({ items: [wirePreview('p1')], nextCursor: null });
        }),
    );
    getDefaultTestQueryClient().setQueryData<GroupActivityData>(activityKey, {
        pages: [{ items: [domainPreview('p1')], nextCursor: null }],
        pageParams: [null],
    });
    const { result } = renderHook(() => useGroupActivity(group.id, true));

    await act(() => result.current.refresh());
    expect(cursors).toEqual([null]);
    expect(result.current.hasRefreshError).toBe(false);

    forgetGroup(getDefaultTestQueryClient(), group.id);
    await act(() => result.current.refresh());

    expect(cursors).toEqual([null]);
});
