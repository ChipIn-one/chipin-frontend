import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

/**
 * The scope of a ledger entry as text, for the second line of a day card row (DSH-030): the group
 * name, or "Direct" between friends; null on the page of that group (as `LedgerScopeBadge`).
 */
const useLedgerScopeLabel = (
    groupId: string | null | undefined,
    groupName: string | null | undefined,
): string | null => {
    const { t } = useTranslation('activity');
    const { groupId: routeGroupId } = useParams<{ groupId: string }>();
    const id = groupId ?? null;

    if (routeGroupId === id) {
        return null;
    }

    return id !== null && groupName ? groupName : t('event.betweenFriends');
};

export { useLedgerScopeLabel };
