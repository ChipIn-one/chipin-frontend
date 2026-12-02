import { useEffect, useRef } from 'react';

/**
 * System Back closes the topmost overlay (OVL-001..004, #1100). Every open overlay owns one history
 * entry with the same URL: `pushState({ ...history.state, [MARKER]: id }, '')`. The copy keeps
 * react-router's `idx` and `key`, so its location is the page's location; the popstates of these
 * entries never reach react-router (our listener runs before its listener and stops them), so the
 * page is not re-rendered, no loader runs again and the scroll stays.
 *
 * Listener order (#1175): popstate is dispatched at `window` itself, and at the target Chromium runs
 * the listeners in registration order, capture or not (Firefox and WebKit run capture first). So
 * ours must be registered before react-router's: `installOverlayHistory` runs right before every
 * `createBrowserRouter` (`createAppRouter`). Registered after it, every overlay close and Back also
 * reaches the router as a POP to the page, which undoes or interrupts a navigation started from the
 * overlay (Delete in a ConfirmSheet, then `navigate(X, { replace: true })`). The install on the first
 * open stays as a fallback for tests that render overlays without the app router. Dev-only limit: a hot reload of this module installs
 * the new copy on its next open, after the router's listener, until a full reload.
 *
 * - Back from the top overlay's entry: its entry is pushed again (re-armed), then its `onBack`
 *   runs. If that closes it, the close removes the entry; if not (a discard question opened, a
 *   step went back, busy), the entry stays under whatever opens next.
 * - A close while the overlay's entry is current goes `history.back()` (that popstate is ours).
 * - A close after a navigation pushed past the entry leaves it as an orphan: a later Back that
 *   lands on it goes one more step back, so one Back still reaches the previous page. Forward onto
 *   an orphan of the current page (same URL) is stopped too and goes back again.
 * - A `replace` navigation while the overlay's entry is current (Delete in a ConfirmSheet, then
 *   `navigate(X, { replace: true })`) overwrote our entry, not the page's: the close goes back and
 *   writes the new page's state and URL there, so the page under the overlay is replaced, as it
 *   was before overlays had entries. A replace while our Back is in flight is moved the same way.
 * - While one of our traversals is in flight no entry is pushed: a push could cancel it (jsdom)
 *   or move under it. Pushes wait for its popstate (at most `TRAVERSAL_TIMEOUT_MS`); the next
 *   popstate is always matched against it, however late.
 *
 * `pushState` and `replaceState` are wrapped (on install, once per window: a module evaluated
 * again by hot reload uninstalls the previous wrappers and listener) only to see the router's
 * writes: the URL of the current entry and replaces of an overlay's entry. A popstate more than
 * `TRAVERSAL_STALE_MS` after our traversal started, or after a bfcache restore, is never ours. A history call that throws (Safari
 * limits them) skips the entry: the overlay works without system Back.
 *
 * Limits: Forward never reopens an overlay, and cannot cross a page left with an overlay open; an
 * entry left by a reload with an overlay open stays a dead Back step (same page); a parent and a
 * child overlay opened in one commit push the child first (effects run child-first), so Back
 * closes the parent first (no flow opens both at once); a Back that jumps several entries (the
 * long-press history list) reaches only the top overlay.
 */

const MARKER = 'chipinOverlay';
/** Pushes wait at most this long for our own traversal's popstate. */
const TRAVERSAL_TIMEOUT_MS = 1000;
/** A popstate this long after our traversal started is not ours (that traversal never fired). */
const TRAVERSAL_STALE_MS = 10_000;
/** One install per window: a module evaluated again (dev hot reload) uninstalls the previous one. */
const INSTALL_KEY = Symbol.for('chipin.overlayHistory.uninstall');

interface OverlayEntry {
    id: string;
    onBack: () => void;
    /** The URL when the entry was pushed; null while not pushed. */
    href: string | null;
}

interface HistoryWrite {
    state: unknown;
    url: string | URL | null | undefined;
}

interface PendingTraversal {
    direction: 'back' | 'forward';
    /** The marker of the entry we left. */
    fromId: string;
    /** The URL we expect to land on (`back`); `forward` and `restore` take any. */
    href: string;
    at: number;
    /** Written on the landed entry: a replace of the entry we left (before or during the Back). */
    restore: HistoryWrite | null;
}

interface ReplacedEntry {
    write: HistoryWrite;
    /** The entry after the replace: its URL and router key, to tell it is still current. */
    href: string;
    key: unknown;
}

// Ids of an earlier page load (a reload with an overlay open) never match: those entries are orphans.
const loadToken = Math.random().toString(36).slice(2, 10);
let counter = 0;
const stack: OverlayEntry[] = [];
const deferred: OverlayEntry[] = [];
/** Open overlays whose entry a replace overwrote. */
const replaced = new Map<string, ReplacedEntry>();
let pending: PendingTraversal | null = null;
let isInstalled = false;
/** The URL of the current entry before a popstate, kept by the wrapped writes and our handler. */
let lastHref = '';
let isOwnWrite = false;
let originalPushState: History['pushState'] = () => undefined;
let originalReplaceState: History['replaceState'] = () => undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null;

