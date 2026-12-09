// The outbox overlay (spec 03 §2.2, §2.5, 03-16a part B): this tab's view of the persisted queue
// for the UI (`OutboxSheet`, the header badge, the balance caption, the expense history). It is
// the last read of the keys (re-read on the `changed` ping), with each pending op's status from
// the drain tab. Its actions are the outbox's own: Retry adds failed ops to `retryRequested`, a
// discard is refused by the store for an op being sent (a create's, for its whole entry). Flag
// off: a constant empty view, no subscription, nothing read.
import { useSyncExternalStore } from 'react';
import type { QueryClient } from '@tanstack/react-query';

import type { Money } from 'shared/money';
import { isOfflineWritesFlagOn } from 'shared/offline/offlineWrites';
import {
    discardOutboxEntry,
    discardOutboxOps,
    discardOutboxOpsOfEntry,
    outboxOpStatus,
    retryOutboxOps,
} from 'shared/offline/outboxDrain';
import { isStoragePersisted } from 'shared/offline/outboxRegistry';
import {
    claimRecreate,
    type DiscardResult,
    type EntryOpsFallback,
    failedEntryIds,
    failedOutboxOps,
    type FailedReason,
    isPendingRemoval,
    isRetryRequested,
    onOutboxChange,
    outboxChangeRevision,
    outboxConflictDrafts,
    type OutboxKind,
    type OutboxOpBase,
    outboxOwner,
    type OutboxRestore,
    outboxRestoreState,
    outboxSendingOpId,
    pendingOutboxOps,
    RECREATE_CLAIM_TTL_MS,
    recreateClaimOf,
    type RecreateClaimRef,
    releaseRecreateClaim,
    unreadableOutboxCount,
} from 'shared/offline/outboxStore';

import { pendingExpenseAmount, pendingExpenseShare } from '../model/pendingShare';
import {
    cachedExpenseSnapshot,
    fromExpenseSnapshotWire,
    recreatedExpenseDraft,
} from '../model/recreateExpense';
import { type ExpensePatchWire, fromExpensePatchWire } from '../model/toExpenseWire';
import type { ExpenseDraft, LedgerEntry } from '../model/types';

import { type LedgerOutboxOp, LedgerOutboxOpSchema, type UpdateExpenseOp } from './outbox';
import { ledgerKeys } from './queries';

/**
 * A pending op's status: claimed (`sending`), held behind a failed record of its entry
 * (`blocked`, D29), its run's last status, or none yet (`queued`).
 */
export type OutboxItemStatus =
    | 'queued'
    | 'sending'
    | 'blocked'
    | 'waiting-network'
    | 'server-unavailable'
    | 'sign-in-required'
    | 'update-required'
    | 'failed-unsaved';

interface OutboxItemBase {
    readonly opId: string;
    readonly entryId: string;
    readonly kind: OutboxKind;
    /** The expense's description, when the op carries one. */
    readonly description: string | null;
    /** A create's amount. */
    readonly amount: Money | null;
    /** A create's share of the signed-in user (§3, D20). */
    readonly share: Money | null;
    /**
     * The other ops of the entry as last read, for the confirmation of a create's Cancel ("and N
     * related edits"); the store decides the cancelled group itself (C2-15). For a failed edit of
     * an expense deleted by someone else, the other edits of the entry, discarded with it (#1274
     * S3, `isEntryDiscardItem`). Empty for any other edit or a delete.
     */
    readonly relatedOpIds: readonly string[];
    /** Neither claimed nor sent (§2.5): a discard of it would be refused, so it is not offered. */
    readonly canCancel: boolean;
}

export interface PendingOutboxItem extends OutboxItemBase {
    readonly status: OutboxItemStatus;
}

