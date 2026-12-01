import { PencilIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import type { Group } from 'entities/groups';

import { IconButton } from 'basics/buttons';
import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';
import { OnlineOnly } from 'components/online-only';

interface Props {
    group: Group;
    /** on-media over the cover (phone TopBar), ghost in the desktop header. */
    variant: 'ghost' | 'on-media';
}

/** Edit group: an icon button that opens the edit modal, online only. */
const EditGroupAction = ({ group, variant }: Props) => {
    const { t } = useTranslation('group');

    return (
        <CreateUpdateGroupModal type="update" group={group}>
            <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupUpdate}>
                <IconButton variant={variant} aria-label={t('modal.titleEdit')}>
                    <PencilIcon />
                </IconButton>
            </OnlineOnly>
        </CreateUpdateGroupModal>
    );
};

export { EditGroupAction };
