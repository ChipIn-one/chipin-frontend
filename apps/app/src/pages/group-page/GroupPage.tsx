import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Box, Container, Flex, Grid } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { ROUTES } from 'constants/routes';
import type { Group } from 'entities/groups';
import { hasLedgerActivity } from 'helpers/activityEvent';
import { cx } from 'helpers/cx';
import { isGroupExpenseTarget } from 'helpers/expenseTargets';
import { isNewGroupNavState } from 'helpers/newGroupInvite';
import { useIsDesktop } from 'hooks/common';
import { useAddExpenseAvailability } from 'hooks/useAddExpenseAvailability';
import { useGroupActivity, useGroupDetail } from 'hooks/useGroupDetail';
import { useGroups } from 'hooks/useGroupsList';
import { useSelfUser } from 'hooks/useSelfUser';
import { useCreatedExpenseStore } from 'store/createdExpenseStore';
import { useUiPrefsStore } from 'store/ui-prefs';

import { type TitleFocusLatch, TopBar, useTitleFocusLatch } from 'basics/top-bar';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { getStartedProgress } from 'components/get-started-guide';
import { GroupsCards } from 'components/GroupsCards';
import { SupportingPaneLayout } from 'components/internal-page-layout';
import { ActivityFeedSkeleton, GroupsCardsSkeleton } from 'components/skeletons';

import {
    GroupAddPeopleSheet,
    GroupCoverActions,
    GroupCoverSection,
    GroupDesktopHeader,
    GroupDoneSheet,
    GroupFirstExpense,
    GroupFirstExpenseBar,
    GroupInviteRail,
    GroupInviteSheet,
    GroupNextStep,
    GroupNotFound,
    GroupPane,
    GroupSummary,
    GroupTabsContent,
    useGroupCover,
} from './components';
import { joinedMemberOf, onlyOtherMemberOf } from './components/groupGetStarted';

import styles from './GroupPage.module.css';

interface GroupPageLayoutProps {
    /** Column 3 from sm to lg (hidden below sm; from lg the page has no side column). */
    side?: ReactNode;
    isCoverLoading?: boolean;
    /** The group, once known: the cover, the collapsed bar title and the group actions. */
    group?: Group;
    /** DSH-017: the next step is shown (one member, no history): no Settle up in the header. */
    isOneMember?: boolean;
    /** The main column under the cover. */
    children?: ReactNode;
    /**
     * From `lg` (GRP-064, #1235): the content pane (header, tabs) and the supporting pane
     * (`pane`), no side column.
     */
    isDesktop?: boolean;
    /** From `lg`: the supporting pane's content; without it the content pane stands alone. */
    pane?: ReactNode;
    /** #1180: the cover's Invite people opens the page's one InviteSheet. */
    onInvite?: () => void;
    /** GRP-064 from `lg`: the header's round Add people opens the page's Add people sheet. */
    onAddPeople?: () => void;
    /** GRP-064: the page's title focus latch (one focus per group opened, not per layout). */
    titleFocusLatch?: TitleFocusLatch;
}

