import { create } from 'zustand';

import {
    getInviteSharedGroups,
    INVITE_SHARED_GROUPS_LIMIT,
    setInviteSharedGroups,
} from 'helpers/localStorage';

/**
 * #1213: the groups whose invite link the user shared or copied on this device. The Get started
 * guide of a group's waiting state says "Link shared, waiting for someone to join" only for them,
 * not after Skip for now. Persisted (it survives a reload); holds group ids only, never the link or
 * its token.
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
        set(state => {
            const groupIds = [...state.groupIds.filter(id => id !== groupId), groupId].slice(
                -INVITE_SHARED_GROUPS_LIMIT,
            );
            setInviteSharedGroups(groupIds);

            return { groupIds };
        });
    },
    reset: () => {
        setInviteSharedGroups([]);
        set({ groupIds: [] });
    },
}));

/** The group's invite link was shared or copied on this device. */
export const selectIsInviteShared =
    (groupId: string) =>
    (state: InviteSharedStore): boolean =>
        state.groupIds.includes(groupId);
