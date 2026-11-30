import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Box, Flex, Heading, Skeleton, Text } from '@radix-ui/themes';
import { UserPlusIcon, UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';

interface Props {
    isLoading: boolean;
}

const FriendsPageHeader = ({ isLoading }: Props) => {
    const { t } = useTranslation(['friends', 'common']);
    const inviteToken = useSelfUser()?.inviteToken;
    const invite = useFriendInvite(inviteToken ?? '');
    const addFriendLabel = t('common:buttons.addFriend');

    const onAddFriend = (): Promise<void> => {
        if (invite.isNativeShareSupported) {
            return invite.onShare();
        }

        return invite.onCopyLink();
    };

    return (
        <Flex
            justify="between"
            align={{ initial: 'center', sm: 'stretch' }}
            direction={{ initial: 'row', sm: 'column' }}
            gap={{ sm: '3' }}
        >
            <Flex align="center" gap={{ initial: '3', sm: '4' }}>
                <Skeleton loading={isLoading}>
                    <Avatar
                        size={{ initial: '4', sm: '5' }}
                        color={PROP_COLOR.neutral}
                        fallback={<UsersIcon size={32} />}
                    />
                </Skeleton>
                <Box>
                    <Heading size={{ initial: '5', sm: '6' }}>
                        <Skeleton loading={isLoading}>{t('friends:title')}</Skeleton>
                    </Heading>
                    <Text size="2" color={PROP_COLOR.neutral}>
                        <Skeleton loading={isLoading}>{t('friends:yourConnections')}</Skeleton>
                    </Text>
                </Box>
            </Flex>
            <Button
                variant="secondary"
                size="sm"
                leadingIcon={<UserPlusIcon />}
                loading={isLoading}
                disabled={!inviteToken}
                aria-label={addFriendLabel}
                onClick={() => void onAddFriend()}
            >
                <Box display={{ initial: 'none', sm: 'inline' }}>
                    <Text as="span">{addFriendLabel}</Text>
                </Box>
            </Button>
        </Flex>
    );
};

export default FriendsPageHeader;
