import { useState } from 'react';

import type { Group, GroupType } from 'entities/groups';
import { toGroupType } from 'entities/groups';

/** photo: the uploaded cover under its scrim, media-on text; plain: the type's default cover. */
type GroupCoverTone = 'photo' | 'plain';

interface GroupCover {
    /**
     * Only the uploaded cover (an empty url is none); the default cover is never a `src`, it is
     * `defaultType` (GRP-019).
     */
    src?: string;
    tone: GroupCoverTone;
    /** GRP-019: the type whose default cover shows without a photo (OTHER when missing or unknown). */
    defaultType: GroupType;
    /** The image failed: the type's default cover shows instead (GRP-018, GRP-019). */
    onError: () => void;
}

/**
 * GRP-018: the group page header's cover, shared by the phone header, its on-cover TopBar and the
 * desktop cover card, so a failed photo turns all of them to the default cover look at once.
 * GRP-019: without an uploaded cover (or when it fails) the type's default cover shows; an
 * uploaded cover always wins.
 */
const useGroupCover = (group: Group | null | undefined): GroupCover => {
    // An empty cover url is no cover: `||`, not `??`.
    const src = group?.coverUrl || undefined;
    const [failedSrc, setFailedSrc] = useState<string | undefined>(undefined);
    const hasPhoto = Boolean(src) && failedSrc !== src;

    return {
        src,
        tone: hasPhoto ? 'photo' : 'plain',
        defaultType: toGroupType(group?.type),
        onError: () => setFailedSrc(src),
    };
};

export { type GroupCover, type GroupCoverTone, useGroupCover };
