import { useCallback, useEffect, useMemo, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Container, Flex, Spinner, Text } from '@radix-ui/themes';
import { ChevronsDownIcon, PlusIcon, RefreshCwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router-dom';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { loadedActivityPreviews, useSelfActivityPreviewsQuery } from 'entities/activity';
import { useCurrencyRatesQuery } from 'entities/currency-rates';
import { useDashboardBalancesQuery } from 'entities/dashboard';
import type { Group } from 'entities/groups';
import { ActivityEventsList } from 'features/activity';
import { getActivityPreviewEvents } from 'helpers/activityEvent';
import { resolveSignInIntent, SIGN_IN_NEXT_PARAM } from 'helpers/url';
import { useGroupsList } from 'hooks/useGroupsList';
import { useInfiniteScroll } from 'hooks/useInfiniteScroll';
import { useKnownUsers } from 'hooks/useKnownUsers';
import { usePullToRefresh } from 'hooks/usePullToRefresh';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useSelfUserState } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { EmptyState, NoActivityEmptyState, NoGroupsEmptyState } from 'basics/empty-states';
import { PullToRefresh } from 'basics/pull-to-refresh';
import { DashboardOnboarding } from 'components/dashboard-onboarding';
import { DashboardSummary } from 'components/dashboard-summary';
import { useEmptyStateAddExpenseAction } from 'components/EmptyStateAddExpenseButton';
import { GroupsCards } from 'components/GroupsCards';
import { HomeTopBar } from 'components/home-top-bar';
import { InternalPageColumnsFromSm } from 'components/internal-page-layout';
import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';
import { OnlineOnly } from 'components/online-only';
import { ActivityFeedSkeleton } from 'components/skeletons';

import styles from './DashboardPage.module.css';

const NO_GROUPS: Group[] = [];

interface Resource {
    fetched: boolean;
    snapshot: boolean;
    error: boolean;
}

// A query as a resource of the page: a failed load is an error; it blocks the page only while
// there is no data yet (spec 03 §1.2). Waiting for the network (offline) is an error only without
// data: with data, the offline banner alone says so (spec 03 §1.8).
const queryResource = (query: { data: unknown; isError: boolean; isPaused: boolean }): Resource => {
    const snapshot = query.data !== undefined;
    const error = query.isError || (query.isPaused && !snapshot);

    return { fetched: snapshot || error, snapshot, error };
};

