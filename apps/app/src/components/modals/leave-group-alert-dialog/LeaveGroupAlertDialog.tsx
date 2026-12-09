import { type ReactNode, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex } from '@radix-ui/themes';
import { LogOutIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { ROUTES } from 'constants/routes';
import type { Group } from 'entities/groups';
import { toast } from 'helpers/toast';
import { toastGroupWriteError, useLeaveGroup } from 'hooks/useGroupMutations';
import { useSelfUser } from 'hooks/useSelfUser';

import { Avatar } from 'basics/avatar';
import { Banner } from 'basics/banner';
import { Select, type SelectItem } from 'basics/Select';

import { BaseAlertDialog } from '../base-alert-dialog';
import { GroupExitBlockedContent } from '../group-exit-blocked/GroupExitBlockedContent';
import { useGroupExitBlock } from '../group-exit-blocked/useGroupExitBlock';

const LEAVE_SCOPE = { kind: 'leave' } as const;

interface Props {
    /** The trigger; omitted when the dialog is controlled (opened from a menu item). */
    children?: ReactNode;
    group: Group;
    /** Controlled open state (#1098: the group actions menu opens it). */
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

const LeaveGroupAlertDialog = ({
    children,
    group,
    isOpened: isOpenedProp,
    onOpenChange: onOpenChangeProp,
}: Props) => {
    const { t } = useTranslation(['common', 'group', 'toasts']);
    const navigate = useNavigate();
    const { leaveGroup, isPending: isLeavingGroup } = useLeaveGroup();
    const user = useSelfUser();
    const [isOpenedInternal, setIsOpenedInternal] = useState(false);
    const isOpened = isOpenedProp ?? isOpenedInternal;
    const [newOwnerId, setNewOwnerId] = useState('');
    // #1076 (KB BAL-036): debts with users who are not known users block leaving.
    const block = useGroupExitBlock(group, LEAVE_SCOPE, isOpened);
    const isBlocked = block.status === 'blocked';
    const isOwner = Boolean(user && group.creator.id === user.id);
    const ownerItems: SelectItem[] = [];
    const membersById = new Map<string, Group['members'][number]>();

    for (const member of group.members) {
        if (member.user.id === user?.id) {
            continue;
        }

        membersById.set(member.user.id, member);
        ownerItems.push({
            value: member.user.id,
            label: member.user.displayName,
        });
    }

    const mustTransfer = isOwner && ownerItems.length > 0;
    const canConfirm =
        block.status !== 'checking' && !isBlocked && (!mustTransfer || Boolean(newOwnerId));

    const onLeaveGroup = () => {
        return leaveGroup({
            groupId: group.id,
            ...(mustTransfer && { newOwnerId }),
        })
            .then(() => {
                toast.success(
                    t('toasts:group.left', {
                        name: group.name,
                    }),
                );
                void navigate(ROUTES.DASHBOARD, { replace: true });
            })
            .catch(error => {
                if (!block.handleRejection(error)) {
                    toastGroupWriteError(error, t('toasts:common.requestFailed'));
                }
                return Promise.reject(error);
            });
    };

    const onOpenChange = (isOpen: boolean) => {
        setIsOpenedInternal(isOpen);
        onOpenChangeProp?.(isOpen);

        if (!isOpen) {
            setNewOwnerId('');
        }
    };

    let description = t('group:leaveModal.confirm');

    if (isBlocked) {
        description = t('group:exitBlocked.leaveBody');
    } else if (block.status === 'checking') {
        description = t('group:exitBlocked.checking');
    }

    const ownerPicker = (
        <Flex direction="column" gap="4">
            <Banner variant="warning" role="none">
                {t('group:leaveModal.ownerWarning')}
            </Banner>

            <Select
                items={ownerItems}
                size="3"
                value={newOwnerId}
                onChange={setNewOwnerId}
                placeholder={t('group:leaveModal.newOwnerPlaceholder')}
                renderItem={item => {
                    const member = membersById.get(item.value);

                    if (!member) {
                        return item.label;
                    }

                    return (
                        <Flex align="center" gap="2">
                            <Avatar
                                name={member.user.displayName}
                                src={member.user.picture}
                                seed={member.user.id}
                                size={24}
                                decorative
                            />
                            {member.user.displayName}
                        </Flex>
                    );
                }}
                renderValue={item => {
                    const member = item ? membersById.get(item.value) : undefined;

                    if (!member) {
                        return undefined;
                    }

                    return (
                        <Flex align="center" gap="2">
                            <Avatar
                                name={member.user.displayName}
                                src={member.user.picture}
                                seed={member.user.id}
                                size={24}
                                decorative
                            />
                            {member.user.displayName}
                        </Flex>
                    );
                }}
            />
        </Flex>
    );

    return (
        <BaseAlertDialog
            icon={<LogOutIcon />}
            tileTone={isBlocked ? 'warning' : undefined}
            isOpened={isOpened}
            setIsOpened={onOpenChange}
            triggerElement={children}
            title={isBlocked ? t('group:exitBlocked.leaveTitle') : t('common:buttons.leaveGroup')}
            description={description}
            actionLabel={t('common:buttons.leaveGroup')}
            actionColor={PROP_COLOR.danger}
            cancelLabel={isBlocked ? t('common:buttons.close') : undefined}
            isActionDisabled={!canConfirm}
            isActionLoading={isLeavingGroup}
            onAction={onLeaveGroup}
            content={
                isBlocked || block.status === 'unblocked' || mustTransfer ? (
                    <Flex direction="column" gap="4">
                        <GroupExitBlockedContent kind="leave" group={group} block={block} />
                        {mustTransfer && !isBlocked ? ownerPicker : null}
                    </Flex>
                ) : undefined
            }
        />
    );
};

export { LeaveGroupAlertDialog };
