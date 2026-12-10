import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Flex, Spinner, Text } from '@radix-ui/themes';
import {
    ChevronsDownIcon,
    HandCoinsIcon,
    PlusIcon,
    RefreshCwIcon,
    UserRoundIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { ActivityEventsList } from 'features/activity';
import { getActivityPreviewEvents, getLedgerPreviewEvents } from 'helpers/activityEvent';
import type { GroupActivityResult } from 'hooks/useGroupDetail';
import { useInfiniteScroll } from 'hooks/useInfiniteScroll';
import { usePullToRefresh } from 'hooks/usePullToRefresh';

import { AvatarStack } from 'basics/avatar';
import { Banner, BannerAction } from 'basics/banner';
import { Button, IconButton } from 'basics/buttons';
import { EmptyState } from 'basics/empty-states';
import { PullToRefresh } from 'basics/pull-to-refresh';
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'basics/tabs';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { useEmptyStateAddExpenseAction } from 'components/EmptyStateAddExpenseButton';
import { SettleUpModal } from 'components/modals/settle-up-modal';
import { RefreshErrorRow } from 'components/refresh-error-row';
import { ActivityFeedSkeleton } from 'components/skeletons';

import { GroupBalancesTab } from './GroupBalancesTab';
import { GroupInviteSheet } from './GroupInviteSheet';
import { GroupSettingsForm } from './GroupSettingsForm';
import { GroupSettingsTab } from './GroupSettingsTab';

interface Props {
    group: Group;
    isGroupDataLoading: boolean;
    activity: GroupActivityResult;
    /** Reads the group and its expenses again (pull to refresh on Expenses). */
    onRefresh: () => Promise<unknown>;
    /** A refetch failed while the group is shown: a Retry line above the expenses. */
    hasRefreshError?: boolean;
    /** DSH-019: the resolved group has one member and a history: the notice over the expenses. */
    isOnlyMember?: boolean;
    /**
     * From `lg` (GRP-064, #1235): the tabs read Expenses, Settlements, Settings; Expenses and
     * Settlements each list one kind of ledger entry (the supporting pane has the balances).
     */
    isDesktop?: boolean;
}

const GroupTabsContent = ({
    group,
    isGroupDataLoading,
    activity,
    onRefresh,
    hasRefreshError = false,
    isOnlyMember = false,
    isDesktop = false,
}: Props) => {
    const { t } = useTranslation(['group', 'common', 'activity']);
    const [isInviteOpen, setIsInviteOpen] = useState(false);
    const addExpenseAction = useEmptyStateAddExpenseAction();
    const [activeTab, setActiveTab] = useState('expenses');
    // Balances below `lg`, Settlements from it (GRP-064): crossing the breakpoint shows Expenses
    // in place of a tab the width does not have; Expenses and Settings stay open.
    const middleTab = isDesktop ? 'settlements' : 'balances';
    const shownTab =
        activeTab === 'balances' || activeTab === 'settlements'
            ? activeTab === middleTab
                ? activeTab
                : 'expenses'
            : activeTab;
    const pullToRefresh = usePullToRefresh(onRefresh);
    const previewItems = getActivityPreviewEvents(activity.items);
    // GRP-064: from `lg` each ledger tab lists one kind, by the event that created each entry.
    const activityItems = isDesktop
        ? getLedgerPreviewEvents(
              previewItems,
              shownTab === 'settlements' ? 'settlements' : 'expenses',
          )
        : previewItems;
    const isFeedTab = shownTab === 'expenses' || shownTab === 'settlements';
    const members = group.members.map(member => member.user);
    const {
        hasMore: hasMoreActivity,
        isNextPageLoading: isGroupActivityNextPageLoading,
        isNextPageError: isGroupActivityNextPageError,
        loadMore: onLoadMore,
    } = activity;
    const isEndOfFeed =
        !isGroupActivityNextPageLoading && !hasMoreActivity && activityItems.length > 0;
    const onRetryNextPage = () => {
        onLoadMore();
    };
    const onInvitePeople = () => setIsInviteOpen(true);
    const sentinelRef = useInfiniteScroll({
        hasMore: isFeedTab && hasMoreActivity && !isGroupActivityNextPageError,
        // Any load holds the trigger (`loadMore` ignores it meanwhile), not only a next page.
        isLoading: activity.isFetching,
        onLoadMore,
        loadedKey: activity.loadedKey,
    });

    // The ledger feed of the Expenses tab (and, from `lg`, of the Settlements tab, GRP-064).
    const feed = (
        <PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
            {hasRefreshError && <RefreshErrorRow onRetry={() => void onRefresh()} />}
            {isOnlyMember && (
                <Box mb="4">
                    <Banner
                        variant="info"
                        icon={UserRoundIcon}
                        role="none"
                        action={
                            <BannerAction onClick={onInvitePeople}>{t('solo.invite')}</BannerAction>
                        }
                    >
                        {t('solo.onlyMember')}
                    </Banner>
                </Box>
            )}
            {isGroupDataLoading ? (
                <ActivityFeedSkeleton isShowSummary />
            ) : (
                <>
                    <ActivityEventsList
                        previews={activityItems}
                        emptyState={
                            shownTab === 'settlements' ? (
                                <EmptyState
                                    variant="inline"
                                    icon={<HandCoinsIcon />}
                                    title={t('page.settlements.emptyTitle')}
                                />
                            ) : (
                                <EmptyStatePreset
                                    name="noGroupExpenses"
                                    action={addExpenseAction}
                                />
                            )
                        }
                        isShowSummary
                        isNavigable
                        // DSH-030: from `lg` one card per day, day headers under the h1.
                        isDayCards={isDesktop}
                        dayHeadingLevel="h2"
                    >
                        <>
                            {isGroupActivityNextPageLoading && (
                                <Flex justify="center" py="4">
                                    <Spinner size="3" />
                                </Flex>
                            )}

                            {isGroupActivityNextPageError && (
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
                </>
            )}
        </PullToRefresh>
    );

    return (
        <Box mt="4">
            <Tabs value={shownTab} onValueChange={setActiveTab}>
                {/* Phone: the members, invite and Settle up row; from `sm` the desktop header has them. */}
                <Flex
                    display={{ initial: 'flex', sm: 'none' }}
                    align="center"
                    justify="between"
                    gap="3"
                    wrap="wrap"
                    mb="4"
                >
                    <Flex align="center" gap="2">
                        <AvatarStack people={members} max={4} />
                        <IconButton
                            variant="neutral-soft"
                            aria-label={t('common:buttons.invitePeople')}
                            onClick={onInvitePeople}
                        >
                            <PlusIcon />
                        </IconButton>
                    </Flex>
                    <Flex ml="auto" align="center" gap="2">
                        <SettleUpModal source="group" group={group} />
                    </Flex>
                </Flex>

                <TabsList aria-label={t('page.tabs.label')} sticky>
                    <TabsTrigger value="expenses">{t('page.tabs.expenses')}</TabsTrigger>
                    <TabsTrigger value={middleTab}>
                        {isDesktop ? t('page.tabs.settlements') : t('page.tabs.balances')}
                    </TabsTrigger>
                    <TabsTrigger value="settings">{t('page.tabs.settings')}</TabsTrigger>
                </TabsList>

                {/* GRP-064 from `lg` (#1235): 24 from the tabs to the feed; 16 below. */}
                <Box mt={isDesktop ? '5' : '4'}>
                    <TabsContent value="expenses">{feed}</TabsContent>
                    {isDesktop ? (
                        <TabsContent value="settlements">{feed}</TabsContent>
                    ) : (
                        <TabsContent value="balances">
                            <GroupBalancesTab group={group} />
                        </TabsContent>
                    )}
                    <TabsContent value="settings">
                        {/* GRP-066: from `lg` the settings are a form of section cards. */}
                        {isDesktop ? (
                            <GroupSettingsForm group={group} />
                        ) : (
                            <GroupSettingsTab group={group} />
                        )}
                    </TabsContent>
                </Box>
            </Tabs>
            <GroupInviteSheet group={group} open={isInviteOpen} onOpenChange={setIsInviteOpen} />
        </Box>
    );
};

export { GroupTabsContent };
