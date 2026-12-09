// The ledger entry (`GET /ledger/entries/{id}`, a write's answer, `settled.entry`) → domain (spec 03
// §1.3, §2.2). The wire is read with zod: the answer of another tab arrives as `unknown` through
// `BroadcastChannel`. Every amount becomes `Money` through `moneyFromWire`.
import { z } from 'zod';

import {
    type CurrencyCode,
    currencyCode,
    isWireAmount,
    type Money,
    moneyFromWire,
    split,
    type WireAmount,
} from 'shared/money';

import type {
    ExpenseDraft,
    ExpenseDraftSharingMode,
    ExpensePatch,
    LedgerEntry,
    LedgerEntryExpense,
} from './types';

const ExpenseWireSchema = z.object({
    amount: z.custom<WireAmount>(isWireAmount),
    currency: z.string(),
    description: z.string().nullish(),
    category: z.string().nullish(),
    date: z.number(),
    payer: z.object({ id: z.string() }),
    participants: z.array(z.object({ id: z.string() })),
    // Read on its own (`storedShares`): unreadable shares leave the expense readable.
    participantShares: z.unknown().optional(),
});

const ParticipantSharesSchema = z.array(
    z.object({
        userId: z.string(),
        currency: z.string(),
        shareAmount: z.custom<WireAmount>(isWireAmount),
    }),
);

/**
 * KB NET-009: the stored share of each participant; undefined when absent, unreadable, in another
 * currency or not one per participant.
 */
const storedShares = (
    wire: unknown,
    currency: CurrencyCode,
    participantIds: readonly string[],
): { readonly shares?: Readonly<Record<string, Money>> } => {
    const parsed = ParticipantSharesSchema.safeParse(wire);

    if (!parsed.success || parsed.data.some(share => share.currency !== currency)) {
        return {};
    }
    try {
        const shares = Object.fromEntries(
            parsed.data.map(share => [share.userId, moneyFromWire(share.shareAmount, currency)]),
        );
        const isComplete =
            parsed.data.length === participantIds.length &&
            participantIds.every(id => shares[id] !== undefined);

        return isComplete ? { shares } : {};
    } catch {
        // An unreadable share (moneyFromWire reports it): no shares are kept.
        return {};
    }
};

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

/**
 * KB NET-009: the shares a queued split stores (EXACT as written, the others through `split`, the
 * backend `distributeAmount`); none when they cannot be computed.
 */
const draftShares = (
    amount: Money,
    participantIds: readonly string[],
    mode: ExpenseDraftSharingMode,
): { readonly shares?: Readonly<Record<string, Money>> } => {
    if (mode.type === 'EXACT') {
        return { shares: mode.customShares };
    }
    try {
        const shares = split(
            amount,
            participantIds.map(userId => ({ userId, weight: shareWeight(mode, userId) })),
        );

        return {
            shares: Object.fromEntries(
                shares.map((share, index) => [participantIds[index] ?? '', share]),
            ),
        };
    } catch {
        return {};
    }
};

// What decides the outbox path and its `If-Match`: read on its own, so an expense this app cannot
// read still leaves the answered version (R1 L2).
const LedgerEntryHeadSchema = z.object({
    id: z.string(),
    type: z.enum(['EXPENSE', 'SETTLEMENT']),
    version: z.string(),
    groupId: z.string().nullish(),
    updatedAt: z.number().nullish(),
});

const LedgerEntryWireSchema = LedgerEntryHeadSchema.extend({
    expense: ExpenseWireSchema.nullish(),
});

const toLedgerEntryExpense = (expense: z.infer<typeof ExpenseWireSchema>): LedgerEntryExpense => {
    const currency = currencyCode(expense.currency);
    const participantIds = expense.participants.map(({ id }) => id);

    return {
        description: expense.description ?? null,
        amount: moneyFromWire(expense.amount, currency),
        category: expense.category ?? null,
        date: expense.date,
        payerId: expense.payer.id,
        participantIds,
        ...storedShares(expense.participantShares, currency, participantIds),
    };
};

/** Throws when the entry is not readable (a zod error, an unknown currency, `MoneyWireError`). */
export const toLedgerEntry = (wire: unknown): LedgerEntry => {
    const entry = LedgerEntryWireSchema.parse(wire);
    const expense = entry.type === 'EXPENSE' ? entry.expense : null;

    return {
        id: entry.id,
        type: entry.type,
        version: entry.version,
        updatedAt: entry.updatedAt ?? null,
        groupId: entry.groupId ?? null,
        expense: expense ? toLedgerEntryExpense(expense) : null,
    };
};

/**
 * The entry; without its expense when only that is not readable; null when not even its type and
 * version are (the caller drops the cached entry and reads it again).
 */
export const readLedgerEntry = (wire: unknown): LedgerEntry | null => {
    try {
        return toLedgerEntry(wire);
    } catch {
        const head = LedgerEntryHeadSchema.safeParse(wire);

        return head.success
            ? {
                  id: head.data.id,
                  type: head.data.type,
                  version: head.data.version,
                  updatedAt: head.data.updatedAt ?? null,
                  groupId: head.data.groupId ?? null,
                  expense: null,
              }
            : null;
    }
};

/** §2.2: the optimistic entry of a queued create; no version until the server answers. */
export const optimisticCreatedEntry = (entryId: string, draft: ExpenseDraft): LedgerEntry => ({
    id: entryId,
    type: 'EXPENSE',
    version: null,
    updatedAt: null,
    groupId: draft.groupId ?? null,
    expense: {
        description: draft.description,
        amount: draft.amount,
        category: draft.category,
        date: draft.date,
        payerId: draft.payerId,
        participantIds: draft.participantIds,
        ...draftShares(draft.amount, draft.participantIds, draft.sharingMode),
    },
});

/**
 * §2.2: the cached entry with a queued edit applied; its version stays the base version. An edit
 * of the split block replaces the stored shares with the ones it will store (KB NET-009).
 */
export const optimisticUpdatedEntry = (entry: LedgerEntry, patch: ExpensePatch): LedgerEntry => {
    if (!entry.expense) {
        return entry;
    }
    const { shares, ...expense } = entry.expense;
    const amount = patch.amount ?? expense.amount;
    const participantIds = patch.participantIds ?? expense.participantIds;
    const isSplitChanged =
        patch.amount !== undefined ||
        patch.participantIds !== undefined ||
        patch.sharingMode !== undefined;

    return {
        ...entry,
        expense: {
            ...expense,
            ...(patch.description !== undefined && { description: patch.description }),
            ...(patch.category !== undefined && { category: patch.category }),
            ...(patch.payerId !== undefined && { payerId: patch.payerId }),
            amount,
            participantIds,
            ...(isSplitChanged
                ? draftShares(amount, participantIds, patch.sharingMode ?? { type: 'AUTO' })
                : shares !== undefined && { shares }),
        },
    };
};

/**
 * §2.6 stale guard: `next` (a conflict's `current`) is older than the cached entry by the server's
 * `updatedAt`, so it must not overwrite it. Unknown on either side (an optimistic entry, a cache
 * written before the field): not older.
 */
export const isOlderLedgerEntry = (next: LedgerEntry, cached: LedgerEntry | undefined): boolean => {
    const cachedAt: unknown = cached?.updatedAt;

    return typeof cachedAt === 'number' && next.updatedAt !== null && next.updatedAt < cachedAt;
};
