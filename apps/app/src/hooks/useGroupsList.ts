// The user's groups list for the UI (spec 03 §6 row 4). Like the known users (`useKnownUsers`), the
// query sends a request only while signed in (online, or `offline-cached` reading the cache) and on
// the user's persisted client: the anonymous client of a first sign-in, before the user's client
// exists, never requests it. Signed out or on another client nothing is read.
import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import type { Group } from 'entities/groups';
import {
    flattenGroupsList,
    type GroupsListData,
    groupsListQueryOptions,
    useGroupsListQuery,
} from 'entities/groups';
import { isNetworkUsable } from 'shared/offline/network';
import { isUserCacheClient } from 'shared/offline/userCaches';
import { AUTH_STATUS } from 'store/authConstants';
import { selectCanReadUserCache } from 'store/authSelectors';
import { useAuthStore } from 'store/authStore';

const NO_GROUPS: Group[] = [];

export interface GroupsListResult {
    /** Undefined until the first load or while signed out. */
    groups: Group[] | undefined;
    /** The first load failed, or it waits for the network, with nothing cached. */
    isError: boolean;
    /** Signed in, nothing cached yet and no error: the first load is pending. */
    isLoading: boolean;
    /** Pages beyond the loaded ones exist: a group missing from `groups` may still be the user's. */
    hasMore: boolean;
    /** A refetch failed while data is shown (not a paused one: offline the banner says so). */
    hasRefreshError: boolean;
    /** Reloads the groups; does nothing while the query is disabled (signed out, another client). */
    refetch: () => Promise<unknown>;
}

const skipRefetch = (): Promise<undefined> => Promise.resolve(undefined);

/**
 * The groups with the query state a page needs: an error only without data (spec 03 §1.2), and a
 * fetch paused offline without data counts as an error (§1.8).
 */
export const useGroupsList = (): GroupsListResult => {
    const isSignedIn = useAuthStore(state => state.status === AUTH_STATUS.AUTHENTICATED);
    const isUserClient = isUserCacheClient(useQueryClient());
    const isEnabled = isSignedIn && isUserClient;
    // AUTH-077: an expired session keeps the cached groups selected (its page is hidden).
    const canRead = useAuthStore(selectCanReadUserCache);
    const isReadable = canRead && isUserClient;
    const query = useGroupsListQuery({ enabled: isEnabled });
    const groups = isReadable ? query.data : undefined;
    const isError = isEnabled && groups === undefined && (query.isError || query.isPaused);

    return {
        groups,
        isError,
        // Signed in on the anonymous client (a first sign-in before the remount onto the user's
        // client) the groups are still to come: loading, never read from that client.
        isLoading: isSignedIn && groups === undefined && !isError,
        hasMore: groups !== undefined && query.hasNextPage,
        hasRefreshError: groups !== undefined && query.isError,
        refetch: isEnabled ? query.refetch : skipRefetch,
    };
};

/** The groups, or an empty list (the same array each render) before they are loaded. */
export const useGroups = (): Group[] => useGroupsList().groups ?? NO_GROUPS;

/** How long New group's lost-create check waits for the groups (ms); then it counts as failed. */
export const LOST_CREATE_READ_TIMEOUT_MS = 10_000;

// The check reads under its own key, so the shared list query keeps its options (retries, paused
// offline) and its observers are not cancelled; the entry is removed when the read ends.
export const GROUPS_FRESH_READ_KEY = ['groupsListFreshRead'] as const;

export interface GroupsListReader {
    /** The ids of the groups the cache holds now; undefined while no list is loaded. */
    cachedGroupIds: () => ReadonlySet<string> | undefined;
    /**
     * Reads the groups again (as many pages as the cache holds) and gives them. Undefined when it
     * cannot or did not read them: signed out, another client, the network not usable, the read
     * failed, or it took over 10 s. It never gives the cache as fresh and never waits for the
     * network (no retry, never paused).
     */
    readFreshGroups: () => Promise<Group[] | undefined>;
}

/**
 * The groups list read on demand, without subscribing to it (a form that only checks the list
 * once does not re-render with it): New group's check for a create whose answer was lost (#1292).
 */
export const useGroupsListReader = (): GroupsListReader => {
    const client = useQueryClient();
    const isSignedIn = useAuthStore(state => state.status === AUTH_STATUS.AUTHENTICATED);
    const isEnabled = isSignedIn && isUserCacheClient(client);

    return useMemo(() => {
        const options = groupsListQueryOptions();
        const cachedList = () => client.getQueryData<GroupsListData>(options.queryKey);

        return {
            cachedGroupIds: () => {
                const data = cachedList();

                return data ? new Set(flattenGroupsList(data).map(group => group.id)) : undefined;
            },
            readFreshGroups: () => {
                const readPage = options.queryFn;

                if (!isEnabled || !isNetworkUsable() || typeof readPage !== 'function') {
                    return Promise.resolve(undefined);
                }
                let timer: ReturnType<typeof setTimeout> | undefined;
                const timedOut = new Promise<undefined>(resolve => {
                    timer = setTimeout(() => {
                        void client.cancelQueries({ queryKey: GROUPS_FRESH_READ_KEY, exact: true });
                        resolve(undefined);
                    }, LOST_CREATE_READ_TIMEOUT_MS);
                });
                const read = client
                    .fetchInfiniteQuery({
                        queryKey: GROUPS_FRESH_READ_KEY,
                        // The list's own page read, under the list's key.
                        queryFn: context => readPage({ ...context, queryKey: options.queryKey }),
                        initialPageParam: options.initialPageParam,
                        getNextPageParam: options.getNextPageParam,
                        pages: Math.max(cachedList()?.pages.length ?? 1, 1),
                        staleTime: 0,
                        gcTime: 0,
                        retry: false,
                        networkMode: 'always',
                    })
                    .then(flattenGroupsList, () => undefined);

                return Promise.race([read, timedOut]).finally(() => {
                    clearTimeout(timer);
                    client.removeQueries({ queryKey: GROUPS_FRESH_READ_KEY, exact: true });
                });
            },
        };
    }, [client, isEnabled]);
};
