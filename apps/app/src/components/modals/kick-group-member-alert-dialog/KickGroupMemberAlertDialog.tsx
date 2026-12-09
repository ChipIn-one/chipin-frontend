import { type ReactNode, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { UserMinusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GroupUser } from 'api/chipin.types';
import { toast } from 'helpers/toast';
import { toastGroupWriteError, useKickGroupMember } from 'hooks/useGroupMutations';

import { Banner } from 'basics/banner';

import { BaseAlertDialog } from '../base-alert-dialog';

interface Props {
    /** The trigger; omitted when the dialog is controlled (opened from a menu item). */
    children?: ReactNode;
    groupId: string;
    member: GroupUser;
    /** Controlled open state (GRP-064: the pane's member menu opens it). */
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

const KickGroupMemberAlertDialog = ({
    children,
    groupId,
    member,
    isOpened: isOpenedProp,
    onOpenChange,
}: Props) => {
    const { t } = useTranslation(['common', 'group', 'toasts']);
    const { kickGroupMember, isPending: isKickingMember } = useKickGroupMember();
    const [isOpenedInternal, setIsOpenedInternal] = useState(false);
    const isOpened = isOpenedProp ?? isOpenedInternal;
    const setIsOpened = (isOpen: boolean) => {
        setIsOpenedInternal(isOpen);
        onOpenChange?.(isOpen);
    };

    const onKickGroupMember = () => {
        return kickGroupMember({ groupId, userId: member.id })
            .then(() => {
                toast.success(
                    t('toasts:group.kicked', {
                        name: member.displayName,
                    }),
                );
            })
            .catch(error => {
                toastGroupWriteError(error, t('toasts:common.requestFailed'));
                return Promise.reject(error);
            });
    };

    return (
        <BaseAlertDialog
            icon={<UserMinusIcon />}
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            triggerElement={children}
            title={t('group:kickModal.title')}
            description={t('group:kickModal.confirm', { name: member.displayName })}
            actionLabel={t('common:buttons.kickMember')}
            actionColor={PROP_COLOR.danger}
            isActionLoading={isKickingMember}
            onAction={onKickGroupMember}
            content={
                <Banner variant="warning" role="none">
                    {t('group:kickModal.transferExpensesWarning')}
                </Banner>
            }
        />
    );
};

export { KickGroupMemberAlertDialog };
