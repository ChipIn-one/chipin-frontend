import { type ReactNode, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { BaseAlertDialog } from '../base-alert-dialog';

interface Props {
    children: ReactNode;
    isActionLoading: boolean;
    onAction: () => Promise<void>;
}

const RemoveLedgerEntryAlertDialog = ({ children, isActionLoading, onAction }: Props) => {
    const { t } = useTranslation('activity');
    const [isOpened, setIsOpened] = useState(false);

    return (
        <BaseAlertDialog
            icon={<Trash2Icon />}
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            triggerElement={children}
            title={t('subeventsDeleteDialogTitle')}
            description={t('subeventsDeleteDialogDescription')}
            actionLabel={t('subeventsDeleteConfirmAction')}
            actionColor={PROP_COLOR.danger}
            isActionLoading={isActionLoading}
            onAction={onAction}
        />
    );
};

export { RemoveLedgerEntryAlertDialog };
