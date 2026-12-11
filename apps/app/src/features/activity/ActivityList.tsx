import { useMemo } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Spinner, Text } from '@radix-ui/themes';
import { ChevronsDownIcon, RefreshCwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import { useGroupsList } from 'hooks/useGroupsList';
import { useInfiniteScroll } from 'hooks/useInfiniteScroll';
import { useKnownUsers } from 'hooks/useKnownUsers';
import { useSelfActivityLog } from 'hooks/useSelfActivity';

import { Button } from 'basics/buttons';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { EmptyFeedNextStep } from 'components/EmptyFeedNextStep';
import { ActivityFeedSkeleton } from 'components/skeletons';

import type { ActivityFilter } from './ActivityHeader';
import { ActivityEventsList } from './components';

interface Props {
    activeFilter: ActivityFilter;
    /** Resets the type filter to All: the action of a filtered-out empty list (EXP-066). */
    onShowAll: () => void;
    /** From `lg` (DSH-030): one card per day; the day headers follow the page's h1. */
    isDayCards?: boolean;
}

const ActivityList = ({ activeFilter, onShowAll, isDayCards = false }: Props) => {
    const { t } = useTranslation('activity');
    const {
        events,
        isLoading,
        isError,
        isOffline,
        hasMore,
        loadedKey,
        isFetching,
        isNextPageLoading,
        isNextPageError,
        loadMore,
        reload,
    } = useSelfActivityLog();
    // DSH-032: the unfiltered empty state picks its texts from the groups and the known users.
    const isGroupsLoading = useGroupsList().isLoading;
    const isFriendsLoading = useKnownUsers().isLoading;

    const filteredEvents = useMemo(() => {
        if (activeFilter === 'expenses') {
            return events.filter(
                event =>
                    event.action === ACTIVITY_ACTIONS.EXPENSE_CREATED ||
                    event.action === ACTIVITY_ACTIONS.EXPENSE_UPDATED ||
                    event.action === ACTIVITY_ACTIONS.EXPENSE_REVERSED,
            );
        }

        if (activeFilter === 'settlements') {
            return events.filter(
                event =>
                    event.action === ACTIVITY_ACTIONS.SETTLEMENT_CREATED ||
                    event.action === ACTIVITY_ACTIONS.SETTLEMENT_UPDATED ||
                    event.action === ACTIVITY_ACTIONS.SETTLEMENT_REVERSED,
            );
        }

        return events;
    }, [events, activeFilter]);

    const isEndOfFeed = !isNextPageLoading && !hasMore && events.length > 0;
    // Any fetch of the feed holds the next page: a refetch replaces the pages it would extend.
    const sentinelRef = useInfiniteScroll({
        hasMore: hasMore && !isNextPageError,
        isLoading: isFetching,
        onLoadMore: loadMore,
        loadedKey,
    });

    if (isLoading) {
        return <ActivityFeedSkeleton />;
    }

    // Nothing to show and the first load failed: an error with Retry, never "no activity".
    if (isError) {
        return (
            <EmptyStatePreset
                name="loadError"
                title={t('loadErrorTitle')}
                description={t('loadErrorDescription')}
                onRetry={reload}
            />
        );
    }

    // Nothing cached and no network: the load resumes by itself on reconnect, so no Retry.
    if (isOffline) {
        return <EmptyStatePreset name="offline" />;
    }

    // DSH-032: the empty unfiltered feed waits for the account state, so No activity yet never
    // flashes before the next-step texts.
    if (
        activeFilter === 'all' &&
        filteredEvents.length === 0 &&
        (isGroupsLoading || isFriendsLoading)
    ) {
        return <ActivityFeedSkeleton />;
    }

    // A type filter that leaves nothing offers Show all (EXP-066); the unfiltered feed, the next
    // step by account state, with the texts of the Home card (EXP-065, DSH-032).
    const emptyState =
        activeFilter === 'all' ? (
            <EmptyFeedNextStep surface="activity" />
        ) : (
            <EmptyStatePreset
                name="noFilteredActivity"
                action={
                    <Button variant="tertiary" size="sm" onClick={onShowAll}>
                        {t('showAllAction')}
                    </Button>
                }
            />
        );

    return (
        <>
            <ActivityEventsList
                log={filteredEvents}
                emptyState={emptyState}
                isFullActivityFeed
                isNavigable
                isDayCards={isDayCards}
                dayHeadingLevel="h2"
            />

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
                        onClick={loadMore}
                    >
                        {t('retryAction')}
                    </Button>
                </Flex>
            )}

            {isEndOfFeed && (
                <Flex justify="center" align="center" gap="2" py="4">
                    <Text as="span" color={PROP_COLOR.neutral}>
                        <ChevronsDownIcon size={14} />
                    </Text>
                    <Text size="1" color={PROP_COLOR.neutral}>
                        {t('endOfFeed')}
                    </Text>
                </Flex>
            )}

            <div ref={sentinelRef} />
        </>
    );
};

export { ActivityList };