export interface FailedOutboxItem extends OutboxItemBase {
    readonly reason: FailedReason;
    /** Its Retry was requested (by any tab) and has not settled. */
    readonly isRetrying: boolean;
    /** A readable expense op of this user that a Retry would send again. */
    readonly canRetry: boolean;
    /**
     * #1274 S4: until when (ms) an "Add as new" save (of any tab) holds this failed edit, as last
     * read; null when none does. Meanwhile neither "Add as new" nor Discard is offered.
     */
    readonly recreatingUntil: number | null;
}

/** A conflict draft (§2.6): the user's changes of an expense another member changed meanwhile. */
export interface ConflictDraftItem {
    readonly entryId: string;
    readonly groupId: string | null;
    /** The expense history the form reopens in ("Open my changes"); null: not reopenable there. */
    readonly parentActivityId: string | null;
    /** The changed description, when the draft has one. */
    readonly description: string | null;
    readonly createdAt: number;
}

export interface OutboxOverlay {
    /** This tab's `outboxRestore` (§1.6); `off` with the flag off or no outbox owner. */
    readonly restore: OutboxRestore | 'off';
    /** By `seq`. */
    readonly pending: readonly PendingOutboxItem[];
    readonly failed: readonly FailedOutboxItem[];
    /** Failed records this build cannot read (a newer app's): kept, never sent, no action. */
    readonly unreadableCount: number;
    /** §2.6, by `createdAt`. */
    readonly conflictDrafts: readonly ConflictDraftItem[];
    /** The entries with a conflict draft: their Edit opens the form on the draft. */
    readonly conflictDraftEntryIds: ReadonlySet<string>;
    /**
     * Pending, failed and unreadable records and the conflict drafts (what the limit counts): the
     * badge and the counter.
     */
    readonly count: number;
    readonly pendingCreates: ReadonlySet<string>;
    readonly pendingUpdatesByEntryId: ReadonlyMap<string, number>;
    /** Entries with a queued delete: their edit and delete are not offered again. */
    readonly pendingDeletes: ReadonlySet<string>;
    readonly statusByOpId: ReadonlyMap<string, OutboxItemStatus>;
    /**
     * The groups with a pending or failed op or a conflict draft (03-16b: unsent user intent too): a
     * group settle-up is refused while its expenses are queued (03-16a C). Unreadable records do not count (M2): they have no action, so they would
     * refuse it until another build sends them; the balance caption still counts them.
     */
    readonly queuedGroupIds: ReadonlySet<string>;
    /** §2.8 C3-10: the browser answered that it may evict the device's data. */
    readonly isStorageNotPersisted: boolean;
}

const EMPTY_OVERLAY: OutboxOverlay = {
    restore: 'off',
    pending: [],
    failed: [],
    unreadableCount: 0,
    conflictDrafts: [],
    conflictDraftEntryIds: new Set(),
    count: 0,
    pendingCreates: new Set(),
    pendingUpdatesByEntryId: new Map(),
    pendingDeletes: new Set(),
    statusByOpId: new Map(),
    queuedGroupIds: new Set(),
    isStorageNotPersisted: false,
};

const asLedgerOp = (op: OutboxOpBase): LedgerOutboxOp | null => {
    const parsed = LedgerOutboxOpSchema.safeParse(op);

    return parsed.success ? parsed.data : null;
};

// The op's group as stored (`LedgerOpFields.groupId`).
const groupIdOf = (op: unknown): string | null => {
    if (typeof op !== 'object' || op === null) {
        return null;
    }
    const groupId: unknown = Reflect.get(op, 'groupId');

    return typeof groupId === 'string' ? groupId : null;
};

const createAmount = (op: LedgerOutboxOp | null): Money | null =>
    op?.kind === 'createExpense' ? pendingExpenseAmount(op.draft) : null;

const descriptionOf = (op: LedgerOutboxOp | null): string | null => {
    switch (op?.kind) {
        case 'createExpense':
            return op.draft.description ?? null;
        case 'updateExpense':
            return op.patch.description ?? null;
        default:
            return null;
    }
};

