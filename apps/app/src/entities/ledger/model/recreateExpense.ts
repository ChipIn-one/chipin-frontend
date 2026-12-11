// KB NET-009 (#1140) "Add as new": a failed edit whose expense was deleted by someone else, as a
// new expense. The outbox keeps the expense as it was cached when the edit was queued (its
// snapshot, with each participant's share) on the `updateExpense` op, so the copy survives an app
// reload; an op queued before the snapshot existed falls back to the cached entry.
import { z } from 'zod';

import { uuidV5 } from 'shared/lib/uuidV5';
import {
    compare,
    currencyCode,
    fromUnits,
    isWireAmount,
    ledgerUnitsPerMinor,
    type Money,
    moneyFromWire,
    moneyToWire,
    roundToMinor,
    sign,
    split,
    sum,
    type WireAmount,
} from 'shared/money';

import type {
    ExpenseDraft,
    ExpenseDraftSharingMode,
    ExpensePatch,
    LedgerEntry,
    LedgerEntryExpense,
} from './types';

const AUTO: ExpenseDraftSharingMode = { type: 'AUTO' };

// #1274 S4 (R3 S-2): the fixed namespace of the "Add as new" entry ids. Never change it: an id
// derived before and after a change would differ, and a repeated create would add a duplicate.
const RECREATED_ENTRY_NAMESPACE = 'fc774e99-d7e2-4252-9d45-23eb33e355e3';

/**
 * #1274 S4 (R3 S-2): the client entry id (EXP-008) of the expense "Add as new" creates for the
 * failed edit `opId`: UUIDv5 of the op id, the same in every tab, form and reload. A repeated
 * create of the same failed edit (another tab whose claim expired, a retried save) is then the
 * same create: the server answers 200 with the stored entry, or 410 when it was deleted since.
 */
export const recreatedEntryId = (opId: string): string => uuidV5(opId, RECREATED_ENTRY_NAMESPACE);

/** The expense a queued edit is based on, with each participant's stored share when known. */
export interface ExpenseSnapshot {
    readonly groupId: string | null;
    readonly expense: LedgerEntryExpense;
    readonly shares?: Readonly<Record<string, Money>>;
}

/** `ExpenseSnapshot` as the outbox stores it on an `updateExpense` op (amounts as wire decimals). */
export interface ExpenseSnapshotWire {
    readonly groupId: string | null;
    readonly description: string | null;
    readonly amount: WireAmount;
    readonly currency: string;
    readonly date: number;
    readonly payerId: string;
    readonly participantIds: readonly string[];
    readonly category: string | null;
    readonly shares?: Readonly<Record<string, WireAmount>>;
}

/** The split of the expense as the edit form opened it (the form's original). */
export type ExpenseBaseSplit = Pick<ExpenseDraft, 'amount' | 'participantIds' | 'sharingMode'>;

const WireAmountSchema = z.custom<WireAmount>(isWireAmount);

const ExpenseSnapshotWireSchema = z.object({
    groupId: z.string().nullable(),
    description: z.string().nullable(),
    amount: WireAmountSchema,
    currency: z.string(),
    date: z.number(),
    payerId: z.string(),
    participantIds: z.array(z.string()),
    category: z.string().nullable(),
    shares: z.record(z.string(), WireAmountSchema).optional(),
});

const shareWeight = (mode: ExpenseDraftSharingMode, userId: string): string => {
    switch (mode.type) {
        case 'SHARES':
            return mode.shares[userId] ?? '0';
        case 'PERCENTAGE':
            return mode.percentageShares[userId] ?? '0';
        default:
            return '1';
    }
};

const isSameParticipants = (left: readonly string[], right: readonly string[]): boolean =>
    left.length === right.length && right.every(id => left.includes(id));

/** What a create with a client entry id sent, as compared with its answer (#1274 R4 SF-1). */
export interface SentCreate {
    readonly groupId: string | null;
    readonly amount: Money;
    readonly payerId: string;
    readonly participantIds: readonly string[];
}

/**
 * #1274 R4 SF-1: whether the answer to a create with a client entry id is another expense than the
 * one sent: a 200 replay (EXP-008) of an earlier create of the same id stored with other values
 * (an "Add as new" saved before with another amount). Compared: the group, the amount and its
 * currency, the payer and the participants (as a set). The split is not in the answer's model and
 * is not compared. An answer without a readable expense is not judged (false).
 */
