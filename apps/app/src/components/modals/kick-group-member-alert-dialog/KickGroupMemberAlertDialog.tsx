import { type ReactNode, useMemo, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { UserMinusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GroupUser } from 'api/chipin.types';
import type { Group } from 'entities/groups';
import { toast } from 'helpers/toast';
import { toastGroupWriteError, useKickGroupMember } from 'hooks/useGroupMutations';

import { Banner } from 'basics/banner';

import { BaseAlertDialog } from '../base-alert-dialog';
import { GroupExitBlockedContent } from '../group-exit-blocked/GroupExitBlockedContent';
import { useGroupExitBlock } from '../group-exit-blocked/useGroupExitBlock';

interface Props {
    /** The trigger; omitted when the dialog is controlled (opened from a menu item). */
    children?: ReactNode;
    group: Group;
    member: GroupUser;
    /** Controlled open state (GRP-064: the pane's member menu opens it). */
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

const KickGroupMemberAlertDialog = ({
    children,
    group,
    member,
    isOpened: isOpenedProp,
    onOpenChange,
}: Props) => {
    const { t } = useTranslation(['common', 'group', 'toasts']);
    const { kickGroupMember, isPending: isKickingMember } = useKickGroupMember();
    const [isOpenedInternal, setIsOpenedInternal] = useState(false);
    const isOpened = isOpenedProp ?? isOpenedInternal;
    // #1076 (KB BAL-036): the member's debts with users who are not their known users block it.
    const scope = useMemo(() => ({ kind: 'kick' as const, memberId: member.id }), [member.id]);
    const block = useGroupExitBlock(group, scope, isOpened);
    const isBlocked = block.status === 'blocked';
    const setIsOpened = (isOpen: boolean) => {
        setIsOpenedInternal(isOpen);
        onOpenChange?.(isOpen);
    };

    const onKickGroupMember = () => {
        return kickGroupMember({ groupId: group.id, userId: member.id })
            .then(() => {
                toast.success(
                    t('toasts:group.kicked', {
                        name: member.displayName,
                    }),
                );
            })
            .catch(error => {
                if (!block.handleRejection(error)) {
                    toastGroupWriteError(error, t('toasts:common.requestFailed'));
                }
                return Promise.reject(error);
            });
    };

    let description = t('group:kickModal.confirm', { name: member.displayName });

    if (isBlocked) {
        description = t('group:exitBlocked.kickBody', { name: member.displayName });
    } else if (block.status === 'checking') {
        description = t('group:exitBlocked.checking');
    }

    return (
        <BaseAlertDialog
            icon={<UserMinusIcon />}
            tileTone={isBlocked ? 'warning' : undefined}
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            triggerElement={children}
            title={
                isBlocked
                    ? t('group:exitBlocked.kickTitle', { name: member.displayName })
                    : t('group:kickModal.title')
            }
            description={description}
            actionLabel={t('common:buttons.kickMember')}
            actionColor={PROP_COLOR.danger}
            cancelLabel={isBlocked ? t('common:buttons.close') : undefined}
            isActionDisabled={isBlocked || block.status === 'checking'}
            isActionLoading={isKickingMember}
            onAction={onKickGroupMember}
            content={
                isBlocked || block.status === 'unblocked' ? (
                    <GroupExitBlockedContent kind="kick" group={group} block={block} />
                ) : (
                    <Banner variant="warning" role="none">
                        {t('group:kickModal.transferExpensesWarning')}
                    </Banner>
                )
            }
        />
    );
};

export { KickGroupMemberAlertDialog };
