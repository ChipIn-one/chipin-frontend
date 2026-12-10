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
import { api, ApiError, InvalidPathSegmentError } from 'shared/api/client';
import { MoneyWireError } from 'shared/money';
import type { RecreateClaimRef } from 'shared/offline/outboxStore';
import { isUserCacheClient } from 'shared/offline/userCaches';

import { type ExpenseBaseSplit, isDifferentReplay } from '../model/recreateExpense';
import { toCreateLedgerEntryWire, toExpensePatchWire } from '../model/toExpenseWire';
import { readLedgerEntry } from '../model/toLedgerEntry';
import { type SettlementDraft, toSettleUpWire } from '../model/toSettleUpWire';
import type { ExpenseDraft, ExpensePatch } from '../model/types';

import { capabilitiesQueryOptions } from './queries';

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
     * §2.7: the client entry id made when the form opened. The outbox path sends it; the online
     * path only for an "Add as new" create (`recreates`, #1274 S4: `recreatedEntryId`).
     */
    clientEntryId?: string;
    /**
     * #1274 S4: the claim of the "Add as new" save; a queued create discards the claimed failed
     * edit in its own append write. Online the create then carries `clientEntryId` as its `id`
     * (EXP-008), so a repeated create of the same failed edit adds nothing.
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

// §2.7: `id` only while the backend has `ledger.clientEntryId`. R4 N-2: an "Add as new" create
// reads the capabilities when they are not cached yet (a failed read: no `id`), so a cold cache
// does not drop its id. R5: one attempt, so a failing read does not hold the save in retries.
const hasClientEntryIds = (client: QueryClient): Promise<boolean> =>
    client.ensureQueryData({ ...capabilitiesQueryOptions(), retry: false }).then(
        capabilities => capabilities.includes('ledger.clientEntryId'),
        () => false,
    );

/**
 * #1274 S4 (R3 S-2): an "Add as new" create whose `id` (`recreatedEntryId`) names an expense that
 * was created and deleted since (EXP-008, 410 `LEDGER.ENTRY_DELETED`): it was added earlier,
 * nothing is created again. Only a request that carried the `id` is answered so (R4 N-1).
 */
export class RecreatedEntryDeletedError extends Error {
    override readonly name = 'RecreatedEntryDeletedError';
    readonly cause: unknown;

    constructor(cause: unknown) {
        super('The expense of this "Add as new" was added earlier and deleted since');
        this.cause = cause;
    }
}

/** Whether a create was refused as `RecreatedEntryDeletedError`. */
export const isRecreatedEntryDeleted = (error: unknown): boolean =>
    error instanceof RecreatedEntryDeletedError;

const isEntryDeleted = (error: unknown): boolean =>
    error instanceof ApiError && error.status === 410 && error.code === 'LEDGER.ENTRY_DELETED';

/** The answer of an online expense create. */
export interface CreateExpenseAnswer {
    /**
     * #1274 R4 SF-1: the create carried an `id` and was answered with another stored expense (a
     * 200 replay of an earlier create of that id, `isDifferentReplay`): nothing new was created.
     */
    readonly isDifferentReplay: boolean;
}

/**
 * `POST /ledger/entries` (an expense); a success settles once its views reloaded. No `id` in the
 * body (spec 03 §2.7), except for an "Add as new" create (`recreates`, #1274 S4): its derived id
 * makes it idempotent (EXP-008: a repeat answers 200 with the stored entry, a success here; one
 * that differs from this form says so, R4 SF-1, and its views read again are the stored entry's).
 */
export const createExpenseMutationOptions = (effects: LedgerWriteEffects) =>
    mutationOptions<CreateExpenseAnswer & { groupId?: string }, Error, CreateExpenseVariables>({
        ...ONLINE_WRITE,
        mutationKey: ledgerOnlineMutationKeys.createEntry,
        mutationFn: async ({ expense, clientEntryId, recreates }, { client }) => {
            const sendsId =
                recreates !== undefined &&
                clientEntryId !== undefined &&
                (await hasClientEntryIds(client));
            const wire = await api('post', '/ledger/entries', {
                body: toCreateLedgerEntryWire(expense, sendsId ? { clientEntryId } : {}),
            }).catch((error: unknown) => {
                throw sendsId && isEntryDeleted(error)
                    ? new RecreatedEntryDeletedError(error)
                    : error;
            });
            const entry = readLedgerEntry(wire);
            const isReplay =
                sendsId &&
                isDifferentReplay(entry, {
                    groupId: expense.groupId ?? null,
                    amount: expense.amount,
                    payerId: expense.payerId,
                    participantIds: expense.participantIds,
                });
            // R4 SF-1: a replay's views are the stored entry's (its group), not the form's.
            const groupId = isReplay ? (entry?.groupId ?? undefined) : expense.groupId;

            return { isDifferentReplay: isReplay, ...(groupId !== undefined && { groupId }) };
        },
        onSettled: (data, error, variables, _context, { client }) =>
            refreshAfterWrite(effects, client, error, variables, {
                groupId: data ? data.groupId : variables.expense.groupId,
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
