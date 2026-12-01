import { type ReactNode, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { OctagonAlertIcon, Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { ROUTES } from 'constants/routes';
import type { Group } from 'entities/groups';
import { toast } from 'helpers/toast';
import { toastGroupWriteError, useRemoveGroup } from 'hooks/useGroupMutations';

import { Banner } from 'basics/banner';

import { BaseAlertDialog } from '../base-alert-dialog';

interface Props {
    /** The trigger; omitted when the dialog is controlled (opened from a menu item). */
    children?: ReactNode;
    group: Group;
    /** Controlled open state (#1098: the group actions menu opens it). */
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

const RemoveGroupAlertDialog = ({
    children,
    group,
    isOpened: isOpenedProp,
    onOpenChange,
}: Props) => {
    const { t } = useTranslation(['common', 'group', 'toasts']);
    const navigate = useNavigate();
    const { removeGroup, isPending: isRemovingGroup } = useRemoveGroup();
    const [isOpenedInternal, setIsOpenedInternal] = useState(false);
    const isOpened = isOpenedProp ?? isOpenedInternal;
    const setIsOpened = (isOpen: boolean) => {
        setIsOpenedInternal(isOpen);
        onOpenChange?.(isOpen);
    };

    const onRemoveGroup = () => {
        return removeGroup(group.id)
            .then(() => {
                toast.success(
                    t('toasts:group.removed', {
                        name: group.name,
                    }),
                );
                void navigate(ROUTES.DASHBOARD, { replace: true });
            })
            .catch(error => {
                toastGroupWriteError(error, t('toasts:common.requestFailed'));
                return Promise.reject(error);
            });
    };

    return (
        <BaseAlertDialog
            icon={<Trash2Icon />}
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            triggerElement={children}
            title={t('group:removeModal.title')}
            description={t('group:removeModal.confirm')}
            actionLabel={t('common:buttons.delete')}
            actionColor={PROP_COLOR.danger}
            isActionLoading={isRemovingGroup}
            onAction={onRemoveGroup}
            content={
                <Banner variant="warning" icon={OctagonAlertIcon} role="none">
                    {t('group:removeModal.warning')}
                </Banner>
            }
        />
    );
};

export { RemoveGroupAlertDialog };
