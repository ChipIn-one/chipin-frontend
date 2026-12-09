// The ledger entity mutations (spec 03 §2.1, §6 row 6): create and update an expense, create a
// settlement (settle-up), delete a ledger entry (an expense or a settlement: one endpoint, spec 03
// §2.9). Online only: no outbox, no retry, and the hooks refuse them offline before `mutate`. The
// keys are the online set of spec 03 §2.1; the outbox set of an expense is `./outbox.ts` (03-15a,
// behind `VITE_FEATURE_OFFLINE_WRITES`).
//
// Nothing is written into a cache here (the server is the source of truth for finances): once a
// sent write settles, what shows the entry is read again. Until every view of the entry is a
// query (the dashboard, the groups, the friends), that refresh is passed in
// (`LedgerWriteEffects`): entities never import `store`. A successful write settles when the
// refresh has; a failed one rejects at once and its refresh runs on its own. A write whose auth
// session has ended (a sign-out, an account switch, an expired session) refreshes nothing.
import type { QueryClient } from '@tanstack/react-query';
import { mutationOptions } from '@tanstack/react-query';

import { isAuthSessionCurrent } from 'helpers/authSession';
import { api, InvalidPathSegmentError } from 'shared/api/client';
import { MoneyWireError } from 'shared/money';
import type { RecreateClaimRef } from 'shared/offline/outboxStore';
import { isUserCacheClient } from 'shared/offline/userCaches';

import type { ExpenseBaseSplit } from '../model/recreateExpense';
import { toCreateLedgerEntryWire, toExpensePatchWire } from '../model/toExpenseWire';
import { type SettlementDraft, toSettleUpWire } from '../model/toSettleUpWire';
import type { ExpenseDraft, ExpensePatch } from '../model/types';

export const ledgerOnlineMutationKeys = {
    createEntry: ['ledger', 'online', 'createEntry'],
    updateEntry: ['ledger', 'online', 'updateEntry'],
    deleteEntry: ['ledger', 'online', 'deleteEntry'],
} as const;

/** The variables of a ledger write: the auth session it was made in, checked before a refresh. */
interface SessionBound {
    /** `getAuthSessionVersion()` when the write was made. */
    sessionVersion: number;
}

/** Where the written entry shows: what is read again after the write. */
export interface LedgerWriteContext {
    /** The entry's group; without it the entry is between two friends. */
    groupId?: string;
    /** The root activity of the open activity history, if the write was made from it. */
    parentActivityId?: string;
    /** The written entry, when its id is known: `ledger.entry(id)` is read again (§2.2). */
    entryId?: string;
    /**
     * A new entry: the user's own last selected currencies (overall, and in its group or with its
     * known user) may have changed, so the next new expense reads them again (KB EXP-073).
     */
    isCreate?: boolean;
}

export interface CreateExpenseParams {
    expense: ExpenseDraft;
    parentActivityId?: string;
    /**
     * §2.7: the client entry id made when the form opened; only the outbox path sends it (an
     * online create never carries an `id`).
     */
    clientEntryId?: string;
    /**
     * #1274 S4: the claim of the "Add as new" save; a queued create discards the claimed failed
     * edit in its own append write. The online path ignores it.
     */
    recreates?: RecreateClaimRef;
}

export interface CreateSettlementParams {
    settlement: SettlementDraft;
}

export interface UpdateExpenseParams extends LedgerWriteContext {
    entryId: string;
    entry: ExpensePatch;
    /**
     * Spec 03 §2.6: saved from a form opened on the entry's conflict draft; a queued edit then
     * replaces the draft in its append write (otherwise the draft is kept). The online path ignores it.
     */
    replacesConflictDraft?: boolean;
    /**
     * KB NET-009 (#1140): the split of the expense as the edit form opened it; the outbox keeps its
     * shares in the op's snapshot (for "Add as new"). The online path ignores it.
     */
    baseSplit?: ExpenseBaseSplit;
}

export interface DeleteLedgerEntryParams extends LedgerWriteContext {
    entryId: string;
}

export type CreateExpenseVariables = CreateExpenseParams & SessionBound;
export type CreateSettlementVariables = CreateSettlementParams & SessionBound;
export type UpdateExpenseVariables = UpdateExpenseParams & SessionBound;
export type DeleteLedgerEntryVariables = DeleteLedgerEntryParams & SessionBound;

/**
 * What the caller's stores and caches do after a ledger write, only while its session is current.
 * `client` is the write's own client: the user's cache client that its session check passed.
 */
export interface LedgerWriteEffects {
    /** Reads again what shows the entry, after a successful write; the write settles when it has. */
    onEntryWritten: (context: LedgerWriteContext, client: QueryClient) => Promise<void>;
    /**
     * Reads again what may be stale after a sent write failed. Not awaited: the failure reaches
     * the caller at once (offline this refresh waits for the reconnect).
     */
    onWriteFailed: (context: LedgerWriteContext, client: QueryClient) => Promise<void>;
}

