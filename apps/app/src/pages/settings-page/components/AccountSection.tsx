import { type ReactNode, useId, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Skeleton, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { userSex } from 'entities/users';
import { useSelfUser, useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';

import { Avatar } from 'basics/avatar';
import { Button } from 'basics/buttons';
import { TextField } from 'basics/field';
import {
    List,
    ListRow,
    ListRowSkeleton,
    ListSection,
    ListSections,
    RowRadio,
    SectionHeader,
} from 'basics/list';
import { UserAvatarModal } from 'components/modals/user-avatar-modal';
import { OnlineOnly } from 'components/online-only';

import { PremiumRow } from './PremiumRow';

interface Props {
    isLoading: boolean;
}

const DISPLAY_NAME_MAX_LENGTH = 64;
const SEX_OPTIONS = ['male', 'female'] as const;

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

const AccountSection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const user = useSelfUser();
    const sex = useUserSetting(userSex);
    const { updateSelf } = useUpdateSelf();
    const genderTitleId = useId();

    const onDisplayNameCommit = (displayName: string) => {
        if (displayName === user?.displayName) {
            return;
        }

        void updateSelf({ displayName });
    };

    const onSexChange = (value: string) => {
        if (value !== 'male' && value !== 'female') {
            return;
        }

        void updateSelf({ settings: { sex: value } });
    };

    return (
        <ListSections>
            <ListSection>
                <SectionHeader as="h2" title={t('account.title')} />
                <List dividerInset="leading">
                    {isLoading ? (
                        <ListRowSkeleton />
                    ) : (
                        <>
                            <ListRow
                                leading={
                                    <Avatar
                                        name={user?.displayName}
                                        src={user?.picture}
                                        seed={user?.id}
                                        decorative
                                    />
                                }
                                title={user?.displayName || t('common:fields.displayName')}
                                description={user?.email}
                                trailing={
                                    <UserAvatarModal>
                                        <OnlineOnly action={ONLINE_ONLY_ACTIONS.avatarUpload}>
                                            <Button variant="secondary" size="sm">
                                                {t('common:buttons.changePhoto')}
                                            </Button>
                                        </OnlineOnly>
                                    </UserAvatarModal>
                                }
                            />
                            <PremiumRow />
                        </>
                    )}
                </List>
                <Box pt="4">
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
                </Box>
            </ListSection>

            <ListSection>
                <SectionHeader id={genderTitleId} title={t('account.genderTitle')} />
                <List role="radiogroup" aria-labelledby={genderTitleId}>
                    {SEX_OPTIONS.map(option => (
                        <ListRow
                            key={option}
                            as="label"
                            titleWeight="regular"
                            title={t(`account.sexOptions.${option}`)}
                            isSelected={!isLoading && sex === option}
                            isDisabled={isLoading}
                            trailing={
                                <RowRadio
                                    name="sex"
                                    value={option}
                                    checked={sex === option}
                                    onChecked={onSexChange}
                                />
                            }
                        />
                    ))}
                </List>
                <Box px="4" pt="2">
                    <Text as="p" size="1" color={PROP_COLOR.neutral}>
                        {t('account.genderDescription')}
                    </Text>
                </Box>
            </ListSection>
        </ListSections>
    );
};

export { AccountSection };
