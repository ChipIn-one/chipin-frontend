// The single entry into the outbox and its "expenses only" guard (spec 03 §2.1, C2-02): a
// settlement or payment never gets into the queue. An edit or a delete needs the cached entry,
// typed `EXPENSE`; its version is the op's `baseVersion` (null while a create of the entry is
// still queued: it has no version yet).
import type { QueryClient } from '@tanstack/react-query';

import {
    appendOutboxOp,
    notifyOutboxChange,
    type OutboxKind,
    type OutboxOpBase,
    type RecreateClaimRef,
    trackOutboxAppend,
} from './outboxStore';

export const OUTBOX_OPS: Record<OutboxKind, { entryKind: 'expense'; needsCachedEntry: boolean }> = {
    createExpense: { entryKind: 'expense', needsCachedEntry: false },
    updateExpense: { entryKind: 'expense', needsCachedEntry: true },
    deleteExpense: { entryKind: 'expense', needsCachedEntry: true },
};

/** The write cannot go through the outbox: it is sent online or not at all ("Connection required"). */
export class OnlineOnlyError extends Error {
    override readonly name = 'OnlineOnlyError';

    constructor() {
        super('This write is online only');
    }
}

/** The key of the cached ledger entry (`ledger.entry(id)`). */
export const ledgerEntryKey = (entryId: string) => ['ledger', 'entry', entryId] as const;

interface CachedEntry {
    type: unknown;
    version: string | null;
}

const readCachedEntry = (client: QueryClient, entryId: string): CachedEntry | null => {
    const data: unknown = client.getQueryData(ledgerEntryKey(entryId));

    if (typeof data !== 'object' || data === null || !('type' in data)) {
        return null;
    }
    const version: unknown = 'version' in data ? data.version : null;

    return { type: data.type, version: typeof version === 'string' ? version : null };
};

/** The cached entry's type, or null when it is not cached. */
export const cachedEntryType = (client: QueryClient, entryId: string): unknown =>
    readCachedEntry(client, entryId)?.type ?? null;

export interface OutboxOpRequest {
    kind: OutboxKind;
    entryId: string;
    owner: string;
    /** §2.6: an edit saved from a form opened on the entry's conflict draft (it replaces it). */
    replacesConflictDraft?: boolean;
    /** #1274 S4: the create of an "Add as new" save (`OutboxAppendOptions.recreates`). */
    recreates?: RecreateClaimRef;
}

/** The base fields the registry assigns and the version an edit or a delete is based on. */
export interface OutboxOpSeed {
    base: OutboxOpBase;
    baseVersion: string | null;
}

let storagePersistRequested = false;
let storagePersisted: boolean | null = null;

const storageManager = (): StorageManager | null =>
    typeof navigator !== 'undefined' && 'storage' in navigator ? navigator.storage : null;

// C3-10: asks once per session that the browser keep the outbox, on the first op saved. The
// answer of `persisted()` is kept for the caption of 03-16a; a failed request counts as not kept.
const requestPersistentStorage = (): void => {
    const storage = storageManager();

    if (storagePersistRequested || !storage || typeof storage.persist !== 'function') {
        return;
    }
    storagePersistRequested = true;
    void storage
        .persist()
        .then(() => storage.persisted())
        .then(
            persisted => {
                storagePersisted = persisted;
            },
            () => {
                storagePersisted = false;
            },
        )
        // The `storageNotPersisted` caption of `OutboxSheet` reads the answer (03-16a part B).
        .finally(notifyOutboxChange);
};

/** `navigator.storage.persisted()` after the first op of the session; null until then. */
export const isStoragePersisted = (): boolean | null => storagePersisted;

/** Tests only: a new session (persistence not requested yet). */
export const resetStoragePersistRequest = (): void => {
    storagePersistRequested = false;
    storagePersisted = null;
};

/**
 * Appends one op: `build` adds the payload of its kind to the seed; resolves once the append write
 * has landed. Rejects with `OnlineOnlyError` (nothing appended) for an edit or a delete of an entry
 * that is not a cached expense, and as `appendOutboxOp` does (the limit, a rejected write).
 */
export const enqueueOutboxOp = <Op extends OutboxOpBase>(
    client: QueryClient,
    { kind, entryId, owner, replacesConflictDraft = false, recreates }: OutboxOpRequest,
    build: (seed: OutboxOpSeed) => Op,
): Promise<Op> => {
    const { entryKind, needsCachedEntry } = OUTBOX_OPS[kind];

    if (needsCachedEntry && readCachedEntry(client, entryId)?.type !== 'EXPENSE') {
        return Promise.reject(new OnlineOnlyError());
    }
    const opId = crypto.randomUUID();
    const createdAt = Date.now();

    // N3: whether a create of the entry is still queued is read from the draft under the lock. M3:
    // the cached version is read there too (a 2xx answered meanwhile has written it), and the
    // append counts as in flight from now, so a removal landing before it keeps our version.
    return trackOutboxAppend(entryId, () =>
        appendOutboxOp(
            (seq, queue) =>
                build({
                    base: { opId, seq, owner, entryKind, createdAt, schema: 1, kind, entryId },
                    baseVersion: queue.hasPendingCreateOf(entryId)
                        ? null
                        : (readCachedEntry(client, entryId)?.version ?? null),
                }),
            { replacesConflictDraft, recreates },
        ),
    ).then(op => {
        requestPersistentStorage();
        return op;
    });
};
