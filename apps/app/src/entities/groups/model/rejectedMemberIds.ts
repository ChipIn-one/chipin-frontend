// GRP-003: a create (or an add of members) with initial members is all or nothing. The backend
// names the users it refused under the `memberIds` details key: `USER.NOT_FOUND` (404) for unknown
// users, `GROUP.USER_NOT_CONNECTED` (400) for users who are not the creator's known users.
import { getApiErrorPayload } from 'shared/lib/apiError';

const MEMBER_REFUSAL_CODES: ReadonlySet<string> = new Set([
    'GROUP.USER_NOT_CONNECTED',
    'USER.NOT_FOUND',
]);

// The ids as a list, or (defensively) one comma-separated string.
const readIds = (value: unknown): string[] => {
    if (Array.isArray(value)) {
        return value.filter((id): id is string => typeof id === 'string' && id !== '');
    }
    if (typeof value === 'string') {
        return value
            .split(',')
            .map(id => id.trim())
            .filter(id => id !== '');
    }
    return [];
};

/**
 * The member ids a group write refused (GRP-003), or `undefined` when the error is another one or
 * names no ids.
 */
export const rejectedMemberIds = (error: unknown): string[] | undefined => {
    const payload = getApiErrorPayload(error);

    if (!payload?.code || !MEMBER_REFUSAL_CODES.has(payload.code)) {
        return undefined;
    }
    const ids = readIds(payload.details?.memberIds);

    return ids.length > 0 ? ids : undefined;
};
