import { type ReactNode, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Flex, Spinner, Text } from '@radix-ui/themes';
import { ChevronsDownIcon, PlusIcon, RefreshCwIcon, UserRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { ActivityEventsList } from 'features/activity';
import { getActivityPreviewEvents } from 'helpers/activityEvent';
import type { GroupActivityResult } from 'hooks/useGroupDetail';
import { useInfiniteScroll } from 'hooks/useInfiniteScroll';
import { usePullToRefresh } from 'hooks/usePullToRefresh';

import { AvatarStack } from 'basics/avatar';
import { Banner, BannerAction } from 'basics/banner';
import { Button, IconButton } from 'basics/buttons';
import { PullToRefresh } from 'basics/pull-to-refresh';
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'basics/tabs';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { useEmptyStateAddExpenseAction } from 'components/EmptyStateAddExpenseButton';
import { SettleUpModal } from 'components/modals/settle-up-modal';
import { RefreshErrorRow } from 'components/refresh-error-row';
import { ActivityFeedSkeleton } from 'components/skeletons';

import { GroupBalancesTab } from './GroupBalancesTab';
import { GroupDesktopColumns } from './GroupDesktopColumns';
import { GroupInviteSheet } from './GroupInviteSheet';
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
     * #1180 board f: the Get started guide above the tabs offers Add the first expense, so the
     * empty expense list has no action of its own.
     */
    isFirstExpenseGuide?: boolean;
    /**
     * From `lg` (#1098): the tabs read Expenses, Balances, Members; Members holds the Settings
     * tab without Leave and Delete (the header menu has them).
     */
    isDesktop?: boolean;
    /** The desktop right rail, next to the tab panels under the tab list. */
    aside?: ReactNode;
}

const GroupTabsContent = ({
    group,
    isGroupDataLoading,
    activity,
    onRefresh,
    hasRefreshError = false,
    isOnlyMember = false,
    isFirstExpenseGuide = false,
    isDesktop = false,
    aside,
}: Props) => {
    const { t } = useTranslation(['group', 'common', 'activity']);
    const [isInviteOpen, setIsInviteOpen] = useState(false);
    const addExpenseAction = useEmptyStateAddExpenseAction();
    const [activeTab, setActiveTab] = useState('expenses');
    // Settings below `lg`, Members from it: crossing the breakpoint keeps that tab open.
    const groupTab = isDesktop ? 'members' : 'settings';
    const shownTab = activeTab === 'settings' || activeTab === 'members' ? groupTab : activeTab;
    const pullToRefresh = usePullToRefresh(onRefresh);
    const activityItems = getActivityPreviewEvents(activity.items);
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
        hasMore: activeTab === 'expenses' && hasMoreActivity && !isGroupActivityNextPageError,
        // Any load holds the trigger (`loadMore` ignores it meanwhile), not only a next page.
        isLoading: activity.isFetching,
        onLoadMore,
        loadedKey: activity.loadedKey,
    });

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
                    <TabsTrigger value="balances">{t('page.tabs.balances')}</TabsTrigger>
                    <TabsTrigger value={groupTab}>
                        {isDesktop ? t('page.tabs.members') : t('page.tabs.settings')}
                    </TabsTrigger>
                </TabsList>

                <Box mt="4">
                    <GroupDesktopColumns aside={aside}>
                        <TabsContent value="expenses">
                            <PullToRefresh
                                onRefresh={pullToRefresh.onRefresh}
                                disabled={pullToRefresh.isDisabled}
                            >
                                {hasRefreshError && (
                                    <RefreshErrorRow onRetry={() => void onRefresh()} />
                                )}
                                {isOnlyMember && (
                                    <Box mb="4">
                                        <Banner
                                            variant="info"
                                            icon={UserRoundIcon}
                                            role="none"
                                            action={
                                                <BannerAction onClick={onInvitePeople}>
                                                    {t('solo.invite')}
                                                </BannerAction>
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
                                                <EmptyStatePreset
                                                    name="noGroupExpenses"
                                                    action={
                                                        isFirstExpenseGuide
                                                            ? undefined
                                                            : addExpenseAction
                                                    }
                                                />
                                            }
                                            isShowSummary
                                            isNavigable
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
                                                    <Flex
                                                        justify="center"
                                                        align="center"
                                                        gap="2"
                                                        py="4"
                                                    >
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
                        </TabsContent>

                        <TabsContent value="balances">
                            <GroupBalancesTab group={group} />
                        </TabsContent>

                        <TabsContent value={groupTab}>
                            <GroupSettingsTab group={group} hasDangerActions={!isDesktop} />
                        </TabsContent>
                    </GroupDesktopColumns>
                </Box>
            </Tabs>
            <GroupInviteSheet group={group} open={isInviteOpen} onOpenChange={setIsInviteOpen} />
        </Box>
    );
};

export { GroupTabsContent };
