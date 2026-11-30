import { Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { Badge } from './Badge';

interface Props {
    groupId: string | null;
    groupName: string | null;
    /** The group whose page shows the badge (route `groupId`); the badge hides for that group. */
    currentGroupId?: string;
}

/** The neutral Badge preset naming the group of a ledger entry, or "Between friends". */
const LedgerScopeBadge = ({ groupId, groupName, currentGroupId }: Props) => {
    const { t } = useTranslation('activity');

    if (currentGroupId === groupId) {
        return null;
    }

    const isGroupEvent = groupId !== null && Boolean(groupName);

    return (
        <Badge variant="neutral">
            {isGroupEvent ? (
                <Text as="span" truncate>
                    {groupName}
                </Text>
            ) : (
                t('event.betweenFriends')
            )}
        </Badge>
    );
};

export { LedgerScopeBadge };
