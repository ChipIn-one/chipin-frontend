import type { GroupType } from 'entities/groups';

/** The i18n key part of each type: `group:types.<key>` (name), `group:modal.type.hints.<key>`. */
export const GROUP_TYPE_KEYS: Readonly<Record<GroupType, string>> = {
    TRIP: 'trip',
    FLATMATES: 'flatmates',
    COUPLE: 'couple',
    EVENT: 'event',
    TEAMS: 'teams',
    OTHER: 'other',
};
