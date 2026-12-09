import type { Money } from 'shared/money';

/**
 * How an expense is split, as it is written: `EXACT` amounts are `Money` in the expense currency,
 * `PERCENTAGE` percents and `SHARES` weights are plain decimal text (not money, spec 03 §4.3).
 */
export type ExpenseDraftSharingMode =
    | { readonly type: 'AUTO' }
    | { readonly type: 'EXACT'; readonly customShares: Readonly<Record<string, Money>> }
    | { readonly type: 'PERCENTAGE'; readonly percentageShares: Readonly<Record<string, string>> }
    | { readonly type: 'SHARES'; readonly shares: Readonly<Record<string, string>> };

/** A new expense as the form submits it; the currency is the amount's. */
export interface ExpenseDraft {
    /** Without it the expense is between two friends. */
    readonly groupId?: string;
    readonly description: string | null;
    readonly amount: Money;
    /** Unix seconds: the business date of the expense. */
    readonly date: number;
    readonly payerId: string;
    /** The split order: `split` and the backend distribute the remainder by it. */
    readonly participantIds: readonly string[];
    readonly category: string | null;
    readonly sharingMode: ExpenseDraftSharingMode;
}

/**
 * The changed fields of an expense. The split block (`amount`, `participantIds`, `sharingMode`)
 * is sent whole or not at all. There is no `date`: the form cannot change the date of an expense.
 */
export interface ExpensePatch {
    readonly description?: string | null;
    readonly currency?: string;
    readonly payerId?: string;
    readonly category?: string | null;
    readonly amount?: Money;
    readonly participantIds?: readonly string[];
    readonly sharingMode?: ExpenseDraftSharingMode;
}

/** The fields of an expense that this app reads from the cached entry. */
export interface LedgerEntryExpense {
    readonly description: string | null;
    readonly amount: Money;
    readonly category: string | null;
    /** Unix seconds: the business date. */
    readonly date: number;
    readonly payerId: string;
    readonly participantIds: readonly string[];
    /**
     * KB NET-009: each participant's stored share (the server's `participantShares`, ledger scale
     * 4). Absent when the answer had none or it was not readable, and in a cache written before it.
     */
    readonly shares?: Readonly<Record<string, Money>>;
}

/** `ledger.entry(id)`: the entry's type and version decide the outbox path and its `If-Match`. */
export interface LedgerEntry {
    readonly id: string;
    readonly type: 'EXPENSE' | 'SETTLEMENT';
    /** Null only for an optimistic create the server has not answered yet. */
    readonly version: string | null;
    /**
     * Unix seconds of the entry's last event (the server's `updatedAt`); null for an optimistic
     * create. Versions are opaque (equality only): this orders two answers (§2.6 stale guard).
     */
    readonly updatedAt: number | null;
    readonly groupId: string | null;
    /** Null for a settlement, and when the answer carried no expense. */
    readonly expense: LedgerEntryExpense | null;
}
