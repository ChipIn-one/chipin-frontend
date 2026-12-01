import { type ReactNode, useEffect, useRef } from 'react';
import { Box, Container, Flex, Grid } from '@radix-ui/themes';
import { PencilIcon, RefreshCwIcon, WifiOffIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { ROUTES } from 'constants/routes';
import type { Group } from 'entities/groups';
import { useGroupActivity, useGroupDetail } from 'hooks/useGroupDetail';
import { useGroups } from 'hooks/useGroupsList';
import { useUiPrefsStore } from 'store/ui-prefs';

import { Button, IconButton } from 'basics/buttons';
import { EmptyState } from 'basics/empty-states';
import { TopBar } from 'basics/top-bar';
import { GroupsCards } from 'components/GroupsCards';
import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';
import { OnlineOnly } from 'components/online-only';
import { GroupsCardsSkeleton } from 'components/skeletons';

import { GroupCoverSection, GroupNotFound, GroupSummary, GroupTabsContent } from './components';

import styles from './GroupPage.module.css';

interface GroupPageLayoutProps {
    /** Column 3 on sm+ (hidden below sm). */
    side?: ReactNode;
    cover: ReactNode;
    isCoverLoading?: boolean;
    /** The group, once known: the collapsed bar title and the edit action. */
    group?: Group;
    /** The main column under the cover. */
    children?: ReactNode;
}

/** The edit action of the cover TopBar: an on-media icon button, online only. */
const EditGroupAction = ({ group }: { group: Group }) => {
    const { t } = useTranslation('group');

    return (
        <CreateUpdateGroupModal type="update" group={group}>
            <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupUpdate}>
                <IconButton variant="on-media" aria-label={t('modal.titleEdit')}>
                    <PencilIcon />
                </IconButton>
            </OnlineOnly>
        </CreateUpdateGroupModal>
    );
};

// The page grid: the cover under its TopBar and the main column, and on sm+ a side column.
const GroupPageLayout = ({
    side,
    cover,
    isCoverLoading = false,
    group,
    children,
}: GroupPageLayoutProps) => {
    const coverRef = useRef<HTMLDivElement>(null);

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

                <Box gridColumn={{ initial: 'span 3', sm: '1 / span 2' }} gridRow={{ sm: '1' }}>
                    {/* A pushed page: back is always shown (an installed iOS PWA has no edge swipe). */}
                    <TopBar
                        variant="on-cover"
                        title={group?.name ?? ''}
                        backTo={ROUTES.DASHBOARD}
                        actions={group ? <EditGroupAction group={group} /> : null}
                        collapseTargetRef={coverRef}
                    />
                    <Box
                        ref={coverRef}
                        className={styles.cover}
                        mb={{ initial: '4', sm: '6' }}
                        aria-busy={isCoverLoading}
                    >
                        {cover}
                    </Box>

                    {children}
                </Box>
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

    // TODO(04): the route's errorElement (spec 04 §2.5) once the data router lands; until then
    // a missing id or a denied (403/404) detail shows this state, and the list drops a denied group.
    if (!groupId || detail.isDenied) {
        return <GroupNotFound />;
    }

    if (!routeGroup) {
        // The first read of an unlisted group: the cover skeleton in the loaded layout's place.
        if (isGroupDataLoading) {
            return (
                <GroupPageLayout
                    side={<GroupsCardsSkeleton label={t('dashboard:groups.otherTitle')} />}
                    cover={<GroupCoverSection group={null} isLoading />}
                    isCoverLoading
                />
            );
        }

        // Nothing to show and the first read did not end: never "not found" (states.md).
        return (
            <GroupPageLayout cover={<GroupCoverSection group={null} isLoading />}>
                {detail.isPaused ? (
                    // The read resumes by itself on reconnect, so no Retry.
                    <EmptyState
                        icon={<WifiOffIcon size={20} />}
                        title={t('errors:network.offline')}
                    />
                ) : (
                    <EmptyState
                        icon={<RefreshCwIcon size={20} />}
                        title={t('group:page.loadErrorTitle')}
                        description={t('group:page.loadErrorDescription')}
                        action={
                            <Button
                                variant="secondary"
                                size="sm"
                                leadingIcon={<RefreshCwIcon />}
                                onClick={detail.retry}
                            >
                                {t('activity:retryAction')}
                            </Button>
                        }
                    />
                )}
            </GroupPageLayout>
        );
    }

    return (
        <GroupPageLayout
            side={
                <>
                    <GroupSummary group={routeGroup} isLoading={isGroupDataLoading} />
                    <GroupsCards
                        groups={groups}
                        label={t('dashboard:groups.otherTitle')}
                        selectedGroupId={routeGroup.id}
                    />
                </>
            }
            cover={<GroupCoverSection group={routeGroup} isLoading={isGroupDataLoading} />}
            isCoverLoading={isGroupDataLoading}
            group={routeGroup}
        >
            <Box display={{ initial: 'block', sm: 'none' }} mb="4">
                <GroupSummary group={routeGroup} isLoading={isGroupDataLoading} variant="header" />
            </Box>

            <GroupTabsContent
                group={routeGroup}
                isGroupDataLoading={isGroupDataLoading}
                activity={activity}
                onRefresh={() => Promise.all([detail.refresh(), activity.refresh()])}
            />
        </GroupPageLayout>
    );
};

export { GroupPage };