export const isDifferentReplay = (entry: LedgerEntry | null, sent: SentCreate): boolean => {
    const expense = entry?.expense;

    if (!entry || !expense) {
        return false;
    }
    return (
        entry.groupId !== sent.groupId ||
        expense.amount.currency !== sent.amount.currency ||
        expense.amount.minor !== sent.amount.minor ||
        expense.payerId !== sent.payerId ||
        !isSameParticipants(expense.participantIds, sent.participantIds)
    );
};

/**
 * The shares the server stored for the split the form opened with: EXACT as written, the others
 * through `split` (the backend `distributeAmount`). None when that split is not the cached
 * expense's (another amount or other participants) or cannot be computed.
 */
const baseSplitShares = (
    expense: LedgerEntryExpense,
    base: ExpenseBaseSplit | undefined,
): Readonly<Record<string, Money>> | undefined => {
    if (
        !base ||
        base.amount.currency !== expense.amount.currency ||
        base.amount.minor !== expense.amount.minor ||
        !isSameParticipants(expense.participantIds, base.participantIds)
    ) {
        return undefined;
    }
    const { amount, participantIds, sharingMode } = base;

    if (sharingMode.type === 'EXACT') {
        return sharingMode.customShares;
    }
    try {
        const shares = split(
            amount,
            participantIds.map(userId => ({ userId, weight: shareWeight(sharingMode, userId) })),
        );

        return Object.fromEntries(
            shares.map((share, index) => [participantIds[index] ?? '', share]),
        );
    } catch {
        return undefined;
    }
};

const mapShares = <From, To>(
    shares: Readonly<Record<string, From>>,
    map: (share: From) => To,
): Record<string, To> =>
    Object.fromEntries(Object.entries(shares).map(([id, share]) => [id, map(share)]));

/**
 * The snapshot an `updateExpense` op keeps (KB NET-009): the cached expense when the edit is
 * queued, with the shares of the split the form opened with. Null without a cached expense or when
 * it cannot be written.
 */
export const toExpenseSnapshotWire = (
    entry: LedgerEntry | undefined,
    base?: ExpenseBaseSplit,
): ExpenseSnapshotWire | null => {
    const expense = entry?.expense;

    if (!entry || !expense) {
        return null;
    }
    try {
        const shares = baseSplitShares(expense, base);

        return {
            groupId: entry.groupId,
            description: expense.description,
            amount: moneyToWire(expense.amount),
            currency: expense.amount.currency,
            date: expense.date,
            payerId: expense.payerId,
            participantIds: [...expense.participantIds],
            category: expense.category,
            ...(shares && { shares: mapShares(shares, moneyToWire) }),
        };
    } catch {
        // An amount that cannot be written (moneyToWire reports it): the op keeps no snapshot.
        return null;
    }
};

/** The stored snapshot of an op; null when absent or not readable. */
export const fromExpenseSnapshotWire = (wire: unknown): ExpenseSnapshot | null => {
    const parsed = ExpenseSnapshotWireSchema.safeParse(wire);

    if (!parsed.success) {
        return null;
    }
    const { groupId, amount, currency, shares, ...fields } = parsed.data;

    try {
        const code = currencyCode(currency);

        return {
            groupId,
            expense: {
                description: fields.description,
                amount: moneyFromWire(amount, code),
                category: fields.category,
                date: fields.date,
                payerId: fields.payerId,
                participantIds: fields.participantIds,
            },
            ...(shares && { shares: mapShares(shares, share => moneyFromWire(share, code)) }),
        };
    } catch {
        // An unreadable amount or currency (moneyFromWire, currencyCode report it).
        return null;
    }
};

/** The cached entry as a snapshot without shares (an op queued before the snapshot existed). */
export const cachedExpenseSnapshot = (entry: LedgerEntry | undefined): ExpenseSnapshot | null =>
    entry?.expense ? { groupId: entry.groupId, expense: entry.expense } : null;

type Share = readonly [userId: string, share: Money];

/**
 * KB NET-009 (L1): the shares rounded to the currency minor units by the largest remainder: each
 * is floored, and the minor units left go one each to the largest remainders (ties by participant
 * order), as `split` does. Every share stays within one minor unit of its stored value and never
 * below zero, and they sum to `amount` (a whole number of minor units, shares not negative).
 */
