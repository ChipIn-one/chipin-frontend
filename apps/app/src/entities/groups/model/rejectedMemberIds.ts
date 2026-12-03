// GRP-003: a create with initial members (and an add of members, #363) is all or nothing. The
// backend names the users it refused in the details: `USER.NOT_FOUND` (404) for unknown users,
// `GROUP.USER_NOT_CONNECTED` (400) for users who are not the caller's known users. The create
// (`POST /groups`) lists them under `memberIds`, the add (`POST /groups/{id}/members`) under
// `userIds`.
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
    const details = payload.details;
    const ids = readIds(details?.memberIds ?? details?.userIds);

    return ids.length > 0 ? ids : undefined;
};