// The page grid: the cover under its TopBar and the main column, and on sm+ a side column.
const GroupPageLayout = ({
    side,
    isCoverLoading = false,
    group,
    isOneMember = false,
    children,
    isDesktop = false,
    pane,
    onInvite,
    onAddPeople,
    titleFocusLatch,
}: GroupPageLayoutProps) => {
    const { t } = useTranslation('group');
    const coverRef = useRef<HTMLDivElement>(null);
    // GRP-018: one cover state for the phone header, its bar and the desktop card.
    const cover = useGroupCover(group);

    const column = (
        <Box
            gridColumn={isDesktop ? undefined : { initial: 'span 3', sm: '1 / span 2' }}
            gridRow={isDesktop ? undefined : { sm: '1' }}
            className={styles.column}
        >
            {/* Phone: the cover under its on-cover TopBar; a pushed page, so back is always
                shown (an installed iOS PWA has no edge swipe). From `sm`: the desktop
                header (Flow-Group-Desktop) with its own back below `lg`. */}
            {/* Until the group is known there is no desktop header, so the bar stays on
                every width; from `lg` (the sidebar is the way home, #1146) without back. */}
            <TopBar
                className={group ? styles.phoneOnly : undefined}
                variant="on-cover"
                title={group?.name ?? ''}
                backTo={isDesktop ? undefined : ROUTES.DASHBOARD}
                actions={group ? <GroupCoverActions group={group} onInvite={onInvite} /> : null}
                collapseTargetRef={coverRef}
                coverTone={cover.tone}
            />
            {/* Its children are the column's (the compact bar sticks through the page);
                it hides itself below `sm`. */}
            {group ? (
                <GroupDesktopHeader
                    group={group}
                    cover={cover}
                    isOneMember={isOneMember}
                    isDesktop={isDesktop}
                    onInvite={onInvite}
                    onAddPeople={onAddPeople}
                    titleFocusLatch={titleFocusLatch}
                />
            ) : null}
            <Box
                ref={coverRef}
                className={group ? cx(styles.cover, styles.phoneOnly) : styles.cover}
                mb={{ initial: '4', sm: '5' }}
                aria-busy={isCoverLoading}
            >
                <GroupCoverSection group={group ?? null} cover={cover} />
            </Box>

            {children}
        </Box>
    );

    if (isDesktop) {
        // GRP-064 from `lg` (#1235, DSH-029): the content pane and the supporting pane.
        return (
            <Container size="4" pb="6">
                <SupportingPaneLayout pane={pane} paneLabel={t('page.pane.label')}>
                    {column}
                </SupportingPaneLayout>
            </Container>
        );
    }

    return (
        <Container size="4" pb="6">
            <Grid columns="3" gap="6">
                {side ? (
                    <Flex
                        direction="column"
                        gap="4"
                        gridColumn={{ initial: 'span 3', sm: '3' }}
                        gridRow={{ sm: '1' }}
                        mb="6"
                        display={{ initial: 'none', sm: 'flex' }}
                    >
                        {side}
                    </Flex>
                ) : null}

                {column}
            </Grid>
        </Container>
    );
};

