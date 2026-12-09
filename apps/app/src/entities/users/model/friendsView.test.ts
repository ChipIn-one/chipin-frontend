import { expect, test } from 'vitest';

import type { RateLookup } from 'entities/balance';
import { currencyCode, fromUnits } from 'shared/money';
import { getOrThrow } from 'test/getOrThrow';
import { createKnownUser } from 'test/knownUsers';

import {
    getFriendNet,
    getFriendsCurrencyTotals,
    getFriendsView,
    getOweShare,
    hasOutstandingDebt,
} from './friendsView';

const named = (
    id: string,
    displayName: string,
    balances: Parameters<typeof createKnownUser>[1],
) => {
    const friend = createKnownUser(id, balances);

    return { ...friend, user: { ...friend.user, displayName } };
};

test('builds the friends page view: balances grouped by currency, then settled', () => {
    const friends = [
        named('friend-1', 'Alex', [
            ['USD', 100_000n],
            ['EUR', -20_000n],
        ]),
        named('friend-2', 'Alice', []),
        named('friend-3', 'Bob', [['USD', 40_000n]]),
    ];
    const alex = getOrThrow(friends, 0);

    expect(getFriendsView(friends, 'al')).toEqual({
        currencyGroups: [
            {
                currency: 'USD',
                friends: [{ friend: alex, balance: getOrThrow(alex.balances, 0) }],
            },
            {
                currency: 'EUR',
                friends: [{ friend: alex, balance: getOrThrow(alex.balances, 1) }],
            },
        ],
        settledFriends: [friends[1]],
        balanceFriends: [alex],
    });
});

test('sums a currency of By currency exactly, beyond 2^39', () => {
    const friends = [
        createKnownUser('friend-1', [['USD', 8_999_999_999_999_997n]]),
        createKnownUser('friend-2', [['USD', 3n]]),
    ];

    expect(getFriendsCurrencyTotals(getFriendsView(friends, '').currencyGroups)).toEqual([
        {
            currency: 'USD',
            owe: fromUnits(0n, currencyCode('USD')),
            owed: fromUnits(9_000_000_000_000_000n, currencyCode('USD')),
        },
    ]);
});

test('a friend whose balances all net to zero is settled up, not a "0" row', () => {
    const zero = createKnownUser('friend-1', [
        ['USD', 0n],
        ['EUR', 0n],
    ]);

    expect(getFriendsView([zero], '')).toEqual({
        currencyGroups: [],
        settledFriends: [zero],
        balanceFriends: [],
    });
});

test('removing a friend needs every balance settled and readable', () => {
    expect(hasOutstandingDebt(createKnownUser('a', []))).toBe(false);
    expect(hasOutstandingDebt(createKnownUser('b', [['USD', 0n]]))).toBe(false);
    // 0.0040 USD is a debt (spec 03 §4.2 `displaySign`).
    expect(hasOutstandingDebt(createKnownUser('c', [['USD', 40n]]))).toBe(true);
    expect(hasOutstandingDebt(createKnownUser('d', [['USD', -1n]]))).toBe(true);
    expect(hasOutstandingDebt(createKnownUser('e', [], { hasUnreadableBalance: true }))).toBe(true);
});

test('USR-014 totals by currency: owed and owing kept apart per currency, never converted', () => {
    const friends = [
        named('friend-1', 'Jo', [['USD', -40_000n]]),
        named('friend-2', 'Sam', [
            ['USD', -50_000n],
            ['EUR', 250_000n],
        ]),
        named('friend-3', 'Anna', [['USD', 10_000n]]),
        named('friend-4', 'Lee', []),
    ];
    const totals = getFriendsCurrencyTotals(getFriendsView(friends, '').currencyGroups);

    expect(totals).toEqual([
        {
            currency: 'USD',
            owe: fromUnits(90_000n, currencyCode('USD')),
            owed: fromUnits(10_000n, currencyCode('USD')),
        },
        {
            currency: 'EUR',
            owe: fromUnits(0n, currencyCode('EUR')),
            owed: fromUnits(250_000n, currencyCode('EUR')),
        },
    ]);
});

test('USR-014 By currency follows the friends shown by the search', () => {
    const friends = [
        named('friend-1', 'Jo', [['USD', -40_000n]]),
        named('friend-2', 'Sam', [
            ['USD', -50_000n],
            ['EUR', 250_000n],
        ]),
    ];

    expect(getFriendsCurrencyTotals(getFriendsView(friends, 'sam').currencyGroups)).toEqual([
        {
            currency: 'USD',
            owe: fromUnits(50_000n, currencyCode('USD')),
            owed: fromUnits(0n, currencyCode('USD')),
        },
        {
            currency: 'EUR',
            owe: fromUnits(0n, currencyCode('EUR')),
            owed: fromUnits(250_000n, currencyCode('EUR')),
        },
    ]);
    expect(getFriendsCurrencyTotals(getFriendsView(friends, 'jo').currencyGroups)).toEqual([
        {
            currency: 'USD',
            owe: fromUnits(40_000n, currencyCode('USD')),
            owed: fromUnits(0n, currencyCode('USD')),
        },
    ]);
});

test('USR-014 totals of a currency whose balances cancel out: both sides kept apart', () => {
    const friends = [
        named('friend-1', 'Jo', [['EUR', 1_000n]]),
        named('friend-2', 'Sam', [['EUR', -1_000n]]),
    ];

    expect(getFriendsCurrencyTotals(getFriendsView(friends, '').currencyGroups)).toEqual([
        {
            currency: 'EUR',
            owe: fromUnits(1_000n, currencyCode('EUR')),
            owed: fromUnits(1_000n, currencyCode('EUR')),
        },
    ]);
});

