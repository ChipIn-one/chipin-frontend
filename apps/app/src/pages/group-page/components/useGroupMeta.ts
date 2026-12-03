import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';

import { GROUP_TYPE_KEYS } from 'components/group-type-picker';

/**
 * The group header meta (#1180): "1 member · Trip"; the member count alone while the type is
 * `OTHER` (the default when none was picked, GRP-006).
 */
const useGroupMeta = (group: Group | null): string => {
    const { t } = useTranslation(['group', 'dashboard']);
    const members = t('dashboard:groupsCard.members', { count: group?.members.length ?? 0 });

    if (!group || group.type === 'OTHER') {
        return members;
    }

    return t('group:page.meta', { members, type: t(`group:types.${GROUP_TYPE_KEYS[group.type]}`) });
};

export { useGroupMeta };
