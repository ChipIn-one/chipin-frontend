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

/**
 * A friend's name in the picker, its toasts and errors: the ChipIn display name, the one the member
 * list, balances and avatars show. Never the OAuth first name, which the user cannot change (#1307).
 */
export const friendName = (friend: KnownUser): string => friend.user.displayName;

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
 * pick order, the earliest pick first. With every cell picked, the picks left over are only in
 * All friends and the count.
 */
export const composeFrequentGrid = (
    ordered: readonly KnownUser[],
    promotedIds: readonly string[],
    /** The picks in pick order; `FriendPicker` also passes the cells it keeps in place. */
    selectedIds: readonly string[] = [],
    size: number = FREQUENT_GRID_SIZE,
): KnownUser[] => {
    const byId = new Map(ordered.map(friend => [friend.user.id, friend]));
    const known = (ids: readonly string[]): KnownUser[] =>
        ids.flatMap(id => {
            const friend = byId.get(id);

            return friend ? [friend] : [];
        });
    const promoted = new Set(known(promotedIds));
    const grid = [...promoted, ...ordered.filter(friend => !promoted.has(friend))].slice(0, size);
    const selected = new Set(selectedIds);
    const shown = new Set(grid);

    const missing = known(selectedIds).filter(friend => !shown.has(friend));
    const freeIndexes = grid.flatMap((friend, index) =>
        selected.has(friend.user.id) ? [] : [index],
    );
    // The last unpicked cells (the least frequent) make room; the earliest pick takes the leftmost.
    const taken = freeIndexes.slice(Math.max(freeIndexes.length - missing.length, 0));

    taken.forEach((gridIndex, index) => {
        const friend = missing[index];

        if (friend) {
            grid[gridIndex] = friend;
        }
    });

    return grid;
};

/** The cells `FriendPicker` keeps in place after a grid tap or Clear, and the order they hold in. */
export interface PinnedCells {
    orderKey: string;
    ids: readonly string[];
}

export const NO_PINNED_CELLS: PinnedCells = { orderKey: '', ids: [] };

/** Identifies the frequent order: it changes when a reload reorders or changes the friends. */
export const frequentOrderKey = (ordered: readonly KnownUser[]): string =>
    ordered.map(friend => friend.user.id).join(',');

/**
 * The kept cells that still hold their place: only while the frequent order they were kept in
 * holds. A reload that reorders the friends drops them, so a kept (unpicked) cell never keeps a
 * picked friend out of the grid (GRP-007).
 */
export const activePinnedIds = (pinned: PinnedCells, orderKey: string): readonly string[] =>
    pinned.orderKey === orderKey ? pinned.ids : [];

/** Keeps `id` in place in the current order; kept cells of an older order are dropped. */
export const pinCell = (pinned: PinnedCells, orderKey: string, id: string): PinnedCells => {
    const ids = activePinnedIds(pinned, orderKey);

    return { orderKey, ids: ids.includes(id) ? ids : [...ids, id] };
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
