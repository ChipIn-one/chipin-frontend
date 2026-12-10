import { type ReactNode, useEffect, useRef, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Button, Flex, Separator } from '@radix-ui/themes';
import { ChevronRightIcon, LogOutIcon, Trash2Icon, UserMinusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import type { Group } from 'entities/groups';
import { useSelfUser } from 'hooks/useSelfUser';

import { IconButton } from 'basics/buttons';
import { List, ListRow, ListSection, ListSections, SectionHeader } from 'basics/list';
import { MemberRow } from 'components/list-rows';
import { KickGroupMemberAlertDialog } from 'components/modals/kick-group-member-alert-dialog';
import { LeaveGroupAlertDialog } from 'components/modals/leave-group-alert-dialog';
import { RemoveGroupAlertDialog } from 'components/modals/remove-group-alert-dialog';
import { OnlineOnly } from 'components/online-only';

import { GroupAddPeopleSheet } from './GroupAddPeopleSheet';
import { GroupInviteSheet } from './GroupInviteSheet';
import { GroupSimplifyDebtsRow } from './GroupSimplifyDebtsRow';

import styles from './GroupSettingsTab.module.css';

interface Props {
    group: Group;
}

/** How long a member just added reads "Added just now" (#1101 board 4 c). */
const ADDED_NOW_MS = 5 * 60 * 1000;

/**
 * Below `lg`: Add people, the members (the owner can kick), Simplify debts, then Leave and Delete.
 * From `lg` the Settings tab is the desktop form (`GroupSettingsForm`, GRP-066).
 */
const GroupSettingsTab = ({ group }: Props) => {
    const { t } = useTranslation(['group', 'common', 'toasts']);
    const user = useSelfUser();
    const isUserOwner = user?.id === group.creator.id;
    const isGroupOwner = group.role === 'OWNER';
    const [isInviteOpen, setIsInviteOpen] = useState(false);
    const [isAddPeopleOpen, setIsAddPeopleOpen] = useState(false);
    // #1101 board 4 c: the people this tab just added read "Added just now" for 5 minutes.
    const [addedIds, setAddedIds] = useState<readonly string[]>([]);
    // One timer per member: adding them again restarts it.
    const addedTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

    useEffect(() => {
        const timers = addedTimers.current;

        return () => {
            timers.forEach(clearTimeout);
            timers.clear();
        };
    }, []);

    const markAdded = (ids: readonly string[]) => {
        setAddedIds(previous => [...previous, ...ids.filter(id => !previous.includes(id))]);
        ids.forEach(id => {
            clearTimeout(addedTimers.current.get(id));
            addedTimers.current.set(
                id,
                setTimeout(() => {
                    addedTimers.current.delete(id);
                    setAddedIds(previous => previous.filter(added => added !== id));
                }, ADDED_NOW_MS),
            );
        });
    };

    return (
        <Flex direction="column" gap="5">
            <ListSections>
                {/* ── Add people (GRP-063, #363 board 2 a): one row; its sheet picks friends and
                    has Invite with a link, which opens the InviteSheet (#1036, DSH-025). ── */}
                <ListSection>
                    <List>
                        <ListRow
                            as="button"
                            title={
                                <span className={styles.accentTitle}>
                                    {t('group:addPeople.row')}
                                </span>
                            }
                            trailing={<ChevronRightIcon size={16} aria-hidden />}
                            onClick={() => setIsAddPeopleOpen(true)}
                        />
                    </List>
                    <GroupAddPeopleSheet
                        group={group}
                        open={isAddPeopleOpen}
                        onOpenChange={setIsAddPeopleOpen}
                        onInvite={() => setIsInviteOpen(true)}
                        onAdded={markAdded}
                    />
                    <GroupInviteSheet
                        group={group}
                        open={isInviteOpen}
                        onOpenChange={setIsInviteOpen}
                    />
                </ListSection>

                {/* ── Members (#1101 board 2 a, 4 c): the count as the header; "You" or "Added just
                    now" under a name, never the email (the join date is not in the API). ── */}
                <ListSection>
                    <SectionHeader
                        title={t('group:page.settings.membersCount', {
                            count: group.members.length,
                        })}
                    />
                    <List dividerInset="leading">
                        {group.members.map(member => {
                            const isCurrentUser = member.user.id === user?.id;
                            let description: ReactNode;

                            if (isCurrentUser) {
                                description = t('group:page.membersTab.you');
                            } else if (addedIds.includes(member.user.id)) {
                                description = (
                                    <span className={styles.addedNow}>
                                        {t('group:page.settings.addedNow')}
                                    </span>
                                );
                            }

                            return (
                                <MemberRow
                                    key={member.user.id}
                                    user={member.user}
                                    isOwner={member.user.id === group.creator.id}
                                    description={description}
                                    trailing={
                                        isUserOwner && !isCurrentUser ? (
                                            <KickGroupMemberAlertDialog
                                                groupId={group.id}
                                                member={member.user}
                                            >
                                                <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupKick}>
                                                    <IconButton
                                                        aria-label={t(
                                                            'group:page.settings.kickMemberLabel',
                                                            { name: member.user.displayName },
                                                        )}
                                                    >
                                                        <UserMinusIcon />
                                                    </IconButton>
                                                </OnlineOnly>
                                            </KickGroupMemberAlertDialog>
                                        ) : undefined
                                    }
                                />
                            );
                        })}
                    </List>
                </ListSection>

                {/* ── SETTINGS section ── */}
                <ListSection>
                    <SectionHeader title={t('group:page.settings.settingsSection')} />
                    <List>
                        <GroupSimplifyDebtsRow group={group} />
                    </List>
                </ListSection>
            </ListSections>

            {/* ── Danger actions ── */}
            {
                <Flex direction="column" gap="1">
                    <Separator size="4" mb="1" />

                    <LeaveGroupAlertDialog group={group}>
                        <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupLeave} isFullWidth>
                            <Box width="100%" asChild>
                                <Button variant="ghost" color={PROP_COLOR.danger} size="3">
                                    <LogOutIcon size={16} />
                                    {t('common:buttons.leaveGroup')}
                                </Button>
                            </Box>
                        </OnlineOnly>
                    </LeaveGroupAlertDialog>

                    {isGroupOwner && (
                        <>
                            <Separator size="4" my="1" />

                            <RemoveGroupAlertDialog group={group}>
                                <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupDelete} isFullWidth>
                                    <Box width="100%" asChild>
                                        <Button variant="ghost" color={PROP_COLOR.danger} size="3">
                                            <Trash2Icon size={16} />
                                            {t('common:buttons.removeGroup')}
                                        </Button>
                                    </Box>
                                </OnlineOnly>
                            </RemoveGroupAlertDialog>
                        </>
                    )}
                </Flex>
            }
        </Flex>
    );
};

export { GroupSettingsTab };
