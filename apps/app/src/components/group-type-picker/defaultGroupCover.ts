import type { GroupType } from 'entities/groups';

// The default cover art per type (#1060 fills it from the #763 Mascot Covers set). Empty for now:
// a type without one leaves the cover field as it is.
const DEFAULT_GROUP_COVERS: Readonly<Partial<Record<GroupType, string>>> = {};

/**
 * The default cover of a group type (#1067), a static client asset URL, or `undefined` while the
 * type has none. Shown only while no cover was uploaded or picked: an uploaded cover always wins.
 */
export const defaultGroupCover = (type: GroupType): string | undefined =>
    DEFAULT_GROUP_COVERS[type];