// KB NET-009: a failed edit whose expense was deleted by someone else.
const isDeletedEdit = (op: OutboxOpBase, reason: FailedReason): boolean =>
    op.kind === 'updateExpense' && reason === 'deletedRemotely';

const recreatingUntilOf = (opId: string): number | null => {
    const claim = recreateClaimOf(opId);

    return claim ? claim.claimedAt + RECREATE_CLAIM_TTL_MS : null;
};

const buildOverlay = (): OutboxOverlay => {
    const owner = outboxOwner();

    if (owner === null) {
        return EMPTY_OVERLAY;
    }
    const pendingOps = pendingOutboxOps();
    const failedOps = failedOutboxOps();
    const sendingOpId = outboxSendingOpId();
    const allOps = [...pendingOps, ...failedOps.map(({ op }) => op)];
    const base = (op: OutboxOpBase): OutboxItemBase => {
        const ledgerOp = asLedgerOp(op);

        return {
            opId: op.opId,
            entryId: op.entryId,
            kind: op.kind,
            description: descriptionOf(ledgerOp),
            amount: createAmount(ledgerOp),
            share:
                ledgerOp?.kind === 'createExpense'
                    ? pendingExpenseShare(ledgerOp.draft, owner)
                    : null,
            relatedOpIds:
                op.kind === 'createExpense'
                    ? allOps
                          .filter(other => other.entryId === op.entryId && other.opId !== op.opId)
                          .map(other => other.opId)
                    : [],
            canCancel: op.opId !== sendingOpId && !isPendingRemoval(op.opId),
        };
    };
    const statusByOpId = new Map<string, OutboxItemStatus>();
    const blockedEntryIds = failedEntryIds();
    // #1274 R2 L1: the other failed ops of an expense deleted by someone else cannot be retried
    // (the store refuses them); only the deleted edit's own Discard or "Add as new" is offered.
    const deletedEntryIds = new Set(
        failedOps.filter(({ op, reason }) => isDeletedEdit(op, reason)).map(({ op }) => op.entryId),
    );
    const pending = pendingOps.map((op): PendingOutboxItem => {
        const remote = outboxOpStatus(op.opId);
        const status: OutboxItemStatus =
            op.opId === sendingOpId
                ? 'sending'
                : blockedEntryIds.has(op.entryId)
                  ? 'blocked'
                  : (remote ?? 'queued');

        statusByOpId.set(op.opId, status);
        return { ...base(op), status };
    });
    const failed = failedOps.map(({ op, reason }): FailedOutboxItem => ({
        ...base(op),
        ...(isDeletedEdit(op, reason) && {
            relatedOpIds: allOps
                .filter(
                    other =>
                        other.entryId === op.entryId &&
                        other.opId !== op.opId &&
                        other.kind !== 'deleteExpense',
                )
                .map(other => other.opId),
        }),
        reason,
        isRetrying: isRetryRequested(op.opId),
        recreatingUntil: recreatingUntilOf(op.opId),
        canRetry:
            reason !== 'unreadable' &&
            reason !== 'conflict' &&
            op.owner === owner &&
            asLedgerOp(op) !== null &&
            (isDeletedEdit(op, reason) || !deletedEntryIds.has(op.entryId)),
    }));
    const pendingUpdatesByEntryId = new Map<string, number>();
    const unreadableCount = unreadableOutboxCount();
    const conflictDrafts = outboxConflictDrafts().map((draft): ConflictDraftItem => ({
        entryId: draft.entryId,
        groupId: draft.groupId,
        parentActivityId: draft.parentActivityId,
        description: typeof draft.fields.description === 'string' ? draft.fields.description : null,
        createdAt: draft.createdAt,
    }));

    pendingOps
        .filter(op => op.kind === 'updateExpense')
        .forEach(op => {
            pendingUpdatesByEntryId.set(
                op.entryId,
                (pendingUpdatesByEntryId.get(op.entryId) ?? 0) + 1,
            );
        });

    return {
        restore: outboxRestoreState(owner),
        pending,
        failed,
        unreadableCount,
        conflictDrafts,
        conflictDraftEntryIds: new Set(conflictDrafts.map(({ entryId }) => entryId)),
        count: pending.length + failed.length + unreadableCount + conflictDrafts.length,
        pendingCreates: new Set(
            pendingOps.filter(op => op.kind === 'createExpense').map(op => op.entryId),
        ),
        pendingUpdatesByEntryId,
        pendingDeletes: new Set(
            pendingOps.filter(op => op.kind === 'deleteExpense').map(op => op.entryId),
        ),
        statusByOpId,
        queuedGroupIds: new Set([
            ...allOps.flatMap(op => groupIdOf(op) ?? []),
            ...conflictDrafts.flatMap(({ groupId }) => groupId ?? []),
        ]),
        isStorageNotPersisted: isStoragePersisted() === false,
    };
};

