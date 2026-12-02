import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { TopBar } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';

interface Props {
    /**
     * DSH-025: the loaded friends list is empty, so the page shows the invite card
     * (FriendInviteEmptyState) and its Invite friends is the one main entry: no Add friend here.
     */
    isFriendsEmpty?: boolean;
}

/**
 * The Friends TopBar (#1015): the large title, Add friend (a labelled secondary sm button that
 * shares or copies the personal invite; hidden while the list is empty) and, from `sm`, the Add
 * expense primary.
 */
const FriendsTopBar = ({ isFriendsEmpty = false }: Props) => {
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
        <TopBar
            variant="large"
            title={t('friends:title')}
            actions={
                <>
                    {isFriendsEmpty ? null : (
                        <Button
                            variant="secondary"
                            size="sm"
                            leadingIcon={<UserPlusIcon />}
                            disabled={!inviteToken}
                            onClick={() => void onAddFriend()}
                        >
                            {addFriendLabel}
                        </Button>
                    )}
                    <AddExpenseButton type="desktop" />
                </>
            }
        />
    );
};

export { FriendsTopBar };
