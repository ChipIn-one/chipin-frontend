import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Button, Flex, Separator, Spinner, Text } from '@radix-ui/themes';
import { ChevronRightIcon, LogOutIcon, Trash2Icon, UserMinusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import type { Group } from 'entities/groups';
import { toastGroupWriteError, useUpdateGroup } from 'hooks/useGroupMutations';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useSelfUser } from 'hooks/useSelfUser';

import { IconButton } from 'basics/buttons';
import { List, ListRow, ListSection, ListSections, RowSwitch, SectionHeader } from 'basics/list';
import { MemberRow } from 'components/list-rows';
import { KickGroupMemberAlertDialog } from 'components/modals/kick-group-member-alert-dialog';
import { LeaveGroupAlertDialog } from 'components/modals/leave-group-alert-dialog';
import { RemoveGroupAlertDialog } from 'components/modals/remove-group-alert-dialog';
import { OnlineOnly } from 'components/online-only';

import { GroupAddPeopleSheet } from './GroupAddPeopleSheet';
import { GroupInviteSheet } from './GroupInviteSheet';

import styles from './GroupSettingsTab.module.css';

interface Props {
    group: Group;
    /**
     * Leave and Delete at the bottom (default). The desktop Members tab (#1098) leaves them out:
     * the header's group actions menu has them.
     */
    hasDangerActions?: boolean;
}

/** Add people, the members (the owner can kick), Simplify debts, then Leave and Delete. */
const GroupSettingsTab = ({ group, hasDangerActions = true }: Props) => {
    const { t } = useTranslation(['group', 'common', 'toasts']);
    const user = useSelfUser();
    const { updateGroup, isPending: isGroupUpdatePending } = useUpdateGroup();
    const isUserOwner = user?.id === group.creator.id;
    const isGroupOwner = group.role === 'OWNER';
    const simplifyDebtsValue: unknown = group.simplifyDebts;
    const isSimplifyDebtsSupported = typeof simplifyDebtsValue === 'boolean';
    const isSimplifyDebtsEnabled = isSimplifyDebtsSupported && simplifyDebtsValue;
    const isGroupUpdateBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupUpdate);
    const [isInviteOpen, setIsInviteOpen] = useState(false);
    const [isAddPeopleOpen, setIsAddPeopleOpen] = useState(false);

    const onSimplifyDebtsChange = (nextValue: boolean): void => {
        if (
            !isGroupOwner ||
            !isSimplifyDebtsSupported ||
            isGroupUpdatePending ||
            isGroupUpdateBlocked
        ) {
            return;
        }

        updateGroup({ groupId: group.id, simplifyDebts: nextValue }).catch((error: unknown) => {
            toastGroupWriteError(error, t('toasts:group.updateError'));
        });
    };

    const isSimplifyDebtsDisabled =
        !isGroupOwner || !isSimplifyDebtsSupported || isGroupUpdatePending || isGroupUpdateBlocked;
    let simplifyDebtsNote: string | null = null;

    if (!isSimplifyDebtsSupported) {
        simplifyDebtsNote = t('group:page.settings.simplifyDebtsUnsupported');
    } else if (!isGroupOwner) {
        simplifyDebtsNote = t('group:page.settings.simplifyDebtsOwnerOnly');
    } else if (isGroupUpdateBlocked) {
        // KB NET-006: the disabled switch says why.
        simplifyDebtsNote = t('common:outbox.onlineRequired');
    }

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
                    />
                    <GroupInviteSheet
                        group={group}
                        open={isInviteOpen}
                        onOpenChange={setIsInviteOpen}
                    />
                </ListSection>

                {/* ── MEMBERS section ── */}
                <ListSection>
                    <SectionHeader title={t('group:page.settings.membersSection')} />
                    <List dividerInset="leading">
                        {group.members.map(member => {
                            const isCurrentUser = member.user.id === user?.id;

                            return (
                                <MemberRow
                                    key={member.user.id}
                                    user={member.user}
                                    isOwner={member.user.id === group.creator.id}
                                    isCurrentUser={isCurrentUser}
                                    description={member.user.email}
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
                        <ListRow
                            as="label"
                            titleWeight="regular"
                            title={t('group:page.settings.simplifyDebtsTitle')}
                            description={
                                <Flex as="span" direction="column">
                                    {t('group:page.settings.simplifyDebtsSubtitle')}
                                    {simplifyDebtsNote ? (
                                        <Text
                                            as="span"
                                            size="1"
                                            color={
                                                isSimplifyDebtsSupported
                                                    ? PROP_COLOR.neutral
                                                    : PROP_COLOR.warning
                                            }
                                        >
                                            {simplifyDebtsNote}
                                        </Text>
                                    ) : null}
                                    {isGroupUpdatePending ? (
                                        <Flex as="span" align="center" gap="1" role="status">
                                            <Spinner size="1" aria-hidden="true" />
                                            <Text as="span" size="1">
                                                {t('group:page.settings.simplifyDebtsUpdating')}
                                            </Text>
                                        </Flex>
                                    ) : null}
                                </Flex>
                            }
                            trailing={
                                <RowSwitch
                                    checked={isSimplifyDebtsEnabled}
                                    disabled={isSimplifyDebtsDisabled}
                                    onCheckedChange={onSimplifyDebtsChange}
                                />
                            }
                        />
                    </List>
                </ListSection>
            </ListSections>

            {/* ── Danger actions ── */}
            {hasDangerActions ? (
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
            ) : null}
        </Flex>
    );
};

export { GroupSettingsTab };
