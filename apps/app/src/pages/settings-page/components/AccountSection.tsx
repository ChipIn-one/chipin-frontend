import { useId } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Button, Skeleton, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { userSex } from 'entities/users';
import { useSelfUser, useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';

import { TextInput } from 'basics';
import {
    List,
    ListRow,
    ListRowSkeleton,
    ListSection,
    ListSections,
    RowRadio,
    SectionHeader,
} from 'basics/list';
import { UserAvatar } from 'basics/UserAvatar';
import { UserAvatarModal } from 'components/modals/user-avatar-modal';
import { OnlineOnly } from 'components/online-only';

interface Props {
    isLoading: boolean;
}

const DISPLAY_NAME_MAX_LENGTH = 64;
const SEX_OPTIONS = ['male', 'female'] as const;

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
                        <ListRow
                            leading={<UserAvatar user={user ?? undefined} size="3" decorative />}
                            title={user?.displayName || t('common:fields.displayName')}
                            description={user?.email}
                            trailing={
                                <UserAvatarModal>
                                    <OnlineOnly action={ONLINE_ONLY_ACTIONS.avatarUpload}>
                                        <Button
                                            type="button"
                                            size="2"
                                            variant="soft"
                                            color={PROP_COLOR.neutral}
                                        >
                                            {t('common:buttons.changePhoto')}
                                        </Button>
                                    </OnlineOnly>
                                </UserAvatarModal>
                            }
                        />
                    )}
                </List>
                <Box pt="4">
                    <TextInput
                        key={user?.displayName ?? ''}
                        label={
                            <Skeleton loading={isLoading}>
                                {t('common:fields.displayName')}
                            </Skeleton>
                        }
                        description={
                            <Skeleton loading={isLoading}>
                                {t('account.displayNameDescription')}
                            </Skeleton>
                        }
                        size="3"
                        initialValue={user?.displayName ?? ''}
                        isRequired
                        maxLength={DISPLAY_NAME_MAX_LENGTH}
                        placeholder={t('account.displayNamePlaceholder')}
                        disabled={isLoading}
                        validationMessage={t('account.displayNameRequired')}
                        onValueCommit={onDisplayNameCommit}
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