const markerOf = (state: unknown): string | undefined => {
    if (!isRecord(state)) {
        return undefined;
    }
    const marker = state[MARKER];
    return typeof marker === 'string' ? marker : undefined;
};

const keyOf = (state: unknown): unknown => (isRecord(state) ? state.key : undefined);

const currentMarker = (): string | undefined => markerOf(window.history.state);

const isOpenId = (id: string): boolean => stack.some(entry => entry.id === id);

const isOrphan = (marker: string | undefined): marker is string =>
    marker !== undefined && !isOpenId(marker);

/** A traversal of ours is on its way: pushes and closes wait (up to the timeout). */
const isTraversing = (): boolean =>
    pending !== null && Date.now() - pending.at <= TRAVERSAL_TIMEOUT_MS;

/** Our own history writes: never throw (Safari's rate limit throws `SecurityError`). */
const ownWrite = (write: () => void): boolean => {
    isOwnWrite = true;
    try {
        write();
        return true;
    } catch {
        return false;
    } finally {
        isOwnWrite = false;
        lastHref = window.location.href;
    }
};

const pushEntry = (entry: OverlayEntry): void => {
    const state: unknown = window.history.state;
    const isPushed = ownWrite(() =>
        window.history.pushState({ ...(isRecord(state) ? state : {}), [MARKER]: entry.id }, ''),
    );
    entry.href = isPushed ? window.location.href : null;
};

const flushDeferred = (): void => {
    if (isTraversing()) {
        return;
    }
    const waiting = deferred.splice(0);
    waiting.filter(entry => isOpenId(entry.id)).forEach(pushEntry);
};

const traverse = (
    direction: PendingTraversal['direction'],
    fromId: string,
    restore: HistoryWrite | null = null,
): void => {
    const previous = pending;
    pending = { direction, fromId, href: window.location.href, at: Date.now(), restore };
    const isStarted = ownWrite(() =>
        direction === 'back' ? window.history.back() : window.history.forward(),
    );
    if (!isStarted) {
        pending = previous;
        return;
    }
    // Pushes wait for this popstate only so long; the popstate is still matched when it comes.
    setTimeout(flushDeferred, TRAVERSAL_TIMEOUT_MS + 1);
};

const restoreWrite = (write: HistoryWrite): void => {
    ownWrite(() => window.history.replaceState(write.state, '', write.url));
};

/** Our own traversal landed. Returns true when the popstate is ours (react-router must not see it). */
const onExpectedPop = (expected: PendingTraversal, marker: string | undefined): boolean => {
    if (expected.restore) {
        // The entry we left holds the router's replace: it belongs here, under it.
        restoreWrite(expected.restore);
        flushDeferred();
        return true;
    }
    if (expected.direction === 'forward') {
        flushDeferred();
        return true;
    }
    if (isOrphan(marker) && marker === expected.fromId) {
        // A navigation pushed past the closing entry before our Back ran, and the Back undid it:
        // forward again to the page it opened. The entry stays an orphan.
        traverse('forward', marker);
        return true;
    }
    if (window.location.href !== expected.href) {
        return false;
    }
    if (isOrphan(marker)) {
        traverse('back', marker);
    } else {
        flushDeferred();
    }
    return true;
};

const onPopState = (event: PopStateEvent): void => {
    const marker = markerOf(event.state);
    const previousHref = lastHref;
    lastHref = window.location.href;
    const expected = pending && Date.now() - pending.at <= TRAVERSAL_STALE_MS ? pending : null;
    pending = null;
    if (expected && onExpectedPop(expected, marker)) {
        event.stopImmediatePropagation();
        return;
    }

    const top = stack[stack.length - 1];
    if (top && top.href !== null && marker !== top.id && top.href === window.location.href) {
        // Back on the top overlay: re-arm its entry first, then let it decide (close, a step back,
        // a discard question, or nothing while busy).
        event.stopImmediatePropagation();
        pushEntry(top);
        top.onBack();
        return;
    }
    if (isOrphan(marker)) {
        // An entry of a closed overlay only shows the same page again: skip it. Reached from
        // another page (Back from a page left with an overlay open), react-router sees this
        // popstate (the URL changed) but not the skip; from the same page (Forward), it sees none.
        if (window.location.href === previousHref) {
            event.stopImmediatePropagation();
        }
        traverse('back', marker);
    }
};

/** Restored from the bfcache: a traversal of ours from before is not coming. */
const onPageShow = (event: PageTransitionEvent): void => {
    if (event.persisted) {
        pending = null;
    }
};

const restoreOwn = (
    history: History,
    name: 'pushState' | 'replaceState',
    descriptor: PropertyDescriptor | undefined,
): void => {
    if (descriptor) {
        Object.defineProperty(history, name, descriptor);
    } else {
        Reflect.deleteProperty(history, name);
    }
};

