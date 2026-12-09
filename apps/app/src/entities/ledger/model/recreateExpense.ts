import {
    add,
    compare,
    ledgerUnitsPerMinor,
    type Money,
    roundToMinor,
    sub,
    sum,
} from 'shared/money';

import type {
    ExpenseDraft,
    ExpenseDraftSharingMode,
    ExpensePatch,
    LedgerEntry,
    LedgerEntryExpense,
} from './types';

const AUTO: ExpenseDraftSharingMode = { type: 'AUTO' };

type Share = readonly [userId: string, share: Money];

/**
 * KB NET-009: the split of the cached expense as saved on the device. The cached entry has no split
 * mode, only each participant's stored share: equal shares (at most one minor unit apart) are an
 * equal split, other shares the same amounts as an exact split, rounded to the currency minor
 * units with the rounding difference on the largest share so they sum to the amount (the form
 * validates that). Equal also without the shares, or when they do not fit the expense.
 */
const savedSharingMode = (expense: LedgerEntryExpense): ExpenseDraftSharingMode => {
    const { amount, participantIds, shares } = expense;
    const step = ledgerUnitsPerMinor(amount.currency);
    const stored = participantIds.flatMap((id): Share[] => {
        const share = shares?.[id];

        return share ? [[id, share]] : [];
    });
    const amounts = stored.map(([, share]) => share);

    if (
        stored.length === 0 ||
        stored.length !== participantIds.length ||
        amount.minor % step !== 0n ||
        amounts.some(share => share.currency !== amount.currency) ||
        compare(sum(amounts, amount.currency), amount) !== 0
    ) {
        return AUTO;
    }
    const units = amounts.map(share => share.minor);
    const spread =
        units.reduce((max, value) => (value > max ? value : max)) -
        units.reduce((min, value) => (value < min ? value : min));

    if (spread <= step) {
        return AUTO;
    }
    const rounded = stored.map(([id, share]): Share => [id, roundToMinor(share)]);
    const difference = sub(
        amount,
        sum(
            rounded.map(([, share]) => share),
            amount.currency,
        ),
    );
    const largest = rounded.reduce<Share | null>(
        (top, entry) => (top === null || compare(entry[1], top[1]) > 0 ? entry : top),
        null,
    );

    return {
        type: 'EXACT',
        customShares: Object.fromEntries(
            rounded.map(([id, share]) => [
                id,
                id === largest?.[0] ? add(share, difference) : share,
            ]),
        ),
    };
};

/**
 * KB NET-009 (#1140): a failed edit whose expense was deleted by someone else, as a new expense:
 * the cached entry with the queued patch applied on top. The split is the patch's when it changed
 * the split block, else the cached expense's as saved (`savedSharingMode`). Null without a cached
 * expense.
 */
export const recreatedExpenseDraft = (
    entry: LedgerEntry | undefined,
    patch: ExpensePatch | null,
): ExpenseDraft | null => {
    const expense = entry?.expense;

    if (!entry || !expense) {
        return null;
    }
    const changes: ExpensePatch = patch ?? {};
    const isSplitChanged =
        changes.sharingMode !== undefined ||
        changes.amount !== undefined ||
        changes.participantIds !== undefined;

    return {
        ...(entry.groupId !== null && { groupId: entry.groupId }),
        description: changes.description !== undefined ? changes.description : expense.description,
        amount: changes.amount ?? expense.amount,
        date: expense.date,
        payerId: changes.payerId ?? expense.payerId,
        participantIds: changes.participantIds ?? expense.participantIds,
        category: changes.category !== undefined ? changes.category : expense.category,
        sharingMode: isSplitChanged ? (changes.sharingMode ?? AUTO) : savedSharingMode(expense),
    };
};
