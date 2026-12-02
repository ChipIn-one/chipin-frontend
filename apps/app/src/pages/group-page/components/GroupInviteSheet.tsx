import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { useGroupInvite } from 'hooks/pwaHooks';

import { InviteSheet } from 'components/invite';

interface Props {
    group: Group;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

/** The InviteSheet "Invite to {group}" (#1036, DSH-025) every group invite entry point opens. */
const GroupInviteSheet = ({ group, open, onOpenChange }: Props) => {
    const { t } = useTranslation('group');
    const invite = useGroupInvite(group);

    return (
        <InviteSheet
            invite={invite}
            title={t('inviteSheet.title', { groupName: group.name })}
            open={open}
            onOpenChange={onOpenChange}
        />
    );
};

export { GroupInviteSheet };
