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
    children: ReactNode;
    group: Group;
}

const RemoveGroupAlertDialog = ({ children, group }: Props) => {
    const { t } = useTranslation(['common', 'group', 'toasts']);
    const navigate = useNavigate();
    const { removeGroup, isPending: isRemovingGroup } = useRemoveGroup();
    const [isOpened, setIsOpened] = useState(false);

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
