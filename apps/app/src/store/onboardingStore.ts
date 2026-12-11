import { create } from 'zustand';

import {
    clearOnboardingPending,
    getOnboardingPending,
    setOnboardingPending,
} from 'helpers/localStorage';

/**
 * KB USR-110..USR-116 (#140): first-run onboarding. The "pending" mark itself lives on the device
 * (`helpers/localStorage`, per user id); this UI store re-renders its readers when this tab changes
 * it and holds what is only in memory: step 2 (shown right after step 1 is saved in this tab, and
 * never again) and whether a step is open now (USR-111: nothing else opens over it).
 */
export interface OnboardingStore {
    /** Bumped on every change of a pending mark in this tab: readers re-read the device mark. */
    markRevision: number;
    /** The user whose step 1 was just saved here: step 2 is open for them until Skip or Start. */
    step2UserId: string | null;
    /** Step 1 or step 2 is on screen (USR-111): the early supporter promo (USR-038) waits. */
    isOpen: boolean;
    /** USR-110: a sign-in that created the account marks onboarding pending for that user. */
    markPending: (userId: string) => void;
    /** USR-114/USR-115: step 1 was saved: the mark goes, step 2 opens. */
    completeStep1: (userId: string) => void;
    /** USR-115: Skip or Start of step 2. */
    finishStep2: () => void;
    setIsOpen: (isOpen: boolean) => void;
    /** Sign-out and account switch: nothing in memory stays; the device mark does (USR-110). */
    reset: () => void;
}

export const useOnboardingStore = create<OnboardingStore>(set => ({
    markRevision: 0,
    step2UserId: null,
    isOpen: false,
    markPending: userId => {
        setOnboardingPending(userId);
        set(state => ({ markRevision: state.markRevision + 1 }));
    },
    completeStep1: userId => {
        clearOnboardingPending(userId);
        set(state => ({ markRevision: state.markRevision + 1, step2UserId: userId }));
    },
    finishStep2: () => {
        set({ step2UserId: null });
    },
    setIsOpen: isOpen => {
        set({ isOpen });
    },
    reset: () => {
        set({ step2UserId: null, isOpen: false });
    },
}));

/** USR-110: onboarding is pending for `userId` on this device. */
export const isOnboardingPending = (userId: string | undefined): boolean =>
    userId !== undefined && getOnboardingPending(userId);

/**
 * KB USR-111: runs `open` now when no first-run step is open, otherwise once the steps end (an
 * overlay that opens by itself waits; it is not dropped). Returns a cancel for a wait not yet run.
 */
export const whenOnboardingClosed = (open: () => void): (() => void) => {
    if (!useOnboardingStore.getState().isOpen) {
        open();
        return () => undefined;
    }
    const unsubscribe = useOnboardingStore.subscribe(state => {
        if (!state.isOpen) {
            unsubscribe();
            open();
        }
    });

    return unsubscribe;
};
