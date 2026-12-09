import { type RefObject, useEffect, useState, useSyncExternalStore } from 'react';
import { DownloadIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { getPwaInstallRecord, setPwaInstallRecord } from 'helpers/localStorage';
import {
    hasInstallReason,
    isInstallCardSnoozed,
    markInstallFirstSeen,
    withInstallCardDismissed,
} from 'helpers/pwaInstall';
import { useIsDesktop } from 'hooks/common';
import { useTabUserId } from 'hooks/useTabUserId';
import { useConnectivityStore } from 'store/connectivityStore';

import { IconButton } from 'basics/buttons';
import { ListRow, RowValue } from 'basics/list';
import { isPromoThisVisit, subscribePromo } from 'components/modals/early-supporter-promo-modal';

import { IosInstallSheet } from './IosInstallSheet';
import { useInstallApp } from './useInstallApp';

import styles from './InstallAppCard.module.css';

interface Props {
    /**
     * Home is calm (KB USR-100): its data is shown (not the welcome, a skeleton or an error), no
     * refresh error, and no first task is opening (`next=create-group`). The page knows this.
     */
    isHomeCalm: boolean;
    hasGroups: boolean;
    /**
     * USR-104: where the focus goes when the card unmounts under it (×, Cancel in the browser's
     * dialog, the end of the iOS steps), never `<body>`: the page heading (`tabIndex=-1`).
     */
    focusOnHideRef: RefObject<HTMLElement | null>;
}

/**
 * #1133 (KB USR-100…USR-104): the install suggestion on Home below `lg`, in the page flow above the
 * balance card. The whole row is the action (the browser's install dialog, or the iOS steps);
 * × is "not now". It shows only after a reason (USR-100), never in the installed app, never with
 * the early supporter promo of this visit, and never moves the focus.
 */
export const InstallAppCard = ({ isHomeCalm, hasGroups, focusOnHideRef }: Props) => {
    const { t } = useTranslation('pwa');
    const { method, prompt } = useInstallApp();
    const isDesktop = useIsDesktop();
    const isOnline = useConnectivityStore(state => state.mode === 'online');
    const userId = useTabUserId();
    const isPromoInTheWay = useSyncExternalStore(
        subscribePromo,
        () => isPromoThisVisit(userId),
        () => false,
    );
    // The time of this Home visit: the reason and the snooze are read against it.
    const [visitAt] = useState(() => Date.now());
    const [record, setRecord] = useState(getPwaInstallRecord);
    const [isStepsOpen, setIsStepsOpen] = useState(false);

    // USR-100: the first Home visit in a browser that can install starts the "later day" reason.
    useEffect(() => {
        if (method !== null) {
            markInstallFirstSeen(Date.now());
        }
    }, [method]);

    const dismiss = () => {
        // Read again: another tab or the expense editor may have written the record meanwhile.
        const next = withInstallCardDismissed(getPwaInstallRecord(), Date.now());

        setPwaInstallRecord(next);
        setRecord(next);
    };

    // USR-104: the card is gone (or going) with the focused control; never leave the focus on body.
    const moveFocusOnHide = () => {
        focusOnHideRef.current?.focus();
    };

    const onNotNow = () => {
        dismiss();
        moveFocusOnHide();
    };

    const onActivate = () => {
        if (method === 'ios-steps') {
            setIsStepsOpen(true);
            return;
        }
        void prompt().then(outcome => {
            // USR-101: Cancel in the browser's dialog counts as "not now".
            if (outcome === 'dismissed') {
                dismiss();
            }
            // Accepting installs the app and Cancel snoozes the card: either way it unmounts.
            if (outcome === 'accepted' || outcome === 'dismissed') {
                moveFocusOnHide();
            }
        });
    };

    const onStepsOpenChange = (isOpen: boolean) => {
        setIsStepsOpen(isOpen);
        if (!isOpen) {
            // USR-102: there is no way to know whether the app was added; closing counts as ×.
            dismiss();
        }
    };

    const isShown =
        method !== null &&
        !isDesktop &&
        isHomeCalm &&
        isOnline &&
        !isPromoInTheWay &&
        hasInstallReason(record, hasGroups, visitAt) &&
        !isInstallCardSnoozed(record, visitAt);

    return (
        <>
            {isShown && (
                <section className={styles.card}>
                    <ListRow
                        as="button"
                        className={styles.row}
                        leading={<DownloadIcon className={styles.icon} aria-hidden="true" />}
                        title={t('install.title')}
                        description={t('install.body')}
                        trailing={<RowValue hasChevron />}
                        onClick={onActivate}
                    />
                    <IconButton aria-label={t('install.notNow')} onClick={onNotNow}>
                        <XIcon />
                    </IconButton>
                </section>
            )}
            {method === 'ios-steps' && (
                <IosInstallSheet
                    open={isStepsOpen}
                    onOpenChange={onStepsOpenChange}
                    // The row it would return to is gone with the card.
                    onAfterClose={moveFocusOnHide}
                />
            )}
        </>
    );
};
