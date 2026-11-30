import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Skeleton, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import type { UserSummary } from 'api/chipin.types';

import { Avatar, type AvatarSize } from 'basics/avatar';

type ProfileUser = Pick<UserSummary, 'displayName' | 'email' | 'picture'> & { id?: string };

interface Props {
    avatarSize?: AvatarSize;
    isLoading?: boolean;
    user?: ProfileUser;
}

const UserProfileSummary = ({ avatarSize = 64, isLoading = false, user }: Props) => {
    const { t } = useTranslation('common');
    const { t: tSkeletons } = useTranslation('skeletons');

    return (
        <Flex align="center" gap="2" minWidth="0">
            <Avatar
                name={user?.displayName}
                src={user?.picture}
                seed={user?.id}
                size={avatarSize}
                isLoading={isLoading}
                decorative
            />

            <Flex direction="column" gap="1" minWidth="0">
                <Text weight="medium" size="4" truncate>
                    <Skeleton loading={isLoading}>
                        {isLoading
                            ? tSkeletons('account.displayName')
                            : user?.displayName || t('fields.displayName')}
                    </Skeleton>
                </Text>
                <Text size="2" color={PROP_COLOR.neutral} truncate>
                    <Skeleton loading={isLoading}>
                        {isLoading ? tSkeletons('account.email') : user?.email}
                    </Skeleton>
                </Text>
            </Flex>
        </Flex>
    );
};

export { UserProfileSummary };
