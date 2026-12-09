import type { ExpenseDraft, ExpensePatch, LedgerEntry } from './types';

/**
 * KB NET-009 (#1140): a failed edit whose expense was deleted by someone else, as a new expense:
 * the cached entry with the queued patch applied on top. The cached entry does not carry the
 * split mode, so the split is the patch's when it changed it, else equal between the entry's
 * participants. Null without a cached expense.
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

    return {
        ...(entry.groupId !== null && { groupId: entry.groupId }),
        description: changes.description !== undefined ? changes.description : expense.description,
        amount: changes.amount ?? expense.amount,
        date: expense.date,
        payerId: changes.payerId ?? expense.payerId,
        participantIds: changes.participantIds ?? expense.participantIds,
        category: changes.category !== undefined ? changes.category : expense.category,
        sharingMode: changes.sharingMode ?? { type: 'AUTO' },
    };
};
