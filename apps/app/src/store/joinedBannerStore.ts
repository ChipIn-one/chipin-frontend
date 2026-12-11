import { create } from 'zustand';

import { LS_KEY_JOINED_BANNER_DISMISSED } from 'constants/localstorage';
import {
    getJoinedBannerDismissedGroups,
    setJoinedBannerDismissedGroups,
    subscribeTabUserId,
} from 'helpers/localStorage';

/**
 * #1289 (Q6 A): the groups whose "someone joined" banner (#1180 board f) the user closed on this
 * device. A closed banner stays closed for that group; it is gone anyway once the first expense
 * exists. Persisted (it survives a reload) and shared by the tabs of the device; group ids only.
 */
export interface JoinedBannerStore {
    groupIds: string[];
    /** The user closed the group's joined banner. */
    dismiss: (groupId: string) => void;
    /** Sign-out and account switch: nothing of the previous user stays. */
    reset: () => void;
}

export const useJoinedBannerStore = create<JoinedBannerStore>(set => ({
    groupIds: getJoinedBannerDismissedGroups(),
    dismiss: groupId => {
        // Read-merge-write: another tab's dismissals since this tab last read the list are kept.
        const stored = getJoinedBannerDismissedGroups().filter(id => id !== groupId);

        set({ groupIds: setJoinedBannerDismissedGroups([...stored, groupId]) });
    },
    reset: () => {
        set({ groupIds: setJoinedBannerDismissedGroups([]) });
    },
}));

const reloadFromStorage = (): void => {
    useJoinedBannerStore.setState({ groupIds: getJoinedBannerDismissedGroups() });
};

// Another tab's dismissal or reset (its sign-out, account switch), or a cleared storage (`key` null).
const onStorage = (event: StorageEvent): void => {
    if (event.key === LS_KEY_JOINED_BANNER_DISMISSED || event.key === null) {
        reloadFromStorage();
    }
};

if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
}

// This tab's user changed (a sign-in, a switch, a sign-out): the state is read again.
subscribeTabUserId(reloadFromStorage);

/** The group's joined banner was closed on this device. */
export const selectIsJoinedBannerDismissed =
    (groupId: string) =>
    (state: JoinedBannerStore): boolean =>
        state.groupIds.includes(groupId);
