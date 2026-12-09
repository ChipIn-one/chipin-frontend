import { ShareIcon, SquarePlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from 'basics/buttons';
import { Sheet, StickyActionBar } from 'basics/overlays';

import styles from './IosInstallSheet.module.css';

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** After the close has moved the focus: the Home card, gone by then, moves it on (USR-104). */
    onAfterClose?: () => void;
}

/**
 * #1133 (KB USR-102): the Add to Home Screen steps for Safari on iPhone and iPad, which has no
 * install event. A Sheet below `sm`, a 560 Dialog from `sm`; no field, so no keyboard. Got it and
 * every other close go through `onOpenChange(false)`.
 */
export const IosInstallSheet = ({ open, onOpenChange, onAfterClose }: Props) => {
    const { t } = useTranslation('pwa');
    const steps = [
        <>
            {t('ios.step1')}
            <span className={styles.chip}>
                <ShareIcon className={styles.chipIcon} aria-hidden="true" />
                {t('ios.share')}
            </span>
            <span className={styles.hint}>{t('ios.step1Hint')}</span>
        </>,
        <>
            {t('ios.step2')}
            <span className={styles.chip}>
                <SquarePlusIcon className={styles.chipIcon} aria-hidden="true" />
                {t('ios.addToHome')}
            </span>
        </>,
        t('ios.step3'),
    ];

    return (
        <Sheet
            open={open}
            onOpenChange={onOpenChange}
            onAfterClose={onAfterClose}
            title={t('ios.title')}
            size="form-lg"
            footer={
                <StickyActionBar
                    primary={
                        <Button variant="primary" onClick={() => onOpenChange(false)}>
                            {t('ios.gotIt')}
                        </Button>
                    }
                />
            }
        >
            <ol className={styles.steps}>
                {steps.map((content, index) => (
                    <li key={index} className={styles.step}>
                        {/* The list numbers the steps for screen readers; the badge is visual. */}
                        <span className={styles.number} aria-hidden="true">
                            {index + 1}
                        </span>
                        <span className={styles.text}>{content}</span>
                    </li>
                ))}
            </ol>
        </Sheet>
    );
};
