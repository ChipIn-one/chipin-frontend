import { useState } from 'react';
import { ArrowLeftRightIcon, EllipsisIcon, PlusIcon, UserMinusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GroupUser } from 'api/chipin.types';
import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import type { Group } from 'entities/groups';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { IconButton } from 'basics/buttons';
import { Menu, type MenuItem } from 'basics/overlays';
import { KickGroupMemberAlertDialog } from 'components/modals/kick-group-member-alert-dialog';
import { SettleUpModal } from 'components/modals/settle-up-modal';

interface Props {
    group: Group;
    /** The member of the row (never the viewer). */
    member: GroupUser;
    /** There is a debt between the viewer and the member: Settle up is an item. */
    hasDebt: boolean;
    /** The group is an expense target (EXP-060): Add expense is an item. */
    canAddExpense: boolean;
    /** The viewer owns the group: Remove from group is an item. */
    canRemove: boolean;
}

/**
 * GRP-064, the trailing More of a member's row in the pane's Members card (the DS `Menu`: a
 * popover from `sm`, an action sheet on a phone). Settle up (a debt with the member) opens the
 * group settle-up flow on that member's debt, Add expense opens the editor for this group with the
 * split preselected to the viewer and the member (paid by the viewer, every other member listed
 * unselected), and
 * Remove from group (the owner) asks the same confirmation as the Settings tab's kick. Without
 * an item there is no button. Each dialog is controlled: the menu runs an item once the focus is
 * back on its trigger, so the dialog returns the focus there when it closes.
 */
const GroupMemberMenu = ({ group, member, hasDebt, canAddExpense, canRemove }: Props) => {
    const { t } = useTranslation(['group', 'common']);
    const [isSettleUpOpened, setIsSettleUpOpened] = useState(false);
    const [isRemoveOpened, setIsRemoveOpened] = useState(false);
    const openExpenseModal = useExpenseModalStore(state => state.open);
    // §2.9: menu items, so the flags are read here instead of an `<OnlineOnly>` wrapper.
    const isSettleUpBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.settleUp);
    const isRemoveBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupKick);
    const onlineRequired = t('common:outbox.onlineRequired');

    const items: MenuItem[] = [
        ...(hasDebt
            ? [
                  {
                      value: 'settle-up',
                      label: t('common:buttons.settleUp'),
                      icon: <ArrowLeftRightIcon size={16} />,
                      isDisabled: isSettleUpBlocked,
                      hint: isSettleUpBlocked ? onlineRequired : undefined,
                      onSelect: () => setIsSettleUpOpened(true),
                  },
              ]
            : []),
        ...(canAddExpense
            ? [
                  {
                      value: 'add-expense',
                      label: t('common:buttons.addExpense'),
                      icon: <PlusIcon size={16} />,
                      onSelect: () => openExpenseModal({ participantIds: [member.id] }),
                  },
              ]
            : []),
        ...(canRemove
            ? [
                  {
                      value: 'remove',
                      label: t('group:page.pane.removeMember'),
                      icon: <UserMinusIcon size={16} />,
                      tone: 'danger' as const,
                      separatorBefore: true,
                      isDisabled: isRemoveBlocked,
                      hint: isRemoveBlocked ? onlineRequired : undefined,
                      onSelect: () => setIsRemoveOpened(true),
                  },
              ]
            : []),
    ];

    if (items.length === 0 && !isSettleUpOpened) {
        return null;
    }

    return (
        <>
            {items.length > 0 ? (
                <Menu
                    title={member.displayName}
                    items={items}
                    align="end"
                    trigger={
                        <IconButton
                            variant="ghost"
                            aria-label={t('group:page.pane.memberMore', {
                                name: member.displayName,
                            })}
                        >
                            <EllipsisIcon />
                        </IconButton>
                    }
                />
            ) : null}
            {/* An open flow stays mounted while its payment settles the debt. */}
            {hasDebt || isSettleUpOpened ? (
                <SettleUpModal
                    source="group"
                    group={group}
                    memberId={member.id}
                    isOpened={isSettleUpOpened}
                    onOpenChange={setIsSettleUpOpened}
                />
            ) : null}
            {canRemove ? (
                <KickGroupMemberAlertDialog
                    groupId={group.id}
                    member={member}
                    isOpened={isRemoveOpened}
                    onOpenChange={setIsRemoveOpened}
                />
            ) : null}
        </>
    );
};

export { GroupMemberMenu };