const roundSharesToMinor = (amount: Money, stored: readonly Share[]): Share[] => {
    const step = ledgerUnitsPerMinor(amount.currency);
    const floors = stored.map(([, share]) => (share.minor / step) * step);
    const leftover = (amount.minor - floors.reduce((total, units) => total + units, 0n)) / step;
    const byRemainder = stored
        .map(([, share], index) => ({ index, remainder: share.minor - (floors[index] ?? 0n) }))
        .sort((left, right) => {
            if (left.remainder === right.remainder) {
                return left.index - right.index;
            }
            return left.remainder > right.remainder ? -1 : 1;
        });
    const raised = new Set(byRemainder.slice(0, Number(leftover)).map(({ index }) => index));

    return stored.map(([id], index) => [
        id,
        fromUnits((floors[index] ?? 0n) + (raised.has(index) ? step : 0n), amount.currency),
    ]);
};

/**
 * KB NET-009: the split as saved. The snapshot has no split mode, only each participant's stored
 * share: shares at most one minor unit apart are an equal split, other shares the same amounts as
 * an exact split, rounded to the currency minor units (`roundSharesToMinor`) so they sum to the
 * amount (the form validates that). Equal also without the shares, or when they do not fit the
 * expense.
 */
const savedSharingMode = (
    amount: Money,
    participantIds: readonly string[],
    shares: Readonly<Record<string, Money>> | undefined,
): ExpenseDraftSharingMode => {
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
        amounts.some(share => share.currency !== amount.currency || sign(share) < 0) ||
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
    return { type: 'EXACT', customShares: Object.fromEntries(roundSharesToMinor(amount, stored)) };
};

interface SnapshotAmounts {
    readonly amount: Money;
    readonly shares?: Readonly<Record<string, Money>>;
}

/**
 * KB NET-009 (B2): the snapshot's amount and shares in the currency a queued currency-only change
 * picked, with the same value. An amount off the new currency's minor units is rounded to them and
 * split equally (no shares). Throws on a currency this app cannot read.
 */
const inCurrency = (snapshot: ExpenseSnapshot, currency: string | undefined): SnapshotAmounts => {
    const { amount } = snapshot.expense;

    if (currency === undefined || currency === amount.currency) {
        return { amount, ...(snapshot.shares && { shares: snapshot.shares }) };
    }
    const code = currencyCode(currency);
    const moved = fromUnits(amount.minor, code);

    if (moved.minor % ledgerUnitsPerMinor(code) !== 0n) {
        return { amount: roundToMinor(moved) };
    }
    return {
        amount: moved,
        ...(snapshot.shares && {
            shares: mapShares(snapshot.shares, share => fromUnits(share.minor, code)),
        }),
    };
};

/**
 * KB NET-009 (#1140): a failed edit whose expense was deleted by someone else, as a new expense:
 * the snapshot with the queued patch applied on top. The split is the patch's when it changed the
 * split block, else the snapshot's as saved (`savedSharingMode`), moved to the patch's currency
 * when it changed only the currency (`inCurrency`). Null without a snapshot, or with a currency
 * this app cannot read.
 */
export const recreatedExpenseDraft = (
    snapshot: ExpenseSnapshot | null,
    patch: ExpensePatch | null,
): ExpenseDraft | null => {
    if (!snapshot) {
        return null;
    }
    const { expense, groupId } = snapshot;
    const changes: ExpensePatch = patch ?? {};
    const isSplitChanged =
        changes.sharingMode !== undefined ||
        changes.amount !== undefined ||
        changes.participantIds !== undefined;
    let base: SnapshotAmounts;

    try {
        base = inCurrency(snapshot, changes.currency);
    } catch {
        return null;
    }
    const participantIds = changes.participantIds ?? expense.participantIds;
    const amount = changes.amount ?? base.amount;

    return {
        ...(groupId !== null && { groupId }),
        description: changes.description !== undefined ? changes.description : expense.description,
        amount,
        date: expense.date,
        payerId: changes.payerId ?? expense.payerId,
        participantIds,
        category: changes.category !== undefined ? changes.category : expense.category,
        sharingMode: isSplitChanged
            ? (changes.sharingMode ?? AUTO)
            : savedSharingMode(amount, participantIds, base.shares),
    };
};
