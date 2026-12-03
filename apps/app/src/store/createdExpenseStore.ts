import { create } from 'zustand';

/** One saved create of a group expense: its group and a sequence number (each save is new). */
export interface CreatedGroupExpense {
    groupId: string;
    seq: number;
}

/**
 * #1180 board g: the last group expense this session created on the server (not an edit, not a
 * queued write). The group page opens its Done sheet only for an expense the user saved to it
 * while it showed the Get started guide. UI state only; holds a group id, no personal data.
 */
export interface CreatedExpenseStore {
    lastCreated: CreatedGroupExpense | null;
    recordCreated: (groupId: string) => void;
    /** Sign-out and account switch: nothing of the previous user stays. */
    reset: () => void;
}

export const useCreatedExpenseStore = create<CreatedExpenseStore>(set => ({
    lastCreated: null,
    recordCreated: groupId => {
        set(state => ({ lastCreated: { groupId, seq: (state.lastCreated?.seq ?? 0) + 1 } }));
    },
    reset: () => {
        set({ lastCreated: null });
    },
}));
