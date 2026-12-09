// The friends page view (spec 03 §4.4): the friends with a balance, one row each, and their
// balances grouped by the currency (`entities/balance` aggregation, the Totals' "By currency"),
// plus the settled friends.
// USR-014: each friend's net in the default currency, converted for display only.
import { GROUP_NET_CONVERSION_STATES, type GroupNetConversionState } from 'constants/groups';
import {
    aggregateByCurrency,
    type Balance,
    type RateLookup,
    summarizeBalances,
} from 'entities/balance';
import { getFilterFunction } from 'helpers/text';
import { abs, type CurrencyCode, currencyCode, isZero, type Money, sign, sum } from 'shared/money';

import type { KnownUser } from './types';

export interface FriendCurrencyGroup {
    readonly currency: string;
    readonly friends: readonly { readonly friend: KnownUser; readonly balance: Balance }[];
}

export interface FriendsView {
    /** The matching friends' balances by currency (the Totals card's "By currency"). */
    readonly currencyGroups: readonly FriendCurrencyGroup[];
    /** Matching friends with nothing outstanding. */
    readonly settledFriends: readonly KnownUser[];
    /**
     * USR-014: matching friends with a non-zero or an unreadable balance, once each, in source
     * order (an unreadable balance shows `N/A`: such a friend never drops out of the list).
     */
    readonly balanceFriends: readonly KnownUser[];
}

type FriendEntry = FriendCurrencyGroup['friends'][number];

/** `search` matches the friend's display name (USR-014: no currency filter). */
export const getFriendsView = (friends: readonly KnownUser[], search: string): FriendsView => {
    const filterFn = getFilterFunction(search);
    const entries: FriendEntry[] = [];
    const settledFriends: KnownUser[] = [];
    const balanceFriends: KnownUser[] = [];

    for (const friend of friends) {
        if (filterFn && !filterFn([friend.user.displayName])) {
            continue;
        }
        // Every balance readable and at zero (or none): settled up, not a "0" row under With
        // balances. An unreadable balance is never settled: the friend is listed with `N/A`.
        if (!friend.hasUnreadableBalance && friend.balances.every(balance => isZero(balance.net))) {
            settledFriends.push(friend);
            continue;
        }
        balanceFriends.push(friend);

        for (const balance of friend.balances) {
            entries.push({ friend, balance });
        }
    }

    const currencyGroups = aggregateByCurrency(entries, entry => entry.balance.net).map(
        ({ total, items }) => ({ currency: total.currency, friends: items }),
    );

    return { currencyGroups, settledFriends, balanceFriends };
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
}

/** The share of `owe` in `owe + owed` (one currency, magnitudes), 0 to 100; 0 when both are zero. */
export const getOweShare = (owe: Money, owed: Money): number => {
    const oweMinor = abs(owe).minor;
    const total = oweMinor + abs(owed).minor;

    return total === 0n ? 0 : Number((oweMinor * 10_000n) / total) / 100;
};

/**
 * USR-014 "By currency": per currency, the sums of the friends shown (`currencyGroups`, after the
 * search): what the viewer owes and what is owed to them, kept apart (not netted) and never
 * converted.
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

        return { currency: group.currency, owe, owed };
    });

/** One currency of a friend's statement (USR-014): the exact balance and its display conversion. */
export interface FriendBalanceLine {
    /** The exact balance in its own currency: `> 0` the friend owes the viewer. */
    readonly balance: Money;
    /**
     * The balance converted into the default currency for display (approximate); `null` for the
     * default currency itself and for a currency without a usable rate.
     */
    readonly converted: Money | null;
}

/** A friend's DSH-001 net as the desktop row shows it (USR-014). */
export interface FriendNet {
    readonly friend: KnownUser;
    /**
     * The net in the default currency; `null` when a needed rate is unavailable or a balance is
     * unreadable (`N/A`, no partial totals).
     */
    readonly net: Money | null;
    /** `converted`: a rate contributed (`~`); `unavailable`: `N/A`. */
    readonly conversionState: GroupNetConversionState;
    /**
     * The direction words: from the net, or with an `N/A` net from the one non-zero balance when
     * there is only one (DSH-001); `null` for a neutral zero or an ambiguous `N/A`.
     */
    readonly direction: 'owed' | 'owe' | null;
    /** The non-zero balances, one per currency, in source order. */
    readonly lines: readonly FriendBalanceLine[];
}

const directionOf = (money: Money): FriendNet['direction'] => {
    const value = sign(money);

    return value > 0 ? 'owed' : value < 0 ? 'owe' : null;
};

/**
 * USR-014, DSH-001: the friend's net in `target` (the user's default currency), converted for
 * display only with the dashboard's `summarizeBalances` (balances themselves are never
 * converted, BAL-001), with the group card's conversion states.
 */
export const getFriendNet = (
    friend: KnownUser,
    target: CurrencyCode,
    rateOf: RateLookup,
): FriendNet => {
    const balances = friend.balances.map(balance => balance.net).filter(net => !isZero(net));
    const summary = summarizeBalances(balances, target, rateOf);
    const lines = balances.map(balance => {
        if (balance.currency === target) {
            return { balance, converted: null };
        }
        const line = summarizeBalances([balance], target, rateOf);

        return { balance, converted: line.unconverted.length > 0 ? null : line.net };
    });

    // An unreadable balance: the net is unknown, so is its direction (DSH-001, no partial totals).
    if (friend.hasUnreadableBalance || summary.unconverted.length > 0) {
        const [only] = balances;

        return {
            friend,
            net: null,
            conversionState: GROUP_NET_CONVERSION_STATES.UNAVAILABLE,
            direction:
                !friend.hasUnreadableBalance && balances.length === 1 && only
                    ? directionOf(only)
                    : null,
            lines,
        };
    }

    return {
        friend,
        net: summary.net,
        conversionState: summary.converted
            ? GROUP_NET_CONVERSION_STATES.CONVERTED
            : GROUP_NET_CONVERSION_STATES.SAME_CURRENCY,
        direction: directionOf(summary.net),
        lines,
    };
};
