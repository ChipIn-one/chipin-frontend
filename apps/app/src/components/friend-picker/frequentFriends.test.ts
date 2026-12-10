import { describe, expect, test } from 'vitest';

import { groupUser, testGroup } from 'test/groupFixtures';
import { createKnownUser } from 'test/knownUsers';

import {
    activePinnedIds,
    composeFrequentGrid,
    eligibleFriends,
    frequentOrderKey,
    FRIEND_PICK_LIMIT,
    friendName,
    joinFriendNames,
    NO_PINNED_CELLS,
    orderFrequentFriends,
    pinCell,
    sharedGroupCounts,
    sortFriendsByName,
    toggleSelection,
} from './frequentFriends';

const named = (id: string, displayName: string, balances: readonly [string, bigint][] = []) => {
    const friend = createKnownUser(id, balances);

    return { ...friend, user: { ...friend.user, displayName } };
};

/** A group of `memberIds` (and its own owner). */
const groupWith = (id: string, memberIds: readonly string[]) =>
    testGroup(id, {
        members: memberIds.map(memberId => ({ user: groupUser(memberId), balancesByCurrency: {} })),
    });

const ids = (friends: readonly { user: { id: string } }[]) => friends.map(friend => friend.user.id);

describe('GRP-007 friend order (Q1)', () => {
    test('GRP-007 orders by shared groups, then a direct balance, then display name', () => {
        const friends = [
            named('zoe', 'Zoe'),
            named('amy', 'Amy'),
            named('bob', 'Bob', [['USD', 10_000n]]),
            named('cat', 'Cat'),
            named('dan', 'Dan'),
        ];
        const groups = [
            groupWith('g1', ['self', 'cat', 'dan']),
            groupWith('g2', ['self', 'cat']),
            groupWith('g3', ['self', 'dan', 'zoe']),
            groupWith('g4', ['self', 'dan']),
        ];

        // dan 3 groups, cat 2, zoe 1; then bob (balance); then amy by name.
        expect(ids(orderFrequentFriends(friends, groups, 'en'))).toEqual([
            'dan',
            'cat',
            'zoe',
            'bob',
            'amy',
        ]);
    });

    test('GRP-007 a settled zero balance is not an outstanding one', () => {
        const friends = [
            named('zero', 'Aaron', [['USD', 0n]]),
            named('owes', 'Zed', [['EUR', -5_000n]]),
            named('none', 'Bea'),
        ];

        // Only Zed has an outstanding balance; Aaron (zero) sorts by name with Bea.
        expect(ids(orderFrequentFriends(friends, [], 'en'))).toEqual(['owes', 'zero', 'none']);
    });

    test('GRP-007 counts each loaded group once per member', () => {
        const counts = sharedGroupCounts([
            groupWith('g1', ['a', 'a', 'b']),
            groupWith('g2', ['a']),
        ]);

        expect(counts.get('a')).toBe(2);
        expect(counts.get('b')).toBe(1);
        expect(counts.get('c')).toBeUndefined();
    });

    test('GRP-007 All friends is alphabetical by display name', () => {
        const friends = [named('1', 'charlie'), named('2', 'Alice'), named('3', 'bob')];

        expect(sortFriendsByName(friends, 'en').map(friend => friend.user.displayName)).toEqual([
            'Alice',
            'bob',
            'charlie',
        ]);
    });
});

describe('GRP-007 who is offered', () => {
    test('GRP-007 never offers the signed-in user or an excluded id', () => {
        const friends = [named('self', 'Me'), named('a', 'A'), named('b', 'B'), named('c', 'C')];

        expect(ids(eligibleFriends(friends, 'self', ['b']))).toEqual(['a', 'c']);
    });

    test('GRP-007 the grid name is the display name, never the OAuth first name (#1307)', () => {
        const base = createKnownUser('a');
        const friend = {
            ...base,
            user: { ...base.user, displayName: 'Миша', firstName: 'Syllik' },
        };

        expect(friendName(friend)).toBe('Миша');
        expect(friendName(createKnownUser('b'))).toBe('Friend b');
    });
});