const GroupPage = () => {
    const { t } = useTranslation(['group', 'common', 'dashboard', 'errors', 'activity']);
    const groups = useGroups();
    const { groupId } = useParams<{ groupId: string }>();
    const detail = useGroupDetail(groupId);
    const routeGroup = detail.group;
    const activity = useGroupActivity(
        groupId ?? '',
        detail.hasDetail,
        routeGroup?.recentActivities,
    );
    const setLastGroupId = useUiPrefsStore(state => state.setLastGroupId);
    const isGroupDataLoading = detail.isLoading;
    const isDesktop = useIsDesktop();
    // GRP-064: the title takes the focus once per group opened, not again when the window crosses
    // `lg` (the two layouts are different trees, so the header remounts).
    const titleFocusLatch = useTitleFocusLatch();
    const selfId = useSelfUser()?.id;
    const location = useLocation();
    const navigate = useNavigate();
    const { isVisible: canAddExpense } = useAddExpenseAvailability(location.pathname);
    // #1180 Q1 A: Create group arrives here with the InviteSheet to open, once per arrival. The
    // arrival state is first replaced away on the page entry; the sheet opens only after that
    // replace, so its overlay history entry never sits above an entry that still says "new group"
    // (a reload then Back would reopen it).
    const [newGroupInviteKey, setNewGroupInviteKey] = useState<string | null>(null);
    const [isNewGroupInvitePending, setIsNewGroupInvitePending] = useState(false);
    // The page's one InviteSheet: from the cover's Invite people, the waiting state, or (with Skip
    // for now) right after Create group.
    const [inviteMode, setInviteMode] = useState<'invite' | 'new-group' | null>(null);
    const openInvite = () => setInviteMode('invite');
    // GRP-064 from `lg`: the header's round Add people and the pane's Members open one sheet.
    const [isAddPeopleOpen, setIsAddPeopleOpen] = useState(false);
    const openAddPeople = () => setIsAddPeopleOpen(true);
    // #1180 board g: the group whose Get started guide this visit showed, with the last create
    // recorded when it showed (the baseline). Done opens only for a newer create of the user to
    // this group; a first expense of someone else (no own create pending) disarms it.
    const [guide, setGuide] = useState<{ groupId: string; baselineSeq: number } | null>(null);
    const lastCreated = useCreatedExpenseStore(state => state.lastCreated);
    const pendingCreateGroupId = useCreatedExpenseStore(state => state.pendingGroupId);
    const [isDoneOpen, setIsDoneOpen] = useState(false);
    const isNewGroupArrival = isNewGroupNavState(location.state);

    if (isNewGroupArrival && newGroupInviteKey !== location.key) {
        setNewGroupInviteKey(location.key);
        setIsNewGroupInvitePending(true);
    } else if (isNewGroupInvitePending && !isNewGroupArrival) {
        setIsNewGroupInvitePending(false);
        setInviteMode('new-group');
    }

    // The arrival state is used once: replaced away on this entry (once per arrival).
    const replacedArrivalKeyRef = useRef<string | null>(null);

    useEffect(() => {
        if (!isNewGroupArrival || replacedArrivalKeyRef.current === location.key) {
            return;
        }
        replacedArrivalKeyRef.current = location.key;
        void navigate(
            { pathname: location.pathname, search: location.search, hash: location.hash },
            { replace: true, state: null },
        );
    }, [
        isNewGroupArrival,
        location.hash,
        location.key,
        location.pathname,
        location.search,
        navigate,
    ]);

    // The opened group is the expense editor's default; a group the user may not read is not.
    useEffect(() => {
        if (groupId && routeGroup) {
            setLastGroupId(groupId);
        } else if (
            groupId &&
            detail.isDenied &&
            useUiPrefsStore.getState().lastGroupId === groupId
        ) {
            setLastGroupId(null);
        }
    }, [detail.isDenied, groupId, routeGroup, setLastGroupId]);

    // A missing id or a denied (403/404) detail shows this group state, not the route's
    // errorElement (spec 04 §2.5): it keeps the group copy and the way out of #926, and the list
    // drops a denied group.
    if (!groupId || detail.isDenied) {
        return <GroupNotFound />;
    }

    if (!routeGroup) {
        // The first read of an unlisted group: the cover skeleton in the loaded layout's place.
        if (isGroupDataLoading) {
            return (
                <GroupPageLayout
                    side={<GroupsCardsSkeleton />}
                    isCoverLoading
                    isDesktop={isDesktop}
                    pane={<GroupPane isLoading />}
                >
                    {/* From `lg` the loaded page's panes: the expenses and pane placeholders. */}
                    {isDesktop ? (
                        <Box mt="4">
                            <ActivityFeedSkeleton isShowSummary />
                        </Box>
                    ) : null}
                </GroupPageLayout>
            );
        }

        // Nothing to show and the first read did not end: never "not found" (states.md).
        return (
            <GroupPageLayout isDesktop={isDesktop}>
                {detail.isPaused ? (
                    // The read resumes by itself on reconnect, so no Retry.
                    <EmptyStatePreset name="offline" />
                ) : (
                    <EmptyStatePreset
                        name="loadError"
                        title={t('group:page.loadErrorTitle')}
                        description={t('group:page.loadErrorDescription')}
                        onRetry={detail.retry}
                    />
                )}
            </GroupPageLayout>
        );
    }

    // Once the first detail read is no longer loading, the shown group (its detail, or the listed
    // group when that read failed or waits offline) and the activity it carries are known; the
    // activity's first page is the one the group embeds. With fewer than two members:
    // - DSH-017: no expense or settlement yet, the next step replaces the balance and the tabs;
    // - DSH-019: with a history, the ordinary page with the only-member notice over the expenses.
    // While the detail loads the page stays as for any group, so a group of two or more never
    // shows either, even briefly.
    const isOneMember = !isGroupDataLoading && !isGroupExpenseTarget(routeGroup);
    const hasHistory = hasLedgerActivity(activity.items, activity.hasMore);
    const isNextStep = isOneMember && !hasHistory;
    const isOnlyMemberWithHistory = isOneMember && hasHistory;
    // #1180: the Get started guide inside the group, from the members and the history it has.
    const guideProgress = isGroupDataLoading
        ? null
        : getStartedProgress({
              hasGroup: true,
              memberCount: routeGroup.members.length,
              hasExpenses: hasHistory,
          });
    const isFirstExpenseStep = guideProgress === 2;
    const joinedMember = joinedMemberOf(routeGroup, selfId);
    const onlyOtherMember = onlyOtherMemberOf(routeGroup, selfId);
    const isGuideArmed = guide?.groupId === routeGroup.id;
    const isOwnNewExpense =
        isGuideArmed &&
        lastCreated !== null &&
        lastCreated.groupId === routeGroup.id &&
        lastCreated.seq > guide.baselineSeq;

    if (guideProgress !== null && !isGuideArmed) {
        setGuide({ groupId: routeGroup.id, baselineSeq: lastCreated?.seq ?? 0 });
    } else if (guideProgress === null && hasHistory && isGuideArmed) {
        if (isOwnNewExpense) {
            // The first expense, saved by the user to this group while it showed the guide: Done.
            setGuide(null);
            setIsDoneOpen(true);
        } else if (pendingCreateGroupId !== routeGroup.id) {
            // Someone else's first expense (or a refetch of an older one): no Done, now or later.
            setGuide(null);
        }
        // Else the user's create is still in flight: wait for its answer.
    }

    return (
        <GroupPageLayout
            side={
                <>
                    {isNextStep ? null : (
                        <GroupSummary group={routeGroup} isLoading={isGroupDataLoading} />
                    )}
                    <GroupsCards
                        groups={groups}
                        label={t('dashboard:groups.otherTitle')}
                        selectedGroupId={routeGroup.id}
                    />
                </>
            }
            isCoverLoading={isGroupDataLoading}
            group={routeGroup}
            isOneMember={isNextStep}
            isDesktop={isDesktop}
            titleFocusLatch={titleFocusLatch}
            pane={
                isNextStep ? (
                    // DSH-017 from `lg`: the waiting group's Invite people card.
                    <GroupInviteRail group={routeGroup} />
                ) : (
                    <GroupPane
                        group={routeGroup}
                        isLoading={isGroupDataLoading}
                        onAddPeople={openAddPeople}
                        canAddExpense={canAddExpense}
                    />
                )
            }
            onInvite={openInvite}
            onAddPeople={isDesktop ? openAddPeople : undefined}
        >
            {isNextStep ? (
                <GroupNextStep
                    group={routeGroup}
                    isDesktop={isDesktop}
                    hasInviteRail={false}
                    onInvite={openInvite}
                    onRefresh={() => Promise.all([detail.refresh(), activity.refresh()])}
                    hasRefreshError={detail.hasRefreshError}
                />
            ) : (
                <>
                    {isFirstExpenseStep ? (
                        <GroupFirstExpense
                            group={routeGroup}
                            joinedMember={joinedMember}
                            canAddExpense={canAddExpense}
                        />
                    ) : null}
                    <Box display={{ initial: 'block', sm: 'none' }} mb="4">
                        <GroupSummary
                            group={routeGroup}
                            isLoading={isGroupDataLoading}
                            variant="header"
                        />
                    </Box>

                    <GroupTabsContent
                        group={routeGroup}
                        isGroupDataLoading={isGroupDataLoading}
                        activity={activity}
                        onRefresh={() => Promise.all([detail.refresh(), activity.refresh()])}
                        hasRefreshError={detail.hasRefreshError || activity.hasRefreshError}
                        isOnlyMember={isOnlyMemberWithHistory}
                        isDesktop={isDesktop}
                    />
                    {isFirstExpenseStep && canAddExpense ? <GroupFirstExpenseBar /> : null}
                </>
            )}
            <GroupInviteSheet
                group={routeGroup}
                open={inviteMode !== null}
                onOpenChange={open => {
                    if (!open) {
                        setInviteMode(null);
                    }
                }}
                onSkip={inviteMode === 'new-group' ? () => setInviteMode(null) : undefined}
            />
            {isDesktop ? (
                <GroupAddPeopleSheet
                    group={routeGroup}
                    open={isAddPeopleOpen}
                    onOpenChange={setIsAddPeopleOpen}
                    onInvite={openInvite}
                />
            ) : null}
            <GroupDoneSheet
                open={isDoneOpen}
                onOpenChange={setIsDoneOpen}
                memberName={onlyOtherMember?.displayName ?? null}
            />
        </GroupPageLayout>
    );
};

export { GroupPage };
