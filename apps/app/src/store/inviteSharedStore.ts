import { create } from 'zustand';

import { LS_KEY_INVITE_SHARED_GROUPS } from 'constants/localstorage';
import {
    getInviteSharedGroups,
    setInviteSharedGroups,
    subscribeTabUserId,
} from 'helpers/localStorage';

/**
 * #1213: the groups whose invite link the user shared or copied on this device. The Get started
 * guide of a group's waiting state says "Link shared, waiting for someone to join" only for them,
 * not after Skip for now. Persisted (it survives a reload) and shared by the tabs of the device;
 * holds group ids only, never the link or its token.
 */
export interface InviteSharedStore {
    groupIds: string[];
    /** The group's invite link was shared or copied (a real success, not a cancel or a failure). */
    markShared: (groupId: string) => void;
    /** Sign-out and account switch: nothing of the previous user stays. */
    reset: () => void;
}

export const useInviteSharedStore = create<InviteSharedStore>(set => ({
    groupIds: getInviteSharedGroups(),
    markShared: groupId => {
        // Read-merge-write: another tab's marks since this tab last read the list are kept.
        const stored = getInviteSharedGroups().filter(id => id !== groupId);

        set({ groupIds: setInviteSharedGroups([...stored, groupId]) });
    },
    reset: () => {
        set({ groupIds: setInviteSharedGroups([]) });
    },
}));

const reloadFromStorage = (): void => {
    useInviteSharedStore.setState({ groupIds: getInviteSharedGroups() });
};

// Another tab's mark or reset (its sign-out, account switch), or a cleared storage (`key` null).
const onStorage = (event: StorageEvent): void => {
    if (event.key === LS_KEY_INVITE_SHARED_GROUPS || event.key === null) {
        reloadFromStorage();
    }
};

if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
}

// This tab's user changed (a sign-in, a switch, a sign-out): the state is read again, so a tab
// does not keep a list that another tab's sign-out already removed from storage.
subscribeTabUserId(reloadFromStorage);

/** The group's invite link was shared or copied on this device. */
export const selectIsInviteShared =
    (groupId: string) =>
    (state: InviteSharedStore): boolean =>
        state.groupIds.includes(groupId);
