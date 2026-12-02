import { useEffect } from 'react';
import { create } from 'zustand';

/**
 * #1180: how many pinned page primaries are mounted (the group's "Add the first expense" and
 * "Share invite link" bars). While one is, the tab-bar Add expense FAB hides, so the screen keeps
 * one primary. UI state only.
 */
export interface PinnedPrimaryStore {
    count: number;
    register: () => () => void;
}

export const usePinnedPrimaryStore = create<PinnedPrimaryStore>(set => ({
    count: 0,
    register: () => {
        set(state => ({ count: state.count + 1 }));

        return () => {
            set(state => ({ count: Math.max(0, state.count - 1) }));
        };
    },
}));

/** Marks a pinned primary as shown while the calling component is mounted. */
export const usePinnedPrimary = (): void => {
    const register = usePinnedPrimaryStore(state => state.register);

    useEffect(() => register(), [register]);
};

/** A pinned page primary is shown: the FAB stays hidden. */
export const selectHasPinnedPrimary = (state: PinnedPrimaryStore): boolean => state.count > 0;