const install = (): void => {
    if (isInstalled) {
        return;
    }
    isInstalled = true;
    const previousUninstall: unknown = Reflect.get(window, INSTALL_KEY);
    if (typeof previousUninstall === 'function') {
        Reflect.apply(previousUninstall, undefined, []);
    }
    lastHref = window.location.href;
    const { history } = window;
    originalPushState = history.pushState.bind(history);
    originalReplaceState = history.replaceState.bind(history);

    // Whatever was there before (another wrapper, e.g. Sentry's) comes back on uninstall.
    const ownPush = Object.getOwnPropertyDescriptor(history, 'pushState');
    const ownReplace = Object.getOwnPropertyDescriptor(history, 'replaceState');
    let isActive = true;

    const pushWrapper = (state: unknown, unused: string, url?: string | URL | null) => {
        if (!isActive) {
            originalPushState(state, unused, url);
            return;
        }
        try {
            originalPushState(state, unused, url);
        } finally {
            lastHref = window.location.href;
        }
    };
    const replaceWrapper = (state: unknown, unused: string, url?: string | URL | null) => {
        if (!isActive) {
            originalReplaceState(state, unused, url);
            return;
        }
        const marker = currentMarker();
        try {
            originalReplaceState(state, unused, url);
        } finally {
            lastHref = window.location.href;
        }
        const write = { state, url };
        if (marker !== undefined && isOpenId(marker) && markerOf(state) !== marker) {
            // An open overlay's entry now holds another location: its close puts it under.
            replaced.set(marker, { write, href: window.location.href, key: keyOf(state) });
        }
        if (pending && !isOwnWrite && pending.direction === 'back') {
            // The router replaced the entry we are leaving: the replace belongs where we land.
            pending.restore = write;
        }
    };

    history.pushState = pushWrapper;
    history.replaceState = replaceWrapper;

    // Capture alone does not run it first at `window` (Chromium keeps registration order there):
    // it runs first because it is registered before the router's (see the comment on top).
    window.addEventListener('popstate', onPopState, true);
    window.addEventListener('pageshow', onPageShow);

    Reflect.set(window, INSTALL_KEY, () => {
        // Ours on top: put back what was there (or uncover History.prototype's method). Another
        // wrapper on top of ours stays and keeps calling ours, which now only passes through.
        isActive = false;
        if (history.pushState === pushWrapper) {
            restoreOwn(history, 'pushState', ownPush);
        }
        if (history.replaceState === replaceWrapper) {
            restoreOwn(history, 'replaceState', ownReplace);
        }
        window.removeEventListener('popstate', onPopState, true);
        window.removeEventListener('pageshow', onPageShow);
        Reflect.deleteProperty(window, INSTALL_KEY);
        isInstalled = false;
    });
};

const openOverlay = (onBack: () => void): string => {
    install();
    counter += 1;
    const entry: OverlayEntry = { id: `${loadToken}-${counter}`, onBack, href: null };
    stack.push(entry);
    if (isTraversing()) {
        deferred.push(entry);
    } else {
        pushEntry(entry);
    }
    return entry.id;
};

/** The replace of this overlay's entry is still the current entry (nothing pushed past it). */
const isReplaceCurrent = (entry: ReplacedEntry): boolean =>
    currentMarker() === undefined &&
    window.location.href === entry.href &&
    keyOf(window.history.state) === entry.key;

const closeOverlay = (id: string): void => {
    const index = stack.findIndex(entry => entry.id === id);
    if (index === -1) {
        return;
    }
    stack.splice(index, 1);
    const replacedEntry = replaced.get(id);
    replaced.delete(id);
    const waiting = deferred.findIndex(entry => entry.id === id);
    if (waiting !== -1) {
        // Never pushed: nothing to remove.
        deferred.splice(waiting, 1);
        return;
    }
    if (isTraversing()) {
        // A traversal of ours is landing: the entry stays an orphan, skipped by a later Back.
        return;
    }
    if (currentMarker() === id) {
        // Our entry is current: remove it.
        traverse('back', id);
    } else if (replacedEntry && isReplaceCurrent(replacedEntry)) {
        // A replace navigation overwrote our entry: move it onto the page's entry under it.
        traverse('back', id, replacedEntry.write);
    }
    // Otherwise a navigation pushed past the entry: it stays an orphan, skipped by a later Back.
};

/**
 * While `isOpen`, the overlay owns a history entry, and system Back (Android button or gesture,
 * iOS edge swipe, browser Back) calls `onBack` instead of leaving the page. The overlay closes
 * itself from `onBack` (through its own close rules) or stays.
 */
const useBackDismiss = (isOpen: boolean, onBack: () => void): void => {
    const onBackRef = useRef(onBack);
    useEffect(() => {
        onBackRef.current = onBack;
    });

    useEffect(() => {
        if (!isOpen || typeof window === 'undefined') {
            return undefined;
        }
        const id = openOverlay(() => onBackRef.current());
        return () => closeOverlay(id);
    }, [isOpen]);
};

export { install as installOverlayHistory, MARKER as OVERLAY_HISTORY_MARKER, useBackDismiss };
