import {
    type EarlySupporterPromoRecord,
    getEarlySupporterPromo,
    setEarlySupporterPromo,
} from 'helpers/localStorage';

/** The stored state of a user's promo: `unavailable` when the storage cannot be read. */
type PromoStatus = EarlySupporterPromoRecord['status'] | 'absent' | 'unavailable';

/** The promo on screen: whose it is and the place it shows. */
interface OpenPromo {
    userId: string;
    position: number | null;
    limit: number | null;
}

// The stored records live in localStorage; this module tells the mounted promo when this tab wrote
// one, and holds the promo that is open (it stays open after its record turned `seen`).
let openPromo: OpenPromo | null = null;
// #1133: a promo opened since this page load; the install card waits for the next visit.
let wasOpenedThisLoad = false;
const listeners = new Set<() => void>();

const notify = (): void => {
    listeners.forEach(listener => {
        listener();
    });
};

const subscribePromo = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

const readPromoStatus = (userId: string | null): PromoStatus => {
    if (userId === null) {
        return 'unavailable';
    }
    const record = getEarlySupporterPromo(userId);

    if (record === undefined) {
        return 'unavailable';
    }
    return record === null ? 'absent' : record.status;
};

const getOpenPromo = (): OpenPromo | null => openPromo;

/** USR-037: a new user with active Premium gets the promo once; it waits as `pending`. */
const markPromoPending = (userId: string): void => {
    if (setEarlySupporterPromo(userId, { status: 'pending' })) {
        notify();
    }
};

/** USR-036: the place from the counter joins a promo that is still pending and has none yet. */
const addPromoPlace = (userId: string, place: { position: number; limit: number }): void => {
    const record = getEarlySupporterPromo(userId);

    if (record?.status === 'pending' && record.position === undefined) {
        setEarlySupporterPromo(userId, { status: 'pending', ...place });
    }
};

/** USR-038: pending but Premium has ended: dropped, never shown. */
const dropPromo = (userId: string): void => {
    if (setEarlySupporterPromo(userId, { status: 'seen' })) {
        notify();
    }
};

/**
 * USR-037: shows the pending promo and records it as seen at once (a reload never shows it
 * again). The place stays in the record for the Premium detail. A storage that refuses the write
 * shows nothing.
 */
const openPendingPromo = (userId: string): void => {
    const record = getEarlySupporterPromo(userId);

    if (record?.status !== 'pending') {
        return;
    }
    const { position, limit } = record;
    if (!setEarlySupporterPromo(userId, { ...record, status: 'seen' })) {
        return;
    }
    openPromo = { userId, position: position ?? null, limit: limit ?? null };
    wasOpenedThisLoad = true;
    notify();
};

const closePromo = (): void => {
    if (openPromo !== null) {
        openPromo = null;
        notify();
    }
};

/**
 * #1133 (KB USR-100): the promo takes this visit (open, opened since the page load, or pending for
 * `userId`), so other Home suggestions wait. Re-read on `subscribePromo`.
 */
const isPromoThisVisit = (userId: string | undefined): boolean =>
    openPromo !== null ||
    wasOpenedThisLoad ||
    (userId !== undefined && readPromoStatus(userId) === 'pending');

export {
    addPromoPlace,
    closePromo,
    dropPromo,
    getOpenPromo,
    isPromoThisVisit,
    markPromoPending,
    openPendingPromo,
    type OpenPromo,
    type PromoStatus,
    readPromoStatus,
    subscribePromo,
};
