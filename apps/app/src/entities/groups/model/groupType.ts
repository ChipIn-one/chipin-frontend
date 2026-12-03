// Group types (GRP-006, GRP-025, #1057): the fixed order the pickers show, and the reading of the
// wire value.
import type { GroupType } from './types';

/** The group types in the order every picker shows them (the #1057 table). */
export const GROUP_TYPES: readonly GroupType[] = [
    'TRIP',
    'FLATMATES',
    'COUPLE',
    'EVENT',
    'TEAMS',
    'OTHER',
];

/** The type a group is created with when none was picked (GRP-006). */
export const DEFAULT_GROUP_TYPE: GroupType = 'OTHER';

/**
 * GRP-006: a missing, null or unknown wire value reads as `OTHER`, so a type a newer backend adds
 * needs no client release.
 */
export const toGroupType = (value: string | null | undefined): GroupType =>
    GROUP_TYPES.find(type => type === value) ?? DEFAULT_GROUP_TYPE;
