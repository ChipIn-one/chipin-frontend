// Leave, kick and group deletion are rejected while a group debt with a user who is not a known
// user remains (KB BAL-036). The 409 lists those debts (BAL-037); the client also finds the
// signed-in user's own ones up front from the group's balances and the known users (#1076).
import { balanceDirection } from 'entities/balance';
import { ApiError, GROUP_UNSETTLED_DEBTS_CODE } from 'shared/lib/apiError';
import type { Money } from 'shared/money';
import { abs, currencyCode, isWireAmount, moneyFromWire, sign } from 'shared/money';

import type { Group } from './types';

/** One blocking debt: `debtor` owes `creditor` the positive `amount` in the group. */
export interface BlockingDebt {
    readonly debtorId: string;
    readonly creditorId: string;
    readonly amount: Money;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const readBlockingDebt = (item: unknown): BlockingDebt | null => {
    if (!isRecord(item)) {
        return null;
    }
    const { debtorId, creditorId, amount, currency } = item;

    if (
        typeof debtorId !== 'string' ||
        typeof creditorId !== 'string' ||
        debtorId === '' ||
        creditorId === '' ||
        debtorId === creditorId ||
        typeof currency !== 'string' ||
        !isWireAmount(amount)
    ) {
        return null;
    }
    let money: Money;

    try {
        money = moneyFromWire(amount, currencyCode(currency));
    } catch {
        // An unreadable amount or currency: the caller falls back to the generic error.
        return null;
    }
    return sign(money) > 0 ? { debtorId, creditorId, amount: money } : null;
};

/**
 * The blocking debts of a rejected leave, kick or deletion (BAL-037), or null when `error` is not
 * that rejection or its list is missing, empty or has an unreadable entry: the caller then shows
 * the generic error.
 */
export const readBlockingDebts = (error: unknown): readonly BlockingDebt[] | null => {
    if (
        !(error instanceof ApiError) ||
        error.status !== 409 ||
        error.code !== GROUP_UNSETTLED_DEBTS_CODE ||
        !Array.isArray(error.blockingDebts) ||
        error.blockingDebts.length === 0
    ) {
        return null;
    }
    const debts: BlockingDebt[] = [];

    for (const item of error.blockingDebts) {
        const debt = readBlockingDebt(item);

        if (!debt) {
            return null;
        }
        debts.push(debt);
    }
    return debts;
};

/**
 * The signed-in user's own group debts with active members who are not their known users, as the
 * group shows them (`balancesByCurrency`): what blocks their leave (BAL-036). `counterpartIds`
 * narrows them to some members (a kick: the kicked member). Former members are not in the group
 * detail, so their debts come only from the 409.
 */
export const selfBlockingDebts = (
    group: Group,
    selfId: string,
    knownUserIds: ReadonlySet<string>,
    counterpartIds?: ReadonlySet<string>,
): BlockingDebt[] => {
    const debts: BlockingDebt[] = [];

    for (const member of group.members) {
        const memberId = member.user.id;

        if (
            memberId === selfId ||
            knownUserIds.has(memberId) ||
            (counterpartIds && !counterpartIds.has(memberId))
        ) {
            continue;
        }
        for (const { net } of Object.values(member.balancesByCurrency)) {
            const direction = balanceDirection(net);

            if (direction === 'settled') {
                continue;
            }
            // `net > 0`: the member owes you.
            debts.push(
                direction === 'owed'
                    ? { debtorId: memberId, creditorId: selfId, amount: net }
                    : { debtorId: selfId, creditorId: memberId, amount: abs(net) },
            );
        }
    }
    return debts;
};
