// #1289: the group behind an invite link, as the JoinScreen shows it before the person joins
// (`GET /groups/invite/{inviteToken}`, signed in). It never holds the token, members or emails.
import type { components } from 'shared/api/generated/schema';

import type { GroupType } from './types';

type GroupInvitePreviewResponse = components['schemas']['GroupInvitePreviewResponse'];

export interface GroupInvitePreview {
    readonly groupId: string;
    readonly name: string;
    /** The uploaded cover; null: the type's default cover shows (GRP-019). */
    readonly coverUrl: string | null;
    /** Active members. */
    readonly memberCount: number;
    /** The person is already an active member: the JoinScreen opens the group instead. */
    readonly isAlreadyMember: boolean;
    /**
     * The group type, null while the preview does not return it. chipin-backend#327 adds `type`
     * to the preview: then read it here with `toGroupType` and the JoinScreen meta line shows it
     * before the member count (#1289 Q7).
     */
    readonly type: GroupType | null;
}

/** `GroupInvitePreviewResponse` (wire) → `GroupInvitePreview` (domain); an empty cover url is none. */
export const toGroupInvitePreview = (response: GroupInvitePreviewResponse): GroupInvitePreview => ({
    groupId: response.groupId,
    name: response.name,
    coverUrl: response.coverUrl || null,
    memberCount: response.memberCount,
    isAlreadyMember: response.isAlreadyMember,
    type: null,
});
