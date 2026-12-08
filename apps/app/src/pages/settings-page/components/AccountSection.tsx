import { type ReactNode, useId, useRef, useState } from 'react';
import { Skeleton } from '@radix-ui/themes';
import { CameraIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { userSex } from 'entities/users';
import { toast } from 'helpers/toast';
import { useSelfUser, useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';

import { Avatar } from 'basics/avatar';
import { TextField } from 'basics/field';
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

import { PremiumRow } from './PremiumRow';

import styles from './AccountSection.module.css';

interface Props {
    isLoading: boolean;
}

const DISPLAY_NAME_MAX_LENGTH = 64;
const SEX_OPTIONS = ['male', 'female'] as const;
/** One failure toast for the gender setting: a newer choice dismisses it (#470 R1). */
const SEX_SAVE_TOAST_ID = 'settings-sex-save';

type Sex = (typeof SEX_OPTIONS)[number];

const isSex = (value: string): value is Sex => value === 'male' || value === 'female';

interface DisplayNameFieldProps {
    initialValue: string;
    isLoading: boolean;
    label: ReactNode;
    hint: ReactNode;
    onCommit: (displayName: string) => void;
}

/** The display name, saved on blur when it is not blank (no page-level save). */
const DisplayNameField = ({
    initialValue,
    isLoading,
    label,
    hint,
    onCommit,
}: DisplayNameFieldProps) => {
    const { t } = useTranslation('settings');
    const [value, setValue] = useState(initialValue);
    const isValid = value.trim().length > 0;

    return (
        <TextField
            label={label}
            hint={hint}
            value={value}
            required
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            placeholder={t('account.displayNamePlaceholder')}
            disabled={isLoading}
            error={isValid ? undefined : t('account.displayNameRequired')}
            onChange={event => setValue(event.target.value)}
            onBlur={() => {
                if (isValid) {
                    onCommit(value);
                }
            }}
        />
    );
};

/**
 * #470: one Profile card (photo, name, read-only sign-in email, the Display name field and a
 * one-row Gender control) with the hint on why gender is asked, then Early supporter on its own.
 * The photo itself opens the photo change (owner variant A). Nothing is focused on open.
 */
const AccountSection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const user = useSelfUser();
    const sex = useUserSetting(userSex);
    const { updateSelf } = useUpdateSelf();
    const genderTitleId = useId();
    const genderHintId = useId();
    // The user's latest gender choice: a Retry of an older failed value must not overwrite it.
    const latestSexChoice = useRef<Sex | undefined>(undefined);

    const onDisplayNameCommit = (displayName: string) => {
        if (displayName === user?.displayName) {
            return;
        }

        void updateSelf({ displayName });
    };

    // Optimistic: a failed save rolls the control back and its toast offers Retry. Every new save
    // dismisses the previous failure toast, and a Retry left over from an older choice does nothing.
    // A save replaced by a newer choice while queued or in flight shows no toast when it fails.
    const saveSex = (value: Sex) => {
        toast.dismiss(SEX_SAVE_TOAST_ID);
        latestSexChoice.current = value;
        void updateSelf(
            { settings: { sex: value } },
            {
                toastId: SEX_SAVE_TOAST_ID,
                isStale: () => latestSexChoice.current !== value,
                onRetry: () => {
                    if (latestSexChoice.current === value) {
                        saveSex(value);
                    }
                },
            },
        );
    };

    const onSexChange = (value: string) => {
        if (isSex(value) && value !== sex) {
            saveSex(value);
        }
    };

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