const ONLINE_WRITE = { networkMode: 'online', retry: false } as const;

// The write's session is over once the auth session changed (sign-out, sign-in, expiry) or its
// client stopped being a user's cache. Since #641 a refreshed token of another user (another tab
// switched the account) also moves the session version; the client check is defence in depth.
const isCurrent = (client: QueryClient, { sessionVersion }: SessionBound): boolean =>
    isAuthSessionCurrent(sessionVersion) && isUserCacheClient(client);

// A write that failed before its request existed (an amount that cannot be written, an invalid
// path segment) changed nothing on the server.
const wasNeverSent = (error: Error | null): boolean =>
    error instanceof MoneyWireError || error instanceof InvalidPathSegmentError;

// Runs on settle (spec 03 §2.1): after a success, and after a rejected or unanswered request too
// (a 404/409 means the entry on screen is stale; a timed-out write may be committed). A failed
// refresh does not change the write's outcome (the feeds reload on their next focus or mount).
// Only a successful write waits for its refresh: after a network drop the refresh is paused until
// the reconnect, and the failure must not wait with it.
const refreshAfterWrite = (
    effects: LedgerWriteEffects,
    client: QueryClient,
    error: Error | null,
    variables: SessionBound,
    context: LedgerWriteContext,
): Promise<void> | undefined => {
    if (!isCurrent(client, variables) || wasNeverSent(error)) {
        return undefined;
    }
    if (error) {
        void effects.onWriteFailed(context, client).catch(() => undefined);
        return undefined;
    }
    return effects.onEntryWritten(context, client).catch(() => undefined);
};

/** `POST /ledger/entries` (an expense, no `id` in the body, spec 03 §2.7); a success settles once its views reloaded. */
export const createExpenseMutationOptions = (effects: LedgerWriteEffects) =>
    mutationOptions<void, Error, CreateExpenseVariables>({
        ...ONLINE_WRITE,
        mutationKey: ledgerOnlineMutationKeys.createEntry,
        mutationFn: ({ expense }) =>
            api('post', '/ledger/entries', { body: toCreateLedgerEntryWire(expense) }).then(
                () => undefined,
            ),
        onSettled: (_data, error, variables, _context, { client }) =>
            refreshAfterWrite(effects, client, error, variables, {
                groupId: variables.expense.groupId,
                parentActivityId: variables.parentActivityId,
                isCreate: true,
            }),
    });

/** `POST /ledger/entries` (a settlement, no `id`); a success settles once its views reloaded. */
export const createSettlementMutationOptions = (effects: LedgerWriteEffects) =>
    mutationOptions<void, Error, CreateSettlementVariables>({
        ...ONLINE_WRITE,
        mutationKey: ledgerOnlineMutationKeys.createEntry,
        mutationFn: ({ settlement }) =>
            api('post', '/ledger/entries', { body: toSettleUpWire(settlement) }).then(
                () => undefined,
            ),
        onSettled: (_data, error, variables, _context, { client }) =>
            refreshAfterWrite(effects, client, error, variables, {
                groupId: variables.settlement.groupId,
                isCreate: true,
            }),
    });

/** `PATCH /ledger/entries/{id}` (an expense); a success settles once its views reloaded. */
export const updateExpenseMutationOptions = (effects: LedgerWriteEffects) =>
    mutationOptions<void, Error, UpdateExpenseVariables>({
        ...ONLINE_WRITE,
        mutationKey: ledgerOnlineMutationKeys.updateEntry,
        mutationFn: ({ entryId, entry }) =>
            api('patch', '/ledger/entries/{id}', {
                params: { id: entryId },
                body: { type: 'EXPENSE', expense: toExpensePatchWire(entry) },
            }).then(() => undefined),
        onSettled: (_data, error, variables, _context, { client }) =>
            refreshAfterWrite(effects, client, error, variables, {
                groupId: variables.groupId,
                parentActivityId: variables.parentActivityId,
                entryId: variables.entryId,
            }),
    });

/** `DELETE /ledger/entries/{id}` (an expense or a settlement); a success settles once its views reloaded. */
export const deleteLedgerEntryMutationOptions = (effects: LedgerWriteEffects) =>
    mutationOptions<void, Error, DeleteLedgerEntryVariables>({
        ...ONLINE_WRITE,
        mutationKey: ledgerOnlineMutationKeys.deleteEntry,
        mutationFn: ({ entryId }) =>
            api('delete', '/ledger/entries/{id}', { params: { id: entryId } }).then(
                () => undefined,
            ),
        onSettled: (_data, error, variables, _context, { client }) =>
            refreshAfterWrite(effects, client, error, variables, {
                groupId: variables.groupId,
                parentActivityId: variables.parentActivityId,
                entryId: variables.entryId,
            }),
    });
