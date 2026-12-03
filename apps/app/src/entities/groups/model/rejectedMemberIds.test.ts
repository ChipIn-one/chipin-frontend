import { describe, expect, test } from 'vitest';

import { ApiError } from 'shared/lib/apiError';

import { rejectedMemberIds } from './rejectedMemberIds';

const apiError = (status: number, code: string, details?: Record<string, unknown>) =>
    new ApiError({ status, payload: { code, details }, cause: undefined });

describe('GRP-007 GRP-003 refused initial members', () => {
    test('GRP-007 reads the ids of GROUP.USER_NOT_CONNECTED and USER.NOT_FOUND', () => {
        expect(
            rejectedMemberIds(
                apiError(400, 'GROUP.USER_NOT_CONNECTED', { memberIds: ['u2', 'u3'] }),
            ),
        ).toEqual(['u2', 'u3']);
        // Add people (#363, POST /groups/{id}/members) lists them under `userIds`.
        expect(
            rejectedMemberIds(apiError(400, 'GROUP.USER_NOT_CONNECTED', { userIds: ['u6'] })),
        ).toEqual(['u6']);
        expect(rejectedMemberIds(apiError(404, 'USER.NOT_FOUND', { memberIds: 'u4, u5' }))).toEqual(
            ['u4', 'u5'],
        );
    });

    test('GRP-007 any other error, or one without ids, is not a refusal', () => {
        expect(
            rejectedMemberIds(apiError(400, 'VALIDATION.INVALID', { memberIds: ['u2'] })),
        ).toBeUndefined();
        expect(rejectedMemberIds(apiError(400, 'GROUP.USER_NOT_CONNECTED'))).toBeUndefined();
        expect(
            rejectedMemberIds(apiError(400, 'GROUP.USER_NOT_CONNECTED', { memberIds: [] })),
        ).toBeUndefined();
        expect(rejectedMemberIds(new Error('network'))).toBeUndefined();
    });
});