// One view per change: `useSyncExternalStore` needs the same object until the outbox changed.
let cached: { revision: number; overlay: OutboxOverlay } | null = null;

const readOverlay = (): OutboxOverlay => {
    const revision = outboxChangeRevision();

    if (cached?.revision !== revision) {
        cached = { revision, overlay: buildOverlay() };
    }
    return cached.overlay;
};

const readEmpty = (): OutboxOverlay => EMPTY_OVERLAY;

const subscribeNothing = (): (() => void) => () => undefined;

/**
 * `useOutboxOverlay()` of §2.2: the queue as this tab last read it, re-rendered on every change.
 * Flag off: the empty view, no subscription.
 */
export const useOutboxOverlay = (): OutboxOverlay => {
    const isOn = isOfflineWritesFlagOn();

    return useSyncExternalStore(
        isOn ? onOutboxChange : subscribeNothing,
        isOn ? readOverlay : readEmpty,
        readEmpty,
    );
};

const isEntryDiscardItem = (item: OutboxItemBase): boolean =>
    'reason' in item && item.kind === 'updateExpense' && item.reason === 'deletedRemotely';

// The failed op as this tab read it: the store's fallback when another tab removed it (#1274 L2).
const entryOpsFallback = (opId: string): EntryOpsFallback | undefined => {
    const failed = failedOutboxOps().find(({ op }) => op.opId === opId);

    return failed && { entryId: failed.op.entryId, seq: failed.op.seq };
};

/**
 * #1274 S3: the Discard of a failed edit whose expense was deleted by someone else takes the other
 * edits of the expense with it, all or nothing (one being sent refuses the Discard): the next one
 * would fail as deleted too and offer "Add as new" with the discarded changes. A queued delete of
 * the expense stays and ends as a no-op (204, or a 404) (#1274 S1).
 */
const discardDeletedEdit = (opId: string): Promise<DiscardResult> =>
    discardOutboxOpsOfEntry(opId, entryOpsFallback(opId), {
        keepDeletes: true,
        isAllOrNothing: true,
    });

/**
 * "Cancel operation" (§2.5). A create goes with every op of its entry, all or nothing, decided by
 * the store under the write lock (`discardOutboxEntry`); an edit or a delete alone. Resolves
 * whether the item was cancelled: false when it is being sent, already sent or gone (nothing of
 * a create's entry is cancelled then). A failed edit of an expense deleted by someone else goes
 * with the other edits of its entry (`discardDeletedEdit`, #1274 S3): done also when another tab
 * already removed it and nothing was refused (#1274 R2 L2). A cancelled create leaves no entry in
 * `ledger.entry(id)`; a cancelled edit's entry is read again (its optimistic patch is gone, R1 N4).
 */
