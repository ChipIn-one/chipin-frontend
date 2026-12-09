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
import { GroupExitBlockedContent } from '../group-exit-blocked/GroupExitBlockedContent';
import { useGroupExitBlock } from '../group-exit-blocked/useGroupExitBlock';

const DELETE_SCOPE = { kind: 'delete' } as const;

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
    // #1076 (KB BAL-036): a debt between any two users who are not known users blocks it.
    const block = useGroupExitBlock(group, DELETE_SCOPE, isOpened);
    const isBlocked = block.status === 'blocked';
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
                if (!block.handleRejection(error)) {
                    toastGroupWriteError(error, t('toasts:common.requestFailed'));
                }
                return Promise.reject(error);
            });
    };

    let description = t('group:removeModal.confirm');

    if (isBlocked) {
        description = t('group:exitBlocked.deleteBody');
    } else if (block.status === 'checking') {
        description = t('group:exitBlocked.checking');
    }

    return (
        <BaseAlertDialog
            icon={<Trash2Icon />}
            tileTone={isBlocked ? 'warning' : undefined}
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            triggerElement={children}
            title={
                isBlocked
                    ? t('group:exitBlocked.deleteTitle', { name: group.name })
                    : t('group:removeModal.title')
            }
            description={description}
            actionLabel={t('common:buttons.delete')}
            actionColor={PROP_COLOR.danger}
            cancelLabel={isBlocked ? t('common:buttons.close') : undefined}
            isActionDisabled={isBlocked || block.status === 'checking'}
            isActionLoading={isRemovingGroup}
            onAction={onRemoveGroup}
            content={
                isBlocked || block.status === 'unblocked' ? (
                    <GroupExitBlockedContent kind="delete" group={group} block={block} />
                ) : (
                    <Banner variant="warning" icon={OctagonAlertIcon} role="none">
                        {t('group:removeModal.warning')}
                    </Banner>
                )
            }
        />
    );
};

export { RemoveGroupAlertDialog };
