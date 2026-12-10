import { useState } from 'react';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { type TitleFocusLatch, TopBar } from 'basics/top-bar';
import { InviteSheet } from 'components/invite';

interface Props {
    /** DSH-025: the list is empty, so the invite onboarding is the one entry: no Add friend. */
    isFriendsEmpty: boolean;
    titleFocusLatch: TitleFocusLatch;
}

/**
 * USR-014, the Friends title row from `lg` (#1235, DSH-029): the large title, which takes the
 * focus once per opening, and its one primary action, Add friend, which opens the invite sheet
 * "Invite a friend" (the same sheet as the invite onboarding; the pane has its actions inline).
 */
const FriendsDesktopTopBar = ({ isFriendsEmpty, titleFocusLatch }: Props) => {
    const { t } = useTranslation(['friends', 'common']);
    const inviteToken = useSelfUser()?.inviteToken;
    const invite = useFriendInvite(inviteToken ?? '');
    const [isInviteOpen, setIsInviteOpen] = useState(false);

    return (
        <>
            <TopBar
                variant="large"
                title={t('friends:title')}
                focusTitleOnOpen
                titleFocusLatch={titleFocusLatch}
                actions={
                    isFriendsEmpty ? null : (
                        <Button
                            variant="primary"
                            size="sm"
                            leadingIcon={<UserPlusIcon />}
                            disabled={!inviteToken}
                            onClick={() => setIsInviteOpen(true)}
                        >
                            {t('common:buttons.addFriend')}
                        </Button>
                    )
                }
            />
            {inviteToken ? (
                <InviteSheet
                    invite={invite}
                    title={t('friends:invite.sheetTitle')}
                    open={isInviteOpen}
                    onOpenChange={setIsInviteOpen}
                />
            ) : null}
        </>
    );
};

export { FriendsDesktopTopBar };
