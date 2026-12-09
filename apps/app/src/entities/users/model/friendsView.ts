// The friends page view (spec 03 §4.4): friends grouped by the currency of their direct balance,
// each group with its exact total (`entities/balance` aggregation), plus the settled friends.
import { aggregateByCurrency, type Balance } from 'entities/balance';
import { getFilterFunction } from 'helpers/text';
import { abs, currencyCode, isZero, type Money, sign, sum } from 'shared/money';

import type { KnownUser } from './types';

export interface FriendCurrencyGroup {
    readonly currency: string;
    /** The exact sum of the friends' balances in `currency`. */
    readonly net: Balance['net'];
    readonly friends: readonly { readonly friend: KnownUser; readonly balance: Balance }[];
}

export interface FriendsView {
    /** Every currency a matching friend has a balance in (the filter's options). */
    readonly currencies: string[];
    readonly currencyGroups: readonly FriendCurrencyGroup[];
    /** Matching friends with nothing outstanding; shown only without a currency filter. */
    readonly settledFriends: readonly KnownUser[];
}

type FriendEntry = FriendCurrencyGroup['friends'][number];

/** `filterKey`: `'all'` or a currency code; `search` matches the friend's display name. */
export const getFriendsView = (
    friends: readonly KnownUser[],
    search: string,
    filterKey: string,
): FriendsView => {
    const filterFn = getFilterFunction(search);
    const currencies = new Set<string>();
    const entries: FriendEntry[] = [];
    const settledFriends: KnownUser[] = [];

    for (const friend of friends) {
        if (filterFn && !filterFn([friend.user.displayName])) {
            continue;
        }
        // A friend whose only balances are unreadable is not settled: they stay out of both lists.
        if (friend.balances.length === 0) {
            if (filterKey === 'all' && !friend.hasUnreadableBalance) {
                settledFriends.push(friend);
            }
            continue;
        }

        for (const balance of friend.balances) {
            const { currency } = balance.net;

            currencies.add(currency);

            if (filterKey === 'all' || currency === filterKey) {
                entries.push({ friend, balance });
            }
        }
    }

    const currencyGroups = aggregateByCurrency(entries, entry => entry.balance.net).map(
        ({ total, items }) => ({ currency: total.currency, net: total, friends: items }),
    );

    return { currencies: Array.from(currencies), currencyGroups, settledFriends };
};

/** Whether the friend has a debt in either direction (removing them is refused then). */
export const hasOutstandingDebt = (friend: KnownUser): boolean =>
    friend.hasUnreadableBalance || friend.balances.some(balance => !isZero(balance.net));

/** One currency of the desktop "Totals by currency" card (USR-014): never converted. */
export interface FriendCurrencyTotal {
    readonly currency: string;
    /** The sum of what the viewer owes in `currency` (positive or zero). */
    readonly owe: Money;
    /** The sum of what is owed to the viewer in `currency` (positive or zero). */
    readonly owed: Money;
    /** The share of `owe` in `owe + owed`, 0 to 100 (the split bar); 0 when both are zero. */
    readonly owePercent: number;
}

/**
 * USR-014: per currency, the sums of the rows shown (`currencyGroups`, after the search and the
 * currency filter): what the viewer owes and what is owed to them, kept apart (not netted) and
 * never converted.
 */
export const getFriendsCurrencyTotals = (
    currencyGroups: readonly FriendCurrencyGroup[],
): FriendCurrencyTotal[] =>
    currencyGroups.map(group => {
        const code = currencyCode(group.currency);
        const nets = group.friends.map(entry => entry.balance.net);
        const owe = abs(
            sum(
                nets.filter(net => sign(net) < 0),
                code,
            ),
        );
        const owed = sum(
            nets.filter(net => sign(net) > 0),
            code,
        );
        const total = owe.minor + owed.minor;
        const owePercent = total === 0n ? 0 : Number((owe.minor * 10_000n) / total) / 100;

        return { currency: group.currency, owe, owed, owePercent };
    });