test('USR-014 the split share of the owing side', () => {
    const usd = currencyCode('USD');

    expect(getOweShare(fromUnits(90_000n, usd), fromUnits(10_000n, usd))).toBe(90);
    expect(getOweShare(fromUnits(0n, usd), fromUnits(10_000n, usd))).toBe(0);
    expect(getOweShare(fromUnits(0n, usd), fromUnits(0n, usd))).toBe(0);
});

// Rates against USD, as the snapshot sends them: 1 USD = 0.9 EUR = 80 RUB; no GBP rate.
const RATES: Record<string, string> = { USD: '1', EUR: '0.9', RUB: '80' };
const rateOf: RateLookup = (from, to) => {
    const fromRate = RATES[from];
    const toRate = RATES[to];

    return fromRate === undefined || toRate === undefined ? null : { from: fromRate, to: toRate };
};
const USD = currencyCode('USD');

test('USR-014 a friend net in the default currency: same currency, no conversion', () => {
    const friend = createKnownUser('friend-1', [['USD', -40_000n]]);

    expect(getFriendNet(friend, USD, rateOf)).toEqual({
        friend,
        net: expect.objectContaining({ minor: fromUnits(-40_000n, USD).minor, currency: 'USD' }),
        conversionState: 'same-currency',
        direction: 'owe',
        lines: [{ balance: fromUnits(-40_000n, USD), converted: null }],
    });
});

test('USR-014 a friend net over several currencies is converted (`~`), each line keeps its exact amount', () => {
    // 9 EUR owed to the viewer is 10 USD; the viewer owes 5 USD: net +5 USD, converted.
    const friend = createKnownUser('friend-1', [
        ['EUR', 90_000n],
        ['USD', -50_000n],
        ['RUB', 0n],
    ]);
    const view = getFriendNet(friend, USD, rateOf);

    expect(view.conversionState).toBe('converted');
    expect(view.direction).toBe('owed');
    expect(view.net?.minor).toBe(fromUnits(50_000n, USD).minor);
    expect(view.net?.currency).toBe('USD');
    // The zero RUB balance is no line.
    expect(view.lines.map(line => line.balance.currency)).toEqual(['EUR', 'USD']);
    expect(view.lines[0]?.converted?.minor).toBe(fromUnits(100_000n, USD).minor);
    expect(view.lines[1]?.converted).toBeNull();
});

test('USR-014 a friend net is N/A when a rate is missing; one balance still gives the direction', () => {
    const single = createKnownUser('friend-1', [['GBP', -10_000n]]);
    const several = createKnownUser('friend-2', [
        ['GBP', -10_000n],
        ['EUR', 90_000n],
    ]);

    expect(getFriendNet(single, USD, rateOf)).toMatchObject({
        net: null,
        conversionState: 'unavailable',
        direction: 'owe',
        lines: [{ converted: null }],
    });
    const view = getFriendNet(several, USD, rateOf);

    expect(view).toMatchObject({ net: null, conversionState: 'unavailable', direction: null });
    // The EUR line still shows its own conversion.
    expect(view.lines[1]?.converted?.minor).toBe(fromUnits(100_000n, USD).minor);
});

test('USR-014 opposing balances that cancel out: a neutral zero net with no direction', () => {
    const friend = createKnownUser('friend-1', [
        ['EUR', 90_000n],
        ['USD', -100_000n],
    ]);

    expect(getFriendNet(friend, USD, rateOf)).toMatchObject({
        conversionState: 'converted',
        direction: null,
    });
    expect(getFriendNet(friend, USD, rateOf).net?.minor).toBe(0n);
});

test('USR-014 DSH-001 an unreadable balance beside readable ones: the net is N/A, no direction', () => {
    const friend = createKnownUser('friend-1', [['USD', -40_000n]], {
        hasUnreadableBalance: true,
    });

    expect(getFriendsView([friend], '').balanceFriends).toEqual([friend]);
    expect(getFriendNet(friend, USD, rateOf)).toMatchObject({
        net: null,
        conversionState: 'unavailable',
        direction: null,
        lines: [{ balance: fromUnits(-40_000n, USD), converted: null }],
    });
});

test('USR-014 zero readable balances with an unreadable one: listed with an N/A net, not settled', () => {
    const friend = createKnownUser('friend-1', [['USD', 0n]], { hasUnreadableBalance: true });
    const view = getFriendsView([friend], '');

    expect(view.settledFriends).toEqual([]);
    expect(view.balanceFriends).toEqual([friend]);
    expect(getFriendNet(friend, USD, rateOf)).toMatchObject({
        net: null,
        conversionState: 'unavailable',
        direction: null,
        lines: [],
    });
});

test('USR-014 a friend whose only balances are unreadable is listed with an N/A net', () => {
    const unreadable = createKnownUser('friend-1', [], { hasUnreadableBalance: true });

    expect(getFriendsView([unreadable], '')).toEqual({
        currencyGroups: [],
        settledFriends: [],
        balanceFriends: [unreadable],
    });
    expect(getFriendNet(unreadable, USD, rateOf)).toMatchObject({
        net: null,
        conversionState: 'unavailable',
        direction: null,
        lines: [],
    });
});