export const discardOutboxItem = (client: QueryClient, item: OutboxItemBase): Promise<boolean> =>
    (item.kind === 'createExpense'
        ? discardOutboxEntry(item.opId)
        : isEntryDiscardItem(item)
          ? discardDeletedEdit(item.opId)
          : discardOutboxOps([item.opId])
    ).then(({ discarded, refused }) => {
        const isDiscarded = discarded.includes(item.opId);
        const queryKey = ledgerKeys.entry(item.entryId);
        const isDone = isEntryDiscardItem(item)
            ? refused.length === 0 &&
              (isDiscarded || !failedOutboxOps().some(({ op }) => op.opId === item.opId))
            : isDiscarded;

        if (isDiscarded && item.kind === 'createExpense') {
            client.removeQueries({ queryKey, exact: true });
        } else if (isDone) {
            void client.invalidateQueries({ queryKey, exact: true });
        }
        return isDone;
    });

/** "Retry" of a failed op (§2.5): resolves whether it was requested. */
export const retryOutboxItem = (item: FailedOutboxItem): Promise<boolean> =>
    retryOutboxOps([item.opId]).then(requested => requested.includes(item.opId));

/**
 * KB NET-009 (#1140): "Add as new" is offered for a failed edit whose expense was deleted by
 * someone else, when a Retry could send it (a readable op of this user).
 */
export const isRecreatableOutboxItem = (item: FailedOutboxItem): boolean =>
    item.kind === 'updateExpense' && item.reason === 'deletedRemotely' && item.canRetry;

/**
 * #1274 F2: the failed edit's patch with the patches of the later edits of its entry (queued or
 * failed, readable) merged on top in `seq` order, like a conflict draft (§2.6): they leave the
 * outbox with the failed edit once the new expense is saved, so their changes go into it. The
 * merged patch is read as one (`fromExpensePatchWire`): one unreadable later patch makes the whole
 * copy not restorable (#1274 N2, kept: a copy without that edit's changes would drop them).
 */
const laterOpsOfEntry = (op: OutboxOpBase): OutboxOpBase[] =>
    [...pendingOutboxOps(), ...failedOutboxOps().map(failed => failed.op)].filter(
        other => other.entryId === op.entryId && other.seq > op.seq,
    );

const mergedEntryPatch = (op: UpdateExpenseOp): ExpensePatchWire =>
    laterOpsOfEntry(op)
        .sort((left, right) => left.seq - right.seq)
        .reduce<ExpensePatchWire>((merged, other) => {
            const later = asLedgerOp(other);

            return later?.kind === 'updateExpense' ? { ...merged, ...later.patch } : merged;
        }, op.patch);

/**
 * KB NET-009: the new expense "Add as new" opens the form with: the expense as saved when the
 * failed edit was queued (the op's snapshot; for an op queued before it, the cached entry) with
 * its queued patch and those of the later edits of the expense applied (`mergedEntryPatch`). Null
 * when the op is gone, not recreatable or not readable, or there is no copy of the expense; and
 * when the user deleted the expense after the edit (#1274 S1: a later delete of the entry is
 * queued or failed): only Discard then, and the delete ends as a no-op (204, or a 404).
 */
export const recreatedOutboxExpense = (
    client: QueryClient,
    item: FailedOutboxItem,
): ExpenseDraft | null => {
    if (!isRecreatableOutboxItem(item)) {
        return null;
    }
    const failed = failedOutboxOps().find(({ op }) => op.opId === item.opId);
    const op = failed ? asLedgerOp(failed.op) : null;

    if (op?.kind !== 'updateExpense') {
        return null;
    }
    if (laterOpsOfEntry(op).some(other => other.kind === 'deleteExpense')) {
        return null;
    }
    const snapshot =
        fromExpenseSnapshotWire(op.snapshot) ??
        cachedExpenseSnapshot(client.getQueryData<LedgerEntry>(ledgerKeys.entry(op.entryId)));

    if (!snapshot) {
        return null;
    }
    const patch = fromExpensePatchWire(mergedEntryPatch(op), snapshot.expense.amount.currency);

    // An unreadable patch would drop the user's changes: no new expense then.
    return patch ? recreatedExpenseDraft(snapshot, patch) : null;
};