const DashboardPage = () => {
    const { t } = useTranslation(['dashboard', 'activity']);
    const balancesQuery = useDashboardBalancesQuery();
    const activityQuery = useSelfActivityPreviewsQuery();
    const ratesQuery = useCurrencyRatesQuery();
    const groupsList = useGroupsList();
    const groups = groupsList.groups ?? NO_GROUPS;
    const knownUsers = useKnownUsers();
    const friends = knownUsers.friends ?? [];
    const selfUser = useSelfUserState();
    const addExpenseAction = useEmptyStateAddExpenseAction();
    const currentUser = selfUser.user;
    const [searchParams, setSearchParams] = useSearchParams();
    const isCreateGroupIntent =
        resolveSignInIntent(searchParams.get(SIGN_IN_NEXT_PARAM)) === 'create-group';
    const isCreateGroupBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupCreate);
    const { key: locationKey } = useLocation();
    // The history entry that last opened Create group from the intent (a new arrival reopens it).
    const [createGroupIntentKey, setCreateGroupIntentKey] = useState<string | null>(null);

    // AUTH-080: `?next=create-group` (the sign-in intent) opens Create group once per arrival.
    // Opened while rendering (idempotent, StrictMode-safe); offline (online-only action) it opens
    // nothing.
    if (isCreateGroupIntent && createGroupIntentKey !== locationKey && !isCreateGroupBlocked) {
        setCreateGroupIntentKey(locationKey);
    }

    // The intent is used once: removed from the address (replace), so Back and reload do not
    // reopen it; other parameters stay. An unknown `next` is left alone.
    useEffect(() => {
        if (!isCreateGroupIntent) {
            return;
        }
        setSearchParams(
            current => {
                const params = new URLSearchParams(current);
                params.delete(SIGN_IN_NEXT_PARAM);
                return params;
            },
            { replace: true },
        );
    }, [isCreateGroupIntent, setSearchParams]);

    const activityItems = useMemo(
        () => loadedActivityPreviews(activityQuery.data),
        [activityQuery.data],
    );
    const activityEvents = useMemo(() => getActivityPreviewEvents(activityItems), [activityItems]);
    const balances = queryResource(balancesQuery);
    // A failed next page keeps the feed and has its own inline Retry: not a page error.
    const activity = queryResource({
        data: activityQuery.data,
        isError: activityQuery.isError && !activityQuery.isFetchNextPageError,
        isPaused: activityQuery.isPaused,
    });
    const hasGroups = groups.length > 0;
    const hasConnections = hasGroups || friends.length > 0;
    const hasExpenseHistory =
        groups.some(group => group.lastUsedCurrency !== null) ||
        friends.some(friend => friend.lastUsedCurrency !== null);
    const { hasNextPage: hasMoreActivity, isFetchingNextPage: isNextPageLoading } = activityQuery;
    const isNextPageError = activityQuery.isFetchNextPageError;
    const resources: Resource[] = [
        balances,
        activity,
        {
            fetched: !groupsList.isLoading,
            snapshot: groupsList.groups !== undefined,
            error: groupsList.isError || groupsList.hasRefreshError,
        },
        {
            fetched: !knownUsers.isLoading,
            snapshot: knownUsers.friends !== undefined,
            error: knownUsers.isError || knownUsers.hasRefreshError,
        },
        {
            fetched: selfUser.isFetched,
            snapshot: currentUser !== null,
            error: selfUser.isError || selfUser.hasRefreshError,
        },
    ];
    const isOnboardingDataSettled = resources.every(({ fetched, snapshot }) => fetched || snapshot);
    const hasOnboardingDataError =
        currentUser === null || resources.some(({ error, snapshot }) => error && !snapshot);
    const hasNonBlockingRefreshError =
        queryResource(ratesQuery).error ||
        resources.some(({ error, snapshot }) => error && snapshot);
    const dashboardView = !isOnboardingDataSettled
        ? 'loading'
        : hasOnboardingDataError
          ? 'error'
          : hasConnections
            ? 'dashboard'
            : 'welcome';
    const isDashboardFetched = balances.fetched && activity.fetched;
    const isEndOfFeed = !isNextPageLoading && !hasMoreActivity && activityItems.length > 0;
    // Every query of the page reads again; the server data replaces the shown data (no local patch).
    const refetchPage = () =>
        Promise.all([
            balancesQuery.refetch(),
            activityQuery.refetch(),
            ratesQuery.refetch(),
            knownUsers.refetch(),
            selfUser.refetch(),
            groupsList.refetch(),
        ]);
    const onRetryLoad = () => {
        void refetchPage();
    };
    const pullToRefresh = usePullToRefresh(refetchPage);
    const { fetchNextPage } = activityQuery;

    const onLoadMore = useCallback(() => {
        void fetchNextPage();
    }, [fetchNextPage]);

    // Any fetch of the feed holds the next page: a refetch replaces the pages it would extend, and
    // a load paused offline resumes by itself (starting another would cancel it, again and again).
    const sentinelRef = useInfiniteScroll({
        hasMore: hasMoreActivity && !isNextPageError,
        isLoading: activityQuery.fetchStatus !== 'idle',
        onLoadMore,
        // The page count and the time the data landed: a refetch that keeps the count re-arms too.
        loadedKey: `${activityQuery.data?.pages.length ?? 0}:${activityQuery.dataUpdatedAt}`,
    });

    const onRetryNextPage = () => {
        onLoadMore();
    };

    const sidePanel =
        dashboardView === 'error' ? null : (
            <Flex direction="column" gap="4">
                <DashboardSummary
                    isLoading={balancesQuery.isLoading}
                    hasExpenseHistory={hasExpenseHistory}
                />

                {/* The welcome hero already offers Create group: no side groups section (DSH-011). */}
                {dashboardView !== 'welcome' && (
                    <Flex gap="4" direction="column" data-testid="dashboard-groups-section">
                        {!isDashboardFetched || groupsList.isLoading || hasGroups ? (
                            <GroupsCards groups={groups} label={t('groups.title')} />
                        ) : (
                            <NoGroupsEmptyState
                                action={
                                    dashboardView !== 'dashboard' ? undefined : (
                                        <CreateUpdateGroupModal type="create">
                                            <OnlineOnly
                                                action={ONLINE_ONLY_ACTIONS.groupCreate}
                                                isFullWidth
                                            >
                                                <Button
                                                    className={styles.createGroupButton}
                                                    variant="secondary"
                                                    size="sm"
                                                    leadingIcon={<PlusIcon />}
                                                >
                                                    {t('common:buttons.createGroup')}
                                                </Button>
                                            </OnlineOnly>
                                        </CreateUpdateGroupModal>
                                    )
                                }
                            />
                        )}
                    </Flex>
                )}
            </Flex>
        );

    return (
        <Container size="4" pb="6">
            <HomeTopBar />
            {createGroupIntentKey !== null && (
                <CreateUpdateGroupModal key={createGroupIntentKey} type="create" defaultOpen />
            )}
            <PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
                <InternalPageColumnsFromSm sidePanel={sidePanel}>
                    {hasNonBlockingRefreshError &&
                        dashboardView !== 'loading' &&
                        dashboardView !== 'error' && (
                            <Flex
                                align="center"
                                justify="between"
                                gap="3"
                                wrap="wrap"
                                py="2"
                                role="alert"
                            >
                                <Text size="2" color={PROP_COLOR.neutral}>
                                    {t('errors.loadDescription')}
                                </Text>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    leadingIcon={<RefreshCwIcon />}
                                    onClick={onRetryLoad}
                                >
                                    {t('activity:retryAction')}
                                </Button>
                            </Flex>
                        )}
                    {dashboardView === 'welcome' ? (
                        <DashboardOnboarding />
                    ) : dashboardView === 'loading' ? (
                        <ActivityFeedSkeleton isShowSummary />
                    ) : dashboardView === 'error' ? (
                        <EmptyState
                            icon={<RefreshCwIcon size={20} />}
                            title={t('errors.loadTitle')}
                            description={t('errors.loadDescription')}
                            action={
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    leadingIcon={<RefreshCwIcon />}
                                    onClick={onRetryLoad}
                                >
                                    {t('activity:retryAction')}
                                </Button>
                            }
                        />
                    ) : (
                        <ActivityEventsList
                            previews={activityEvents}
                            emptyState={<NoActivityEmptyState action={addExpenseAction} />}
                            isShowSummary
                            isNavigable
                        >
                            <>
                                {isNextPageLoading && (
                                    <Flex justify="center" py="4">
                                        <Spinner size="3" />
                                    </Flex>
                                )}

                                {isNextPageError && (
                                    <Flex justify="center" py="4">
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            leadingIcon={<RefreshCwIcon />}
                                            onClick={onRetryNextPage}
                                        >
                                            {t('activity:retryAction')}
                                        </Button>
                                    </Flex>
                                )}

                                {isEndOfFeed && (
                                    <Flex justify="center" align="center" gap="2" py="4">
                                        <Text as="span" color={PROP_COLOR.neutral}>
                                            <ChevronsDownIcon size={14} />
                                        </Text>
                                        <Text size="1" color={PROP_COLOR.neutral}>
                                            {t('activity:endOfFeed')}
                                        </Text>
                                    </Flex>
                                )}

                                <div ref={sentinelRef} />
                            </>
                        </ActivityEventsList>
                    )}
                </InternalPageColumnsFromSm>
            </PullToRefresh>
        </Container>
    );
};

export { DashboardPage };
