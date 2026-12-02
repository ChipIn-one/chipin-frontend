import { useTranslation } from 'react-i18next';

import { Button } from 'basics/buttons';
import { OverlayTitle, Sheet, StickyActionBar } from 'basics/overlays';
import { SuccessScene } from 'components/illustrations';

import styles from './GroupDoneSheet.module.css';

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The other member who now sees the expense; none: the generic body. */
    memberName: string | null;
}

/**
 * Done (#1180 board o1180-Phone g): after the first expense is saved in a group that showed the
 * Get started guide, a short success sheet with the #763 success art, "You're all set", who sees
 * the expense, and Done. The focus stays with the sheet (Radix), never in a field.
 * M3: modal bottom sheet; iOS: sheet, medium detent.
 */
const GroupDoneSheet = ({ open, onOpenChange, memberName }: Props) => {
    const { t } = useTranslation('group');

    return (
        <Sheet
            titleInBody
            open={open}
            onOpenChange={onOpenChange}
            footer={
                <StickyActionBar
                    primary={
                        <Button variant="primary" onClick={() => onOpenChange(false)}>
                            {t('getStarted.done')}
                        </Button>
                    }
                />
            }
        >
            <div className={styles.root} data-testid="group-done-sheet">
                <SuccessScene className={styles.art} />
                <OverlayTitle className={styles.title}>{t('getStarted.doneTitle')}</OverlayTitle>
                {memberName ? (
                    <p className={styles.body}>{t('getStarted.doneBody', { name: memberName })}</p>
                ) : null}
            </div>
        </Sheet>
    );
};

export { GroupDoneSheet };
