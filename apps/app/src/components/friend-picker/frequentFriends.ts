// GRP-007: which friends the picker offers and in what order. Pure functions: the picker passes
// the friends (`GET /users/known-users`) and the loaded groups (`GET /groups`, members per group).
import type { Group } from 'entities/groups';
import { hasOutstandingDebt, type KnownUser } from 'entities/users';

/** The Frequent grid: 5 per row, 2 rows (Q2). */
export const FREQUENT_GRID_SIZE = 10;

/** Search and All friends show only with more friends than the grid holds (Q3). */
export const SEARCH_THRESHOLD = FREQUENT_GRID_SIZE + 1;

/** At most 50 friends are added at a time (GRP-003). */
export const FRIEND_PICK_LIMIT = 50;

/** The name under a grid avatar: the first name, else the display name. */
export const friendShortName = (friend: KnownUser): string =>
    friend.user.firstName?.trim() || friend.user.displayName;

/**
 * The friends the picker may offer: never the signed-in user, and never an excluded id (the
 * group's members in an existing group, or the ids the server refused). Removed and blocked
 * friends are not known users, so they never reach here.
 */
export const eligibleFriends = (
    friends: readonly KnownUser[],
    selfId: string | undefined,
    excludedIds: readonly string[] = [],
): KnownUser[] => {
    const excluded = new Set(excludedIds);

    return friends.filter(friend => friend.user.id !== selfId && !excluded.has(friend.user.id));
};

/** How many of the loaded groups each user is an active member of. */
export const sharedGroupCounts = (groups: readonly Group[]): Map<string, number> => {
    const counts = new Map<string, number>();

    for (const group of groups) {
        // A user listed twice in one group counts once.
        for (const userId of new Set(group.members.map(member => member.user.id))) {
            counts.set(userId, (counts.get(userId) ?? 0) + 1);
        }
    }

    return counts;
};

const compareNames =
    (locale: string | undefined) =>
    (a: KnownUser, b: KnownUser): number =>
        a.user.displayName.localeCompare(b.user.displayName, locale, { sensitivity: 'base' }) ||
        a.user.id.localeCompare(b.user.id);

/**
 * Q1 (client side until the backend has a signal): most shared groups first, then friends with an
 * outstanding direct balance (a settled zero balance does not count), then by display name.
 */
export const orderFrequentFriends = (
    friends: readonly KnownUser[],
    groups: readonly Group[],
    locale?: string,
): KnownUser[] => {
    const counts = sharedGroupCounts(groups);
    const byName = compareNames(locale);

    return [...friends].sort(
        (a, b) =>
            (counts.get(b.user.id) ?? 0) - (counts.get(a.user.id) ?? 0) ||
            Number(hasOutstandingDebt(b)) - Number(hasOutstandingDebt(a)) ||
            byName(a, b),
    );
};

/** All friends: alphabetical by display name. */
export const sortFriendsByName = (friends: readonly KnownUser[], locale?: string): KnownUser[] =>
    [...friends].sort(compareNames(locale));

/**
 * The grid, at most `size`: the people picked from All friends or search (newest first) at the
 * front, then the frequent order. A picked friend is never pushed out while the grid has an
 * unpicked cell: the picked friends the grid would not show (the order changed on a reload, or a
 * list pick took the front) take the places of the last unpicked cells and read left to right in
 * pick order, the earliest pick first. A pinned cell (unpicked, kept in place by `FriendPicker`)
 * holds its place like a pick, but a pick wins over it when there is no other room. With every
 * cell picked, the picks left over are only in All friends and the count.
 */
export const composeFrequentGrid = (
    ordered: readonly KnownUser[],
    promotedIds: readonly string[],
    /** The ids kept in the grid in placement order: the picks and the pinned cells. */
    placedIds: readonly string[] = [],
    size: number = FREQUENT_GRID_SIZE,
    /** The unpicked ids among `placedIds` (cells kept in place after a tap or Clear). */
    pinnedIds: readonly string[] = [],
): KnownUser[] => {
    const byId = new Map(ordered.map(friend => [friend.user.id, friend]));
    const known = (ids: readonly string[]): KnownUser[] =>
        ids.flatMap(id => {
            const friend = byId.get(id);

            return friend ? [friend] : [];
        });
    const promoted = new Set(known(promotedIds));
    const grid = [...promoted, ...ordered.filter(friend => !promoted.has(friend))].slice(0, size);
    const placed = new Set(placedIds);
    const pinned = new Set(pinnedIds);
    const shown = new Set(grid);
    const isPinned = (friend: KnownUser): boolean => pinned.has(friend.user.id);

    const missing = known(placedIds).filter(friend => !shown.has(friend));
    const missingPicks = missing.filter(friend => !isPinned(friend));
    const freeIndexes = grid.flatMap((friend, index) =>
        placed.has(friend.user.id) ? [] : [index],
    );
    let winners: KnownUser[];
    let cells: number[];

    if (missingPicks.length <= freeIndexes.length) {
        // Room for every pick: the pins fill what is left, all in placement order.
        const room = freeIndexes.length - missingPicks.length;
        const keptPins = new Set(missing.filter(isPinned).slice(0, room));

        winners = missing.filter(friend => !isPinned(friend) || keptPins.has(friend));
        // The last unpicked cells (the least frequent) make room; the earliest takes the leftmost.
        cells = freeIndexes.slice(freeIndexes.length - winners.length);
    } else {
        // Not enough free cells: the picks take the last pinned cells too, never a pick's cell.
        winners = missingPicks;
        const pinIndexes = grid.flatMap((friend, index) => (isPinned(friend) ? [index] : []));
        const extra = winners.length - freeIndexes.length;

        cells = [...freeIndexes, ...pinIndexes.slice(Math.max(pinIndexes.length - extra, 0))].sort(
            (a, b) => a - b,
        );
    }

    cells.forEach((gridIndex, index) => {
        const friend = winners[index];

        if (friend) {
            grid[gridIndex] = friend;
        }
    });

    return grid;
};

/** Toggles `id` in the selection; a new pick past the limit is ignored. */
export const toggleSelection = (
    selectedIds: readonly string[],
    id: string,
    limit: number = FRIEND_PICK_LIMIT,
): string[] => {
    if (selectedIds.includes(id)) {
        return selectedIds.filter(selected => selected !== id);
    }
    return selectedIds.length >= limit ? [...selectedIds] : [...selectedIds, id];
};

/**
 * "Sam", "Sam and Riley", "Sam, Riley and Noor": `and` gives the last join in the UI language
 * (`group:friendPicker.namesAnd` with `rest` and `last`).
 */
export const joinFriendNames = (
    names: readonly string[],
    and: (parts: { rest: string; last: string }) => string,
): string => {
    if (names.length < 2) {
        return names.join('');
    }
    return and({ rest: names.slice(0, -1).join(', '), last: names[names.length - 1] ?? '' });
};
