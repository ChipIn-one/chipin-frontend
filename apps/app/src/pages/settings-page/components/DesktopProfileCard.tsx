import { useId } from 'react';
import { Skeleton } from '@radix-ui/themes';
import { CameraIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';

import { Avatar } from 'basics/avatar';
import { SegmentedControl } from 'basics/SegmentedControl';
import { UserAvatarModal } from 'components/modals/user-avatar-modal';
import { OnlineOnly } from 'components/online-only';

import { SEX_OPTIONS, useProfileSettings } from '../hooks/useProfileSettings';

import { PaneCard } from './DesktopPaneCard';
import { DisplayNameField } from './DisplayNameField';

import styles from './DesktopSettingsPane.module.css';

interface Props {
    isLoading: boolean;
}

/**
 * USR-094 on desktop: the photo (with the camera badge, it opens the photo change), the name and
 * the sign-in email; the Display name field (saved on blur); Gender and its control in one row,
 * then the hint on why gender is asked.
 */
const DesktopProfileCard = ({ isLoading }: Props) => {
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

export { DesktopProfileCard };
