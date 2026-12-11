// #1289: the signed-in invite preview of the JoinScreen (`GET /groups/invite/{inviteToken}`). The
// token is a secret: the entry is never persisted and leaves the cache soon after the page closes.
import { queryOptions, useQuery } from '@tanstack/react-query';

import { api, toApiError } from 'shared/api/client';

import { type GroupInvitePreview, toGroupInvitePreview } from '../model/invitePreview';

import { groupsKeys } from './keys';

/** The preview may change (members join, the cover changes) while the page is open. */
const INVITE_PREVIEW_STALE_TIME = 30_000;
/** Not kept after the page closes: the key holds the invite token. */
const INVITE_PREVIEW_GC_TIME = 60_000;

// A pure read: the preview, or a rejection with an `ApiError` (400 and 404: the link is not valid;
// 4xx are final, a 5xx is retried by the client's defaults).
const fetchGroupInvitePreview = (
    inviteToken: string,
    signal: AbortSignal,
): Promise<GroupInvitePreview> =>
    api('get', '/groups/invite/{inviteToken}', { params: { inviteToken }, signal }).then(
        toGroupInvitePreview,
        (error: unknown) => Promise.reject(toApiError(error)),
    );

export const groupInvitePreviewQueryOptions = (inviteToken: string) =>
    queryOptions({
        queryKey: groupsKeys.invitePreview(inviteToken),
        staleTime: INVITE_PREVIEW_STALE_TIME,
        gcTime: INVITE_PREVIEW_GC_TIME,
        // Never written to the persisted cache: the key holds the invite token (AGENTS.md 13).
        meta: { persist: false },
        queryFn: ({ signal }) => fetchGroupInvitePreview(inviteToken, signal),
    });

interface Params {
    /** False until the session can read it (signed in, on the user's client): nothing is sent. */
    enabled: boolean;
}

/** The group behind a group invite link; no token (`undefined`): no query at all. */
export const useGroupInvitePreviewQuery = (inviteToken: string | undefined, { enabled }: Params) =>
    useQuery({
        ...groupInvitePreviewQueryOptions(inviteToken ?? ''),
        enabled: enabled && inviteToken !== undefined,
    });
