import { useId } from 'react';
import { LogOutIcon, MonitorSmartphoneIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';

import { Badge } from 'basics/badges';
import { Button } from 'basics/buttons';
import {
    EarlySupporterTile,
    formatPremiumDate,
} from 'components/modals/early-supporter-promo-modal';
import { OnlineOnlyGroup } from 'components/online-only';
import { useSignOutConfirm } from 'components/sign-out-confirm';

import { PaneCard } from './DesktopPaneCard';
import { DesktopProfileCard } from './DesktopProfileCard';
import { usePremiumDetail } from './PremiumRow';
import { useLogoutOtherDevices } from './useLogoutOtherDevices';

import styles from './DesktopSettingsPane.module.css';

interface Props {
    isLoading: boolean;
}

/**
 * USR-039 on desktop: the phone's Premium detail inline (no row that opens a sheet), only while
 * the premium term is running.
 */
const PremiumCard = () => {
    const { t } = useTranslation(['settings', 'landing']);
    const detail = usePremiumDetail();

    if (detail === null) {
        return null;
    }

    const { subscriptionUntil, locale, number } = detail;

    return (
        <PaneCard title={t('premium.title')}>
            <div className={styles.hero}>
                <EarlySupporterTile isHero />
                <h3 className={styles.heroTitle}>{t('landing:promo.label')}</h3>
                <p className={styles.heroText}>{t('landing:promo.intro')}</p>
            </div>
            <dl className={styles.facts}>
                <div className={styles.fact}>
                    <dt>{t('premium.status')}</dt>
                    <dd>
                        <Badge variant="success">{t('premium.active')}</Badge>
                    </dd>
                </div>
                <div className={styles.fact}>
                    <dt>{t('premium.freeUntil')}</dt>
                    <dd>{formatPremiumDate(locale, subscriptionUntil, 'long')}</dd>
                </div>
                {number !== null && (
                    <div className={styles.fact}>
                        <dt>{t('premium.number')}</dt>
                        <dd>{number}</dd>
                    </div>
                )}
            </dl>
        </PaneCard>
    );
};

/** Sign out (with the unsent-operations confirm) and Sign out on other devices. */
const SignOutActions = () => {
    const { t } = useTranslation('settings');
    const { requestSignOut, dialog: signOutDialog } = useSignOutConfirm();
    const { isLoggingOut, isBlocked, onLogoutOtherDevices } = useLogoutOtherDevices();
    const hintId = useId();
    let hint = t('desktop.signOutOtherDevicesHint');

    if (isBlocked) {
        hint = t('common:outbox.onlineRequired');
    } else if (isLoggingOut) {
        hint = t('security.logoutOtherDevicesLoading');
    }

    return (
        <div className={styles.signOut}>
            <Button
                variant="secondary"
                fullWidth
                leadingIcon={<LogOutIcon />}
                onClick={requestSignOut}
            >
                {t('desktop.signOut')}
            </Button>
            <Button
                variant="secondary"
                fullWidth
                leadingIcon={<MonitorSmartphoneIcon />}
                loading={isLoggingOut}
                disabled={isBlocked}
                aria-describedby={hintId}
                onClick={onLogoutOtherDevices}
            >
                {t('security.logoutOtherDevicesTitle')}
            </Button>
            <span id={hintId} className={styles.signOutHint}>
                {hint}
            </span>
            {signOutDialog}
        </div>
    );
};

/**
 * #1235: the desktop Settings supporting pane: the Profile card, the Premium card while Premium
 * is active, then Sign out and Sign out on other devices. No field takes the focus on open.
 */
const DesktopSettingsPane = ({ isLoading }: Props) => (
    <>
        <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
            <DesktopProfileCard isLoading={isLoading} />
        </OnlineOnlyGroup>
        {!isLoading && <PremiumCard />}
        <SignOutActions />
    </>
);

export { DesktopSettingsPane };
