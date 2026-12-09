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

test('builds the friends page view: groups by currency with exact totals, then settled', () => {
    const friends = [
        named('friend-1', 'Alex', [
            ['USD', 100_000n],
            ['EUR', -20_000n],
        ]),
        named('friend-2', 'Alice', []),
        named('friend-3', 'Bob', [['USD', 40_000n]]),
    ];
    const alex = getOrThrow(friends, 0);

    expect(getFriendsView(friends, 'al', 'all')).toEqual({
        currencies: ['USD', 'EUR'],
        currencyGroups: [
            {
                currency: 'USD',
                net: fromUnits(100_000n, currencyCode('USD')),
                friends: [{ friend: alex, balance: getOrThrow(alex.balances, 0) }],
            },
            {
                currency: 'EUR',
                net: fromUnits(-20_000n, currencyCode('EUR')),
                friends: [{ friend: alex, balance: getOrThrow(alex.balances, 1) }],
            },
        ],
        settledFriends: [friends[1]],
        balanceFriends: [alex],
    });
});

test('sums a currency group exactly, beyond 2^39 and to zero', () => {
    const friends = [
        createKnownUser('friend-1', [['USD', 8_999_999_999_999_997n]]),
        createKnownUser('friend-2', [['USD', 3n]]),
        createKnownUser('friend-3', [['EUR', 1_000n]]),
        createKnownUser('friend-4', [['EUR', -1_000n]]),
    ];

    const groups = getFriendsView(friends, '', 'all').currencyGroups;

    expect(groups.map(group => group.net)).toEqual([
        fromUnits(9_000_000_000_000_000n, currencyCode('USD')),
        fromUnits(0n, currencyCode('EUR')),
    ]);
});

test('a currency filter keeps every currency option but only that currency and no settled list', () => {
    const friends = [
        createKnownUser('friend-1', [
            ['USD', 10_000n],
            ['EUR', 20_000n],
        ]),
        createKnownUser('friend-2', []),
    ];

    const view = getFriendsView(friends, '', 'EUR');

    expect(view.currencies).toEqual(['USD', 'EUR']);
    expect(view.currencyGroups.map(group => group.currency)).toEqual(['EUR']);
    expect(view.settledFriends).toEqual([]);
});

test('a friend whose only balances are unreadable is neither settled nor grouped', () => {
    const unreadable = createKnownUser('friend-1', [], { hasUnreadableBalance: true });

    expect(getFriendsView([unreadable], '', 'all')).toEqual({
        currencies: [],
        currencyGroups: [],
        settledFriends: [],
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
    const totals = getFriendsCurrencyTotals(getFriendsView(friends, '', 'all').currencyGroups);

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

test('USR-014 By currency follows the friends shown: the search (and the phone filter)', () => {
    const friends = [
        named('friend-1', 'Jo', [['USD', -40_000n]]),
        named('friend-2', 'Sam', [
            ['USD', -50_000n],
            ['EUR', 250_000n],
        ]),
    ];

    expect(getFriendsCurrencyTotals(getFriendsView(friends, 'sam', 'EUR').currencyGroups)).toEqual([
        {
            currency: 'EUR',
            owe: fromUnits(0n, currencyCode('EUR')),
            owed: fromUnits(250_000n, currencyCode('EUR')),
        },
    ]);
    expect(getFriendsCurrencyTotals(getFriendsView(friends, 'jo', 'all').currencyGroups)).toEqual([
        {
            currency: 'USD',
            owe: fromUnits(40_000n, currencyCode('USD')),
            owed: fromUnits(0n, currencyCode('USD')),
        },
    ]);
});

test('USR-014 totals of a settled currency row: both sides zero, an empty bar', () => {
    const friends = [named('friend-1', 'Jo', [['USD', 0n]])];

    expect(getFriendsCurrencyTotals(getFriendsView(friends, '', 'all').currencyGroups)).toEqual([
        {
            currency: 'USD',
            owe: fromUnits(0n, currencyCode('USD')),
            owed: fromUnits(0n, currencyCode('USD')),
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