/**
 * #1274 S4: what "Add as new" may do on save. `claimed`: this save holds the failed edit and may
 * create the expense (`claim` is null with the flag off: there is no outbox); `taken`: another
 * save (another tab or window) is adding it; `gone`: it is no longer in the outbox (added or
 * discarded elsewhere). Only `claimed` creates anything.
 */
export type RecreateClaimOutcome =
    | { readonly status: 'claimed'; readonly claim: RecreateClaimRef | null }
    | { readonly status: 'taken' | 'gone' };

/**
 * #1274 S4, claim before create: the outbox is shared by every tab and window of the profile, so
 * two tabs could each save "Add as new" for one failed edit and create the expense twice. The save
 * first claims the failed edit in the store, under the write lock (`claimRecreate`); the create is
 * sent (or queued) only when the claim is this save's. Then:
 * - created (sent or queued): the failed edit leaves with the later ops of its entry
 *   (`discardRecreatedOutboxOp`; a queued create already did it in its append write);
 * - not created (a refusal, a failed request or append): the claim is released
 *   (`releaseRecreatedOutboxOp`), the row is offered again (Retry is never: F3; Discard or "Add as
 *   new");
 * - the tab closed or crashed meanwhile: the claim expires after `RECREATE_CLAIM_TTL_MS` (2 min)
 *   and counts as free; until then the row shows it is being added in every tab, with no "Add as
 *   new" and no Discard, and the store refuses a Discard (`discardOpsOfEntry`).
 * Rejects when the claim write failed (nothing claimed, nothing to create).
 */
export const claimRecreatedOutboxOp = (opId: string): Promise<RecreateClaimOutcome> => {
    if (!isOfflineWritesFlagOn()) {
        return Promise.resolve({ status: 'claimed', claim: null });
    }
    return claimRecreate(opId, crypto.randomUUID());
};

/** #1274 S4: a save that created nothing gives its claim back (never another save's). */
export const releaseRecreatedOutboxOp = (claim: RecreateClaimRef | null): Promise<void> =>
    claim === null ? Promise.resolve() : releaseRecreateClaim(claim);

/**
 * KB NET-009: once the new expense is saved (sent or queued), the failed edit leaves the outbox
 * with every later op of its entry (#1274 F2: one write, `discardOutboxOpsOfEntry`), and its
 * deleted entry the cache. Resolves whether nothing of the old expense is left: the failed edit
 * discarded now or already out of the outbox (a queued create's append write, or another tab),
 * and no op of the entry refused; false when something was refused (being sent, or another live
 * claim, #1274 S4) and is still there. The claim's entry and `seq` (read when claimed) locate the
 * later ops once the failed edit is gone (#1274 L2). Flag off (`claim` null): nothing is left.
 */
export const discardRecreatedOutboxOp = (
    client: QueryClient,
    claim: RecreateClaimRef | null,
): Promise<boolean> => {
    // Flag off there is no outbox, so no failed edit is left.
    if (claim === null || !isOfflineWritesFlagOn()) {
        return Promise.resolve(true);
    }
    const { opId, claimId, entryId, seq } = claim;

    // A queued delete of the expense stays, as on Discard (#1274 R2: one rule for deletes).
    return discardOutboxOpsOfEntry(
        opId,
        { entryId, seq },
        { keepDeletes: true, recreateClaimId: claimId },
    ).then(({ discarded, refused }) => {
        const isDone =
            refused.length === 0 &&
            (discarded.includes(opId) || !failedOutboxOps().some(({ op }) => op.opId === opId));

        if (isDone) {
            client.removeQueries({ queryKey: ledgerKeys.entry(entryId), exact: true });
        }
        return isDone;
    });
};

// #1274 S4: an "Add as new" create whose queued append was refused (`taken` or `gone`).
export { RecreateClaimLostError } from 'shared/offline/outboxStore';
