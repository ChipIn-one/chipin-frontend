import { create } from 'zustand';

/** One saved create of a group expense: its group and a sequence number (each save is new). */
export interface CreatedGroupExpense {
    groupId: string;
    seq: number;
}

/**
 * #1180 board g: the group expense creates of this session. The group page opens its Done sheet
 * only for an expense the user saved to it while it showed the Get started guide. UI state only;
 * holds group ids, no personal data.
 */
export interface CreatedExpenseStore {
    /** The last group expense created on the server (not an edit, not a queued write). */
    lastCreated: CreatedGroupExpense | null;
    /** The group of a create request in flight: the history may arrive before it answers. */
    pendingGroupId: string | null;
    /** A group create was sent. */
    startCreate: (groupId: string) => void;
    /** It was saved on the server. */
    recordCreated: (groupId: string) => void;
    /** It failed or was queued: nothing saved yet. */
    endCreate: () => void;
    /** Sign-out and account switch: nothing of the previous user stays. */
    reset: () => void;
}

export const useCreatedExpenseStore = create<CreatedExpenseStore>(set => ({
    lastCreated: null,
    pendingGroupId: null,
    startCreate: groupId => {
        set({ pendingGroupId: groupId });
    },
    recordCreated: groupId => {
        set(state => ({
            lastCreated: { groupId, seq: (state.lastCreated?.seq ?? 0) + 1 },
            pendingGroupId: null,
        }));
    },
    endCreate: () => {
        set({ pendingGroupId: null });
    },
    reset: () => {
        set({ lastCreated: null, pendingGroupId: null });
    },
}));
