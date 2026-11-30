import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Card, Flex, Text } from '@radix-ui/themes';
import { HeartCrackIcon, UserMinusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { FriendUser } from 'api/chipin.types';
import { toast } from 'helpers/toast';
import { useRemoveKnownUser } from 'hooks/useUserMutations';

import { Avatar as FriendAvatar } from 'basics/avatar';

import { BaseAlertDialog } from '../base-alert-dialog';

interface Props {
    friend: FriendUser;
    isOpened: boolean;
    setIsOpened: (isOpen: boolean) => void;
}

const RemoveFriendAlertDialog = ({ friend, isOpened, setIsOpened }: Props) => {
    const { t } = useTranslation(['common', 'friends', 'toasts']);
    const { removeKnownUser, isPending: isRemovingFriend } = useRemoveKnownUser();

    // A failure is a toast from the hook; the rejection keeps the dialog open.
    const onRemoveFriend = () =>
        removeKnownUser(friend.id).then(() => {
            toast.success(
                t('toasts:friend.removed', {
                    name: friend.displayName,
                }),
            );
        });

    return (
        <BaseAlertDialog
            icon={<UserMinusIcon />}
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            title={t('friends:removeModal.title')}
            description={t('friends:removeModal.confirm')}
            actionLabel={t('friends:actions.removeFriend')}
            actionColor={PROP_COLOR.danger}
            isActionLoading={isRemovingFriend}
            onAction={onRemoveFriend}
            content={
                <>
                    <Card size="2" variant="surface">
                        <Flex align="center" justify="between" gap="4">
                            <Flex align="center" gap="3" minWidth="0">
                                <FriendAvatar
                                    name={friend.displayName}
                                    src={friend.picture}
                                    seed={friend.id}
                                    decorative
                                />

                                <Flex direction="column" minWidth="0">
                                    <Text size="1" color={PROP_COLOR.neutral}>
                                        {t('friends:removeModal.friendLabel')}
                                    </Text>
                                    <Text size="4" weight="medium" truncate>
                                        {friend.displayName}
                                    </Text>
                                </Flex>
                            </Flex>

                            <Avatar
                                size="4"
                                radius="medium"
                                variant="soft"
                                color={PROP_COLOR.danger}
                                fallback={<HeartCrackIcon size={20} />}
                            />
                        </Flex>
                    </Card>

                    <Text size="2" color={PROP_COLOR.neutral}>
                        {t('friends:removeModal.description')}
                    </Text>
                </>
            }
        />
    );
};

export { RemoveFriendAlertDialog };
