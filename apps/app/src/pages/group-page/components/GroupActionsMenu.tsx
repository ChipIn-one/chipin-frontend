import { useState } from 'react';
import { EllipsisIcon, LogOutIcon, PencilIcon, Trash2Icon, UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import type { Group } from 'entities/groups';
import { useRequiresOnline } from 'hooks/useRequiresOnline';

import { IconButton, type IconButtonVariant } from 'basics/buttons';
import { Menu, type MenuItem } from 'basics/overlays';
import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';
import { LeaveGroupAlertDialog } from 'components/modals/leave-group-alert-dialog';
import { RemoveGroupAlertDialog } from 'components/modals/remove-group-alert-dialog';

import { GroupInviteSheet } from './GroupInviteSheet';

interface Props {
    group: Group;
    /** ghost on the page surface, on-media on the cover (GRP-018). */
    variant?: IconButtonVariant;
    /** Invite people as an item; off where an Invite button sits next to the menu (GRP-018). */
    hasInvite?: boolean;
}

/**
 * The desktop group header's one overflow button (#1098, Flow-Group-Desktop): Invite people (the
 * InviteSheet, #1036), Edit group, Leave group and, for the owner, Delete group. The online-only
 * items are disabled offline and say why (KB NET-006). The DS `Menu` runs an item's action once the menu has closed and the
 * focus is back on its trigger, so each dialog (controlled: the item is not its trigger) returns
 * the focus to the More button when it closes.
 */
const GroupActionsMenu = ({ group, variant = 'ghost', hasInvite = true }: Props) => {
    const { t } = useTranslation(['group', 'common']);
    const [isInviteOpened, setIsInviteOpened] = useState(false);
    const [isEditOpened, setIsEditOpened] = useState(false);
    const [isLeaveOpened, setIsLeaveOpened] = useState(false);
    const [isDeleteOpened, setIsDeleteOpened] = useState(false);
    // §2.9: menu items, so the flags are read here instead of an `<OnlineOnly>` wrapper.
    const isEditBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupUpdate);
    const isLeaveBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupLeave);
    const isDeleteBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupDelete);
    const onlineRequired = t('common:outbox.onlineRequired');
    const isGroupOwner = group.role === 'OWNER';

    const deleteItem: MenuItem = {
        value: 'delete',
        label: t('group:removeModal.title'),
        icon: <Trash2Icon size={16} />,
        tone: 'danger',
        isDisabled: isDeleteBlocked,
        hint: isDeleteBlocked ? onlineRequired : undefined,
        onSelect: () => setIsDeleteOpened(true),
    };
    const inviteItem: MenuItem = {
        value: 'invite',
        label: t('common:buttons.invitePeople'),
        icon: <UserPlusIcon size={16} />,
        onSelect: () => setIsInviteOpened(true),
    };
    const items: MenuItem[] = [
        ...(hasInvite ? [inviteItem] : []),
        {
            value: 'edit',
            label: t('group:modal.titleEdit'),
            icon: <PencilIcon size={16} />,
            isDisabled: isEditBlocked,
            hint: isEditBlocked ? onlineRequired : undefined,
            onSelect: () => setIsEditOpened(true),
        },
        {
            value: 'leave',
            label: t('common:buttons.leaveGroup'),
            icon: <LogOutIcon size={16} />,
            tone: 'danger',
            separatorBefore: true,
            isDisabled: isLeaveBlocked,
            hint: isLeaveBlocked ? onlineRequired : undefined,
            onSelect: () => setIsLeaveOpened(true),
        },
        ...(isGroupOwner ? [deleteItem] : []),
    ];

    return (
        <>
            <Menu
                title={group.name}
                items={items}
                align="end"
                trigger={
                    <IconButton variant={variant} aria-label={t('group:page.moreActions')}>
                        <EllipsisIcon />
                    </IconButton>
                }
            />
            {hasInvite ? (
                <GroupInviteSheet
                    group={group}
                    open={isInviteOpened}
                    onOpenChange={setIsInviteOpened}
                />
            ) : null}
            <CreateUpdateGroupModal
                type="update"
                group={group}
                isOpened={isEditOpened}
                onOpenChange={setIsEditOpened}
            />
            <LeaveGroupAlertDialog
                group={group}
                isOpened={isLeaveOpened}
                onOpenChange={setIsLeaveOpened}
            />
            {isGroupOwner ? (
                <RemoveGroupAlertDialog
                    group={group}
                    isOpened={isDeleteOpened}
                    onOpenChange={setIsDeleteOpened}
                />
            ) : null}
        </>
    );
};

export { GroupActionsMenu };
