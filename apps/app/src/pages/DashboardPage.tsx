import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { ActivityEventsList, type ActivityFilter, ActivityHeader } from 'features/activity';
import { getActivityPreviewEvents, getLedgerPreviewEvents } from 'helpers/activityEvent';
import { resolveSignInIntent, SIGN_IN_NEXT_PARAM } from 'helpers/url';
import { useIsDesktop } from 'hooks/common';
import { useGroupsList } from 'hooks/useGroupsList';
import { useInfiniteScroll } from 'hooks/useInfiniteScroll';
import { useKnownUsers } from 'hooks/useKnownUsers';
import { usePullToRefresh } from 'hooks/usePullToRefresh';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useSelfUserState } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { PullToRefresh } from 'basics/pull-to-refresh';
import { useTitleFocusLatch } from 'basics/top-bar';
import { DashboardOnboarding } from 'components/dashboard-onboarding';
import { DashboardSummary } from 'components/dashboard-summary';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { EmptyFeedNextStep } from 'components/EmptyFeedNextStep';
import { useEmptyStateAddExpenseAction } from 'components/EmptyStateAddExpenseButton';
import { GroupsCards } from 'components/GroupsCards';
import { HomeTopBar } from 'components/home-top-bar';
import { InstallAppCard } from 'components/install-app';
import { InternalPageColumnsFromSm, SupportingPaneLayout } from 'components/internal-page-layout';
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
    // KB USR-104: the install card gives the focus to the "Home" heading as it goes.
    const homeTitleRef = useRef<HTMLHeadingElement>(null);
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
    // From `lg` the Home feed shows only expenses and settlements, by type (DSH-030, #1235); below
    // `lg` it is unchanged.
    const isDesktop = useIsDesktop();
    // DSH-029: the title takes the focus once per Home open, not again when the window crosses
    // `lg` (the two layouts are different trees, so the TopBar remounts).
    const titleFocusLatch = useTitleFocusLatch();
    const [feedFilter, setFeedFilter] = useState<ActivityFilter>('all');
    const feedPreviews = useMemo(
        () => (isDesktop ? getLedgerPreviewEvents(activityEvents, feedFilter) : activityEvents),
        [activityEvents, feedFilter, isDesktop],
    );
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
    // DSH-032: the same condition as the balance card (DSH-012): no expense and no settlement yet.
    const isNextStepShown = !hasExpenseHistory;
    // The side groups section shows the No groups spot (with its picture): the empty feed then
    // goes without one (one picture per screen, DSH-022).
    const isNoGroupsSpotShown =
        dashboardView !== 'welcome' &&
        dashboardView !== 'error' &&
        isDashboardFetched &&
        !groupsList.isLoading &&
        !hasGroups;
    // On desktop the shown (filtered) feed: no end-of-feed line under a filter's empty state.
    const shownFeedCount = isDesktop ? feedPreviews.length : activityItems.length;
    const isEndOfFeed = !isNextPageLoading && !hasMoreActivity && shownFeedCount > 0;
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

    // #1133 (KB USR-100): the install card waits for a calm Home: the data shown, no refresh
    // error, no first task opening (`next=create-group`).
    const isHomeCalm =
        dashboardView === 'dashboard' &&
        !hasNonBlockingRefreshError &&
        !isCreateGroupIntent &&
        createGroupIntentKey === null;

    const sidePanel =
        dashboardView === 'error' ? null : (
            <Flex direction="column" gap={isDesktop ? '5' : '4'}>
                {/* Below `lg` only: above the balance card, in the page flow. */}
                <InstallAppCard
                    isHomeCalm={isHomeCalm}
                    hasGroups={hasGroups}
                    focusOnHideRef={homeTitleRef}
                />
                <DashboardSummary
                    isLoading={balancesQuery.isLoading}
                    hasExpenseHistory={hasExpenseHistory}
                />

                {/* The welcome hero already offers Create group: no side groups section (DSH-011). */}
                {dashboardView !== 'welcome' && (
                    <Flex gap="4" direction="column" data-testid="dashboard-groups-section">
                        {!isNoGroupsSpotShown ? (
                            <GroupsCards
                                groups={groups}
                                label={t('groups.title')}
                                variant={isDesktop ? 'pane' : 'list'}
                            />
                        ) : (
                            <EmptyStatePreset
                                name="noGroups"
                                action={
                                    dashboardView !== 'dashboard' ? undefined : (
                                        <CreateUpdateGroupModal type="create">
                                            <OnlineOnly
                                                action={ONLINE_ONLY_ACTIONS.groupCreate}
                                                isFullWidth
                                            >
                                                <Button
                                                    variant="secondary"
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

    const refreshErrorRow = hasNonBlockingRefreshError &&
        dashboardView !== 'loading' &&
        dashboardView !== 'error' && (
            <Flex align="center" justify="between" gap="3" wrap="wrap" py="2" role="alert">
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
        );

    const pageContent =
        dashboardView === 'welcome' ? (
            <DashboardOnboarding />
        ) : dashboardView === 'loading' ? (
            <ActivityFeedSkeleton isShowSummary />
        ) : dashboardView === 'error' ? (
            <EmptyStatePreset
                name="loadError"
                title={t('errors.loadTitle')}
                description={t('errors.loadDescription')}
                onRetry={onRetryLoad}
            />
        ) : (
            <Flex direction="column" gap="4">
                {/* DSH-032: before the first expense or settlement (no balance card, DSH-012) the
                    feed opens with the next step by account state, also above group events; text
                    only when the groups section shows its No groups picture (DSH-022). */}
                {isNextStepShown && (
                    <EmptyFeedNextStep
                        surface="home"
                        isArtHidden={isNoGroupsSpotShown}
                        // From `lg` under the "Recent activity" h2; below it the page has none.
                        headingLevel={isDesktop ? 'h3' : 'h2'}
                    />
                )}
                <ActivityEventsList
                    previews={feedPreviews}
                    emptyState={
                        isDesktop && feedFilter !== 'all' && activityEvents.length > 0 ? (
                            // A desktop feed filter that leaves nothing offers Show all (EXP-066).
                            <EmptyStatePreset
                                name="noFilteredActivity"
                                action={
                                    <Button
                                        variant="tertiary"
                                        size="sm"
                                        onClick={() => setFeedFilter('all')}
                                    >
                                        {t('activity:showAllAction')}
                                    </Button>
                                }
                            />
                        ) : isNextStepShown ? null : (
                            // DSH-032 shows its card above; this is a feed emptied after history.
                            <EmptyStatePreset
                                name="noActivity"
                                size={isNoGroupsSpotShown ? 'textOnly' : 'spot'}
                                action={addExpenseAction}
                            />
                        )
                    }
                    isShowSummary
                    isNavigable
                    // DSH-030: from `lg` one card per day, under the "Recent activity" heading.
                    isDayCards={isDesktop}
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
            </Flex>
        );

    const createGroupModal = createGroupIntentKey !== null && (
        <CreateUpdateGroupModal key={createGroupIntentKey} type="create" defaultOpen />
    );

    if (isDesktop) {
        // DSH-029 from `lg` (#1235): the title row is the first row of the content pane and the
        // supporting pane (the balance card and the groups) starts level with it; the feed follows
        // the title row under the pull to refresh, whose indicator stays inside the content pane.
        return (
            <Container size="4" pb="6">
                {createGroupModal}
                <SupportingPaneLayout pane={sidePanel} paneLabel={t('pane.label')}>
                    {/* The focus goes to the page title when Home opens at this width. */}
                    <HomeTopBar
                        titleRef={homeTitleRef}
                        focusTitleOnOpen
                        titleFocusLatch={titleFocusLatch}
                    />
                    <PullToRefresh
                        onRefresh={pullToRefresh.onRefresh}
                        disabled={pullToRefresh.isDisabled}
                    >
                        {refreshErrorRow}
                        {dashboardView === 'dashboard' && (
                            // DSH-030: the feed heading, its scope and the type filter.
                            <Flex align="end" justify="between" gap="4" mb="5">
                                <Flex direction="column" gap="1" minWidth="0">
                                    <h2 className={styles.feedTitle}>{t('pane.recentActivity')}</h2>
                                    <Text as="p" size="2" color={PROP_COLOR.neutral}>
                                        {t('recent.scope')}
                                    </Text>
                                </Flex>
                                <Flex flexShrink="0">
                                    <ActivityHeader
                                        isLoading={false}
                                        activeFilter={feedFilter}
                                        onFilterChange={setFeedFilter}
                                    />
                                </Flex>
                            </Flex>
                        )}
                        {pageContent}
                    </PullToRefresh>
                </SupportingPaneLayout>
            </Container>
        );
    }

    return (
        <Container size="4" pb="6">
            {/* First in both layouts: an open create-group modal survives crossing `lg`. */}
            {createGroupModal}
            {/* Decides the open too: widening across `lg` later takes no focus (DSH-029). */}
            <HomeTopBar titleRef={homeTitleRef} titleFocusLatch={titleFocusLatch} />
            <PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
                <InternalPageColumnsFromSm sidePanel={sidePanel}>
                    {refreshErrorRow}
                    {pageContent}
                </InternalPageColumnsFromSm>
            </PullToRefresh>
        </Container>
    );
};

export { DashboardPage };
