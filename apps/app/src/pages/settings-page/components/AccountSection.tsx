import { useId } from 'react';
import { Skeleton } from '@radix-ui/themes';
import { CameraIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';

import { Avatar } from 'basics/avatar';
import {
    List,
    ListRow,
    ListRowSkeleton,
    ListSection,
    ListSections,
    SectionHeader,
} from 'basics/list';
import { SegmentedControl } from 'basics/SegmentedControl';
import { UserAvatarModal } from 'components/modals/user-avatar-modal';
import { OnlineOnly } from 'components/online-only';

import { SEX_OPTIONS, useProfileSettings } from '../hooks/useProfileSettings';

import { DisplayNameField } from './DisplayNameField';
import { PremiumRow } from './PremiumRow';

import styles from './AccountSection.module.css';

interface Props {
    isLoading: boolean;
}

/**
 * #470: one Profile card (photo, name, read-only sign-in email, the Display name field and a
 * one-row Gender control) with the hint on why gender is asked, then Early supporter on its own.
 * The photo itself opens the photo change (owner variant A). Nothing is focused on open.
 */
const AccountSection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const { user, sex, onDisplayNameCommit, onSexChange } = useProfileSettings();
    const genderTitleId = useId();
    const genderHintId = useId();

    return (
        <ListSections>
            <ListSection>
                <SectionHeader as="h2" title={t('account.title')} />
                <List>
                    {isLoading ? (
                        <ListRowSkeleton />
                    ) : (
                        <ListRow
                            className={styles.identityRow}
                            leading={
                                <UserAvatarModal>
                                    <OnlineOnly action={ONLINE_ONLY_ACTIONS.avatarUpload}>
                                        <button
                                            type="button"
                                            className={styles.photoButton}
                                            aria-label={t('common:buttons.changePhoto')}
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
                            }
                            title={user?.displayName || t('common:fields.displayName')}
                            description={user?.email}
                        />
                    )}
                    <div className={styles.nameField}>
                        <DisplayNameField
                            // A new saved name (or the first load) starts a new draft.
                            key={user?.displayName ?? ''}
                            initialValue={user?.displayName ?? ''}
                            isLoading={isLoading}
                            label={
                                <Skeleton loading={isLoading}>
                                    {t('common:fields.displayName')}
                                </Skeleton>
                            }
                            hint={
                                <Skeleton loading={isLoading}>
                                    {t('account.displayNameDescription')}
                                </Skeleton>
                            }
                            onCommit={onDisplayNameCommit}
                        />
                    </div>
                    <div className={styles.genderRow}>
                        <span id={genderTitleId} className={styles.genderTitle}>
                            {t('account.genderTitle')}
                        </span>
                        <SegmentedControl
                            className={styles.genderControl}
                            aria-labelledby={genderTitleId}
                            aria-describedby={genderHintId}
                            // No selection while loading: the default is not the user's choice yet.
                            value={isLoading ? '' : sex}
                            disabled={isLoading}
                            fill
                            onValueChange={onSexChange}
                            items={SEX_OPTIONS.map(option => ({
                                value: option,
                                label: t(`account.sexOptions.${option}`),
                            }))}
                        />
                    </div>
                </List>
                <p id={genderHintId} className={styles.hint}>
                    {t('account.genderDescription')}
                </p>
            </ListSection>
            {!isLoading && (
                // Early supporter (KB USR-039) on its own below the card; the list is hidden while
                // `PremiumRow` renders nothing.
                <List className={styles.supporterList}>
                    <PremiumRow />
                </List>
            )}
        </ListSections>
    );
};

export { AccountSection };
