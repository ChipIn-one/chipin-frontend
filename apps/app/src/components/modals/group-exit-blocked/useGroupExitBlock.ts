// The blocked state of the leave, kick and delete confirms (#1076, KB BAL-036/BAL-037): found up
// front from the group's balances and the known users, and from the 409 of a rejected attempt
// (a race). The rows follow the group's live balances, so a settle-up made from a row unblocks
// the action without reopening anything.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { type Group, groupsKeys, readBlockingDebts, selfBlockingDebts } from 'entities/groups';
import { usersKeys } from 'entities/users';
import { useKnownUsers } from 'hooks/useKnownUsers';
import { useSelfUser } from 'hooks/useSelfUser';

import {
    type BlockingRow,
    buildBlockingRows,
    countBlockingRows,
    type ServerRejection,
} from './blockingRows';

/** Which debts block: leave and delete the user's own with anyone, kick only with the member. */
export type GroupExitScope =
    { kind: 'leave' } | { kind: 'delete' } | { kind: 'kick'; memberId: string };

/**
 * `checking`: the known users are still loading and the user has debts in scope (the action waits);
 * `blocked`: a row still blocks; `unblocked`: every row was settled while the confirm was open;
 * `clear`: nothing blocks.
 */
export type GroupExitBlockStatus = 'checking' | 'blocked' | 'unblocked' | 'clear';

export interface GroupExitBlock {
    status: GroupExitBlockStatus;
    rows: readonly BlockingRow[];
    /** Rows that still block (the count hint). */
    remaining: number;
    /** The rows came from a rejected attempt (the "balances just changed" banner). */
    isRejected: boolean;
    /**
     * Maps a failed attempt: a readable 409 `GROUP.UNSETTLED_DEBTS_WITH_NON_KNOWN_USERS` becomes
     * the blocked state (true; no toast) and the group and known users are read again; anything
     * else is left to the caller (false).
     */
    handleRejection: (error: unknown) => boolean;
}

const NO_IDS: readonly string[] = [];

export const useGroupExitBlock = (
    group: Group,
    scope: GroupExitScope,
    isOpened: boolean,
): GroupExitBlock => {
    const client = useQueryClient();
    const selfId = useSelfUser()?.id;
    const { friends, isLoading: isFriendsLoading } = useKnownUsers();
    const [seenCounterpartIds, setSeenCounterpartIds] = useState<readonly string[]>(NO_IDS);
    const [rejection, setRejection] = useState<ServerRejection | null>(null);
    const [wasOpened, setWasOpened] = useState(isOpened);

    // A closed confirm forgets its rows: the next open checks again.
    if (wasOpened !== isOpened) {
        setWasOpened(isOpened);

        if (!isOpened) {
            setSeenCounterpartIds(NO_IDS);
            setRejection(null);
        }
    }

    const counterpartIds = scope.kind === 'kick' ? new Set([scope.memberId]) : undefined;
    // Without the known users nothing is guessed: only the 409 blocks then.
    const clientDebts =
        selfId && friends
            ? selfBlockingDebts(
                  group,
                  selfId,
                  new Set(friends.map(({ user }) => user.id)),
                  counterpartIds,
              )
            : [];
    const newIds = clientDebts
        .map(debt => (debt.debtorId === selfId ? debt.creditorId : debt.debtorId))
        .filter((id, index, ids) => ids.indexOf(id) === index && !seenCounterpartIds.includes(id));

    if (isOpened && newIds.length > 0) {
        setSeenCounterpartIds([...seenCounterpartIds, ...newIds]);
    }

    const rows =
        isOpened && selfId
            ? buildBlockingRows({ group, selfId, clientDebts, seenCounterpartIds, rejection })
            : [];
    const remaining = countBlockingRows(rows);
    // Only a user with debts in scope waits for the known users.
    const hasDebtsInScope =
        selfId !== undefined &&
        selfBlockingDebts(group, selfId, new Set(), counterpartIds).length > 0;
    const isChecking = isOpened && rows.length === 0 && isFriendsLoading && hasDebtsInScope;
    let status: GroupExitBlockStatus = 'clear';

    if (isChecking) {
        status = 'checking';
    } else if (remaining > 0) {
        status = 'blocked';
    } else if (rows.length > 0) {
        status = 'unblocked';
    }

    const handleRejection = (error: unknown): boolean => {
        const debts = readBlockingDebts(error);

        if (!debts) {
            return false;
        }
        setRejection({ debts, group });
        void client.invalidateQueries({ queryKey: groupsKeys.detail(group.id) });
        void client.invalidateQueries({ queryKey: usersKeys.known() });
        return true;
    };

    return { status, rows, remaining, isRejected: rejection !== null, handleRejection };
};
