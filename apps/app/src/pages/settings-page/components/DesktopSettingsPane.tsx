import { type ReactNode, useId } from 'react';
import { Skeleton } from '@radix-ui/themes';
import { CameraIcon, LogOutIcon, MonitorSmartphoneIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';

import { Avatar } from 'basics/avatar';
import { Badge } from 'basics/badges';
import { Button } from 'basics/buttons';
import { SegmentedControl } from 'basics/SegmentedControl';
import {
    EarlySupporterTile,
    formatPremiumDate,
} from 'components/modals/early-supporter-promo-modal';
import { UserAvatarModal } from 'components/modals/user-avatar-modal';
import { OnlineOnly, OnlineOnlyGroup } from 'components/online-only';
import { useSignOutConfirm } from 'components/sign-out-confirm';

import { DisplayNameField } from './DisplayNameField';
import { usePremiumDetail } from './PremiumRow';
import { useLogoutOtherDevices } from './useLogoutOtherDevices';
import { SEX_OPTIONS, useProfileSettings } from './useProfileSettings';

import styles from './DesktopSettingsPane.module.css';

interface Props {
    isLoading: boolean;
}

/** One titled card of the pane, as the group pane's (GroupPane.module.css). */
const PaneCard = ({ title, children }: { title: string; children: ReactNode }) => {
    const titleId = useId();

    return (
        <section aria-labelledby={titleId} className={styles.card}>
            <div className={styles.head}>
                <h2 id={titleId} className={styles.title}>
                    {title}
                </h2>
            </div>
            {children}
        </section>
    );
};

/**
 * USR-094 on desktop: the photo (with the camera badge, it opens the photo change), the name and
 * the sign-in email; the Display name field (saved on blur); Gender and its control in one row,
 * then the hint on why gender is asked.
 */
const ProfileCard = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const { user, sex, onDisplayNameCommit, onSexChange } = useProfileSettings();
    const genderTitleId = useId();
    const genderHintId = useId();

    return (
        <PaneCard title={t('account.title')}>
            <div className={styles.body}>
                <div className={styles.identity}>
                    <UserAvatarModal>
                        <OnlineOnly action={ONLINE_ONLY_ACTIONS.avatarUpload}>
                            <button
                                type="button"
                                className={styles.photoButton}
                                aria-label={t('common:buttons.changePhoto')}
                                disabled={isLoading}
                            >
                                <Avatar
                                    name={user?.displayName}
                                    src={user?.picture}
                                    seed={user?.id}
                                    size={64}
                                    decorative
                                />
                                <span className={styles.photoBadge} aria-hidden="true">
                                    <CameraIcon size={16} />
                                </span>
                            </button>
                        </OnlineOnly>
                    </UserAvatarModal>
                    <span className={styles.identityText}>
                        <Skeleton loading={isLoading}>
                            <span className={styles.name}>
                                {user?.displayName || t('common:fields.displayName')}
                            </span>
                        </Skeleton>
                        <Skeleton loading={isLoading}>
                            <span className={styles.meta}>{user?.email}</span>
                        </Skeleton>
                    </span>
                </div>
                <DisplayNameField
                    // A new saved name (or the first load) starts a new draft.
                    key={user?.displayName ?? ''}
                    initialValue={user?.displayName ?? ''}
                    isLoading={isLoading}
                    label={t('common:fields.displayName')}
                    hint={t('account.displayNameDescription')}
                    onCommit={onDisplayNameCommit}
                />
                <div className={styles.gender}>
                    <div className={styles.genderRow}>
                        <span id={genderTitleId} className={styles.label}>
                            {t('account.genderTitle')}
                        </span>
                        <SegmentedControl
                            fill
                            className={styles.genderControl}
                            aria-labelledby={genderTitleId}
                            aria-describedby={genderHintId}
                            // No selection while loading: the default is not the user's choice yet.
                            value={isLoading ? '' : sex}
                            disabled={isLoading}
                            onValueChange={onSexChange}
                            items={SEX_OPTIONS.map(option => ({
                                value: option,
                                label: t(`account.sexOptions.${option}`),
                            }))}
                        />
                    </div>
                    <span id={genderHintId} className={styles.hint}>
                        <span className={styles.line}>{t('desktop.genderHint.line1')}</span>
                        <span className={styles.line}>{t('desktop.genderHint.line2')}</span>
                    </span>
                </div>
            </div>
        </PaneCard>
    );
};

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
            <ProfileCard isLoading={isLoading} />
        </OnlineOnlyGroup>
        {!isLoading && <PremiumCard />}
        <SignOutActions />
    </>
);

export { DesktopSettingsPane };
