// The rows of a blocked leave, kick or deletion (#1076, KB BAL-036/BAL-037): one row per person
// the signed-in user has a blocking debt with (Settle up), and one per pair of two other users
// (read-only: only they can settle it).
import { balanceDirection } from 'entities/balance';
import type { BlockingDebt, Group, GroupUser } from 'entities/groups';
import { type Money, negate } from 'shared/money';

/** A blocking debt between the signed-in user and `counterpartId`. */
export interface SelfBlockingRow {
    readonly kind: 'self';
    readonly key: string;
    readonly counterpartId: string;
    /** Undefined for a former member (not in the group detail). */
    readonly user: GroupUser | undefined;
    /** The signed-in user's nets with them: `> 0` they owe you, `< 0` you owe them. */
    readonly nets: readonly Money[];
    /** Settled while the confirm was open: the row stays, marked settled, until it closes. */
    readonly isSettled: boolean;
}

/** A blocking debt between two other users (from the 409 only). */
export interface OthersBlockingRow {
    readonly kind: 'others';
    readonly key: string;
    readonly debtorId: string;
    readonly creditorId: string;
    readonly debtor: GroupUser | undefined;
    readonly creditor: GroupUser | undefined;
    /** Positive amounts the debtor owes the creditor, one per currency. */
    readonly amounts: readonly Money[];
}

export type BlockingRow = SelfBlockingRow | OthersBlockingRow;

/** The 409 of the last attempt and the group as it was then. */
export interface ServerRejection {
    readonly debts: readonly BlockingDebt[];
    /** The group object shown at the rejection: a newer one means the balances were read again. */
    readonly group: Group;
}

interface BuildParams {
    group: Group;
    selfId: string;
    /** The blocking debts the client found (`selfBlockingDebts`). */
    clientDebts: readonly BlockingDebt[];
    /** Counterparts that blocked earlier while the confirm was open (kept as settled rows). */
    seenCounterpartIds: readonly string[];
    rejection: ServerRejection | null;
}

const counterpartOf = (debt: BlockingDebt, selfId: string): string | null => {
    if (debt.debtorId === selfId) {
        return debt.creditorId;
    }
    return debt.creditorId === selfId ? debt.debtorId : null;
};

const signedNet = (debt: BlockingDebt, selfId: string): Money =>
    debt.creditorId === selfId ? debt.amount : negate(debt.amount);

const liveNets = (group: Group, memberId: string): Money[] | null => {
    const member = group.members.find(({ user }) => user.id === memberId);

    if (!member) {
        return null;
    }
    return Object.values(member.balancesByCurrency)
        .map(({ net }) => net)
        .filter(net => balanceDirection(net) !== 'settled');
};

/**
 * The rows, the signed-in user's first. A row of the user's own comes from the client's check, the
 * 409 or an earlier blocking state of this open confirm; its amounts are the group's live balances,
 * except right after a 409 (until the group is read again) and for a former member, whose debt
 * only the 409 knows.
 */
export const buildBlockingRows = ({
    group,
    selfId,
    clientDebts,
    seenCounterpartIds,
    rejection,
}: BuildParams): BlockingRow[] => {
    const usersById = new Map(group.members.map(({ user }) => [user.id, user]));
    const counterpartIds: string[] = [...seenCounterpartIds];
    const serverNets = new Map<string, Money[]>();
    const othersByPair = new Map<string, OthersBlockingRow>();
    const addCounterpart = (id: string) => {
        if (!counterpartIds.includes(id)) {
            counterpartIds.push(id);
        }
    };

    clientDebts.forEach(debt => {
        const id = counterpartOf(debt, selfId);

        if (id) {
            addCounterpart(id);
        }
    });

    rejection?.debts.forEach(debt => {
        const id = counterpartOf(debt, selfId);

        if (id) {
            addCounterpart(id);
            serverNets.set(id, [...(serverNets.get(id) ?? []), signedNet(debt, selfId)]);
            return;
        }
        const key = `${debt.debtorId}>${debt.creditorId}`;
        const row = othersByPair.get(key);

        othersByPair.set(key, {
            kind: 'others',
            key,
            debtorId: debt.debtorId,
            creditorId: debt.creditorId,
            debtor: usersById.get(debt.debtorId),
            creditor: usersById.get(debt.creditorId),
            amounts: [...(row?.amounts ?? []), debt.amount],
        });
    });

    // Right after a 409 the shown balances may be older than the server's: its amounts count until
    // the group is read again (a new object).
    const isRejectionCurrent = rejection !== null && rejection.group === group;
    const selfRows = counterpartIds.map((id): SelfBlockingRow => {
        const live = liveNets(group, id);
        const fromServer = serverNets.get(id) ?? [];
        const nets =
            live === null || (isRejectionCurrent && fromServer.length > 0) ? fromServer : live;

        return {
            kind: 'self',
            key: id,
            counterpartId: id,
            user: usersById.get(id),
            nets,
            isSettled: nets.length === 0,
        };
    });

    return [...selfRows, ...othersByPair.values()];
};

/** The rows that still block: unsettled rows of the user's own and every pair of others. */
export const countBlockingRows = (rows: readonly BlockingRow[]): number =>
    rows.filter(row => row.kind === 'others' || !row.isSettled).length;
