import { useState } from 'react';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';

import { IconButton } from 'basics/buttons';

import { GroupActionsMenu } from './GroupActionsMenu';
import { GroupInviteSheet } from './GroupInviteSheet';

interface Props {
    group: Group;
    /**
     * #1180: opens the group page's one InviteSheet (also the after-create sheet and the waiting
     * state's). Without it these actions mount their own.
     */
    onInvite?: () => void;
}

/**
 * GRP-018: the group actions on the cover, on the phone's on-cover TopBar and on the desktop
 * cover card: Invite people (the InviteSheet, DSH-025) and More group actions (edit, leave,
 * delete; no second Invite). On-media buttons; the cover draws them on card discs over the
 * type's default cover (GRP-019).
 */
const GroupCoverActions = ({ group, onInvite }: Props) => {
    const { t } = useTranslation(['common']);
    const [isInviteOpen, setIsInviteOpen] = useState(false);

    return (
        <>
            <IconButton
                variant="on-media"
                aria-label={t('common:buttons.invitePeople')}
                onClick={onInvite ?? (() => setIsInviteOpen(true))}
            >
                <UserPlusIcon />
            </IconButton>
            <GroupActionsMenu group={group} variant="on-media" hasInvite={false} />
            {onInvite ? null : (
                <GroupInviteSheet
                    group={group}
                    open={isInviteOpen}
                    onOpenChange={setIsInviteOpen}
                />
            )}
        </>
    );
};

export { GroupCoverActions };