describe('GRP-007 grid (Q2) and selection', () => {
    const ordered = Array.from({ length: 14 }, (_, index) => named(`f${index}`, `F${index}`));

    test('GRP-007 the grid holds at most 10 people in the frequent order', () => {
        expect(ids(composeFrequentGrid(ordered, []))).toEqual(ids(ordered.slice(0, 10)));
    });

    test('GRP-007 a person picked from the list joins the grid at the front, still 10', () => {
        const grid = composeFrequentGrid(ordered, ['f12', 'f11', 'gone']);

        expect(ids(grid)).toEqual(['f12', 'f11', 'f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7']);
    });

    test('GRP-007 a picked friend is never pushed out while the grid has an unpicked cell', () => {
        // f12 was picked from the grid before a reload moved it to 13th place.
        const grid = composeFrequentGrid(ordered, [], ['f12', 'f0']);

        expect(grid).toHaveLength(10);
        expect(ids(grid)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f12']);
    });

    test('GRP-007 placed picks read left to right in pick order, the earliest first', () => {
        const grid = composeFrequentGrid(ordered, [], ['f11', 'f13', 'f12']);

        expect(ids(grid)).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f11', 'f13', 'f12']);
    });

    test('GRP-007 10 grid picks and a list pick: the list pick leads, the grid stays 10', () => {
        const gridPicks = ordered.slice(0, 10).map(friend => friend.user.id);
        const grid = composeFrequentGrid(ordered, ['f13'], [...gridPicks, 'f13']);

        expect(ids(grid)).toEqual(['f13', ...gridPicks.slice(0, 9)]);
    });

    test('GRP-007 a list pick keeps the other picked cells, dropping an unpicked one', () => {
        const grid = composeFrequentGrid(ordered, ['f13'], ['f9', 'f13']);

        expect(ids(grid)).toEqual(['f13', 'f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f9']);
    });

    test('GRP-007 kept cells add up in one order and go when a reload reorders the friends', () => {
        const key = frequentOrderKey(ordered);
        const kept = pinCell(pinCell(pinCell(NO_PINNED_CELLS, key, 'f1'), key, 'f2'), key, 'f1');

        expect(activePinnedIds(kept, key)).toEqual(['f1', 'f2']);

        const reordered = frequentOrderKey([...ordered].reverse());

        expect(activePinnedIds(kept, reordered)).toEqual([]);
        expect(pinCell(kept, reordered, 'f3')).toEqual({ orderKey: reordered, ids: ['f3'] });
    });

    test('GRP-007 with over 10 placed ids and a reorder, every picked friend stays in the grid', () => {
        // 9 picks (f9 out of the full grid after two list picks), f1 and f2 kept by taps.
        const picks = ['f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f11', 'f12'];
        const placed = ['f12', 'f11', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9'];
        const key = frequentOrderKey(ordered);
        const kept = pinCell(pinCell(NO_PINNED_CELLS, key, 'f1'), key, 'f2');
        // A reload moves f13 and f10 to the top.
        const reordered = [
            ...ordered.filter(friend => ['f13', 'f10'].includes(friend.user.id)),
            ...ordered.filter(friend => !['f13', 'f10'].includes(friend.user.id)),
        ];
        const activePins = activePinnedIds(kept, frequentOrderKey(reordered));
        const grid = composeFrequentGrid(
            reordered,
            ['f12', 'f11'],
            placed.filter(id => picks.includes(id) || activePins.includes(id)),
        );

        expect(activePins).toEqual([]);
        expect(ids(grid)).toEqual(expect.arrayContaining(picks));
        // Had the kept cells held, f1 and f2 would keep two cells and f9 would stay out.
        expect(ids(composeFrequentGrid(reordered, ['f12', 'f11'], placed))).not.toContain('f9');
    });

    test('GRP-007 a tap toggles a friend in and out of the selection', () => {
        const picked = toggleSelection([], 'a');

        expect(picked).toEqual(['a']);
        expect(toggleSelection(picked, 'b')).toEqual(['a', 'b']);
        expect(toggleSelection(['a', 'b'], 'a')).toEqual(['b']);
    });

    test('GRP-007 no more than 50 friends can be picked; one can still be dropped', () => {
        const full = Array.from({ length: FRIEND_PICK_LIMIT }, (_, index) => `u${index}`);

        expect(toggleSelection(full, 'extra')).toEqual(full);
        expect(toggleSelection(full, 'u0')).toHaveLength(FRIEND_PICK_LIMIT - 1);
    });

    test('GRP-007 names join with the localized last "and"', () => {
        const and = ({ rest, last }: { rest: string; last: string }) => `${rest} and ${last}`;

        expect(joinFriendNames([], and)).toBe('');
        expect(joinFriendNames(['Sam'], and)).toBe('Sam');
        expect(joinFriendNames(['Sam', 'Riley'], and)).toBe('Sam and Riley');
        expect(joinFriendNames(['Sam', 'Riley', 'Noor'], and)).toBe('Sam, Riley and Noor');
    });
});
