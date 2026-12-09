import { type RefObject, useState } from 'react';
import { DownloadIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useIsDesktop } from 'hooks/common';

import { Button } from 'basics/buttons';
import { ListRow, RowValue } from 'basics/list';

import { IosInstallSheet } from './IosInstallSheet';
import { useInstallApp } from './useInstallApp';

import styles from './InstallAppCard.module.css';

/**
 * #1133 (KB USR-099): Settings › App Settings › Install app, the first row while ChipIn can be
 * installed here, whatever the Home card's dismissals. Phone and tablet: the whole row is the
 * action (chevron). From `lg` with an install event: the row with a trailing Install button and the
 * "own window" wording. Hidden once installed.
 */
interface Props {
    /** USR-104: where the focus goes when the row unmounts under it (the browser's dialog ended). */
    focusOnHideRef: RefObject<HTMLElement | null>;
}

export const InstallAppRow = ({ focusOnHideRef }: Props) => {
    const { t } = useTranslation(['settings', 'pwa']);
    const { method, prompt: callPrompt } = useInstallApp();
    const isDesktop = useIsDesktop();
    const [isStepsOpen, setIsStepsOpen] = useState(false);

    // Accepting installs the app and Cancel drops the install event: either way the row unmounts.
    const prompt = () =>
        callPrompt().then(outcome => {
            if (outcome === 'accepted' || outcome === 'dismissed') {
                focusOnHideRef.current?.focus();
            }
        });

    if (method === null) {
        return null;
    }

    const icon = <DownloadIcon className={styles.icon} aria-hidden="true" />;

    if (method === 'prompt' && isDesktop) {
        return (
            <ListRow
                leading={icon}
                title={t('app.installTitle')}
                description={t('app.installDescriptionDesktop')}
                trailing={
                    <Button variant="secondary" size="sm" onClick={() => void prompt()}>
                        {t('pwa:install.button')}
                    </Button>
                }
            />
        );
    }

    const onActivate = () => {
        if (method === 'ios-steps') {
            setIsStepsOpen(true);
            return;
        }
        void prompt();
    };

    return (
        <>
            <ListRow
                as="button"
                leading={icon}
                title={t('app.installTitle')}
                description={t('app.installDescription')}
                trailing={<RowValue hasChevron />}
                onClick={onActivate}
            />
            {method === 'ios-steps' && (
                <IosInstallSheet open={isStepsOpen} onOpenChange={setIsStepsOpen} />
            )}
        </>
    );
};
