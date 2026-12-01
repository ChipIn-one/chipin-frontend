import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { TopBar } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';

/**
 * The Friends TopBar (#1015): the large title, Add friend (shares or copies the personal invite;
 * icon-only below `sm`, its name stays) and, from `sm`, the Add expense primary.
 */
const FriendsTopBar = () => {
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
                    <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<UserPlusIcon />}
                        disabled={!inviteToken}
                        onClick={() => void onAddFriend()}
                    >
                        {addFriendLabel}
                    </Button>
                    <AddExpenseButton type="desktop" />
                </>
            }
        />
    );
};

export { FriendsTopBar };
