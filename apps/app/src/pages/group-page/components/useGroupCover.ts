import { useState } from 'react';

import type { Group } from 'entities/groups';

import { defaultGroupCover } from 'components/group-type-picker';

/** photo: the cover under its scrim, media-on text; plain: the gradient fallback, primary text. */
type GroupCoverTone = 'photo' | 'plain';

interface GroupCover {
    /** The uploaded cover, else the type's default cover (#1067), else none. */
    src?: string;
    tone: GroupCoverTone;
    /** The image failed: the gradient fallback stays (GRP-018). */
    onError: () => void;
}

/**
 * GRP-018: the group page header's cover, shared by the phone header, its on-cover TopBar and the
 * desktop cover card, so a failed photo turns all of them to the fallback look at once.
 */
const useGroupCover = (group: Group | null | undefined): GroupCover => {
    // An empty cover url is no cover: `||`, not `??`.
    const src = group?.coverUrl || (group ? defaultGroupCover(group.type) : undefined);
    const [failedSrc, setFailedSrc] = useState<string | undefined>(undefined);
    const hasPhoto = Boolean(src) && failedSrc !== src;

    return {
        src,
        tone: hasPhoto ? 'photo' : 'plain',
        onError: () => setFailedSrc(src),
    };
};

export { type GroupCover, type GroupCoverTone, useGroupCover };
