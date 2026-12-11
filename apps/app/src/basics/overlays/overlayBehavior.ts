import { type PointerEvent, type RefObject, useRef, useState, useSyncExternalStore } from 'react';

import { MEDIA_QUERIES } from 'constants/breakpoints';

/** The dialog widths from `sm`: forms 560 (Create group, Add expense), other forms 480, confirm 400. */
type DialogSize = 'form-lg' | 'form' | 'confirm';

// NET-003: the top layer (toasts, the update-required screen) is above the
// overlay and operable; pressing it is not a click outside the overlay.
const keepOpenOnTopLayer = (event: Event): void => {
    if (event.target instanceof Element && event.target.closest('[data-top-layer]')) {
        event.preventDefault();
    }
};

// A test environment without `matchMedia` (jsdom) reads the desktop layout, as `useIsMobile` does.
const belowSmQuery = (): MediaQueryList | null =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(MEDIA_QUERIES.belowSm)
        : null;

const isBelowSm = (): boolean => belowSmQuery()?.matches ?? false;

const subscribeBelowSm = (onChange: () => void): (() => void) => {
    const query = belowSmQuery();
    if (!query) {
        return () => undefined;
    }
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
};

/** Below `sm` (768, `MEDIA_QUERIES.belowSm`): only where the tree differs. */
const useIsBelowSm = (): boolean => useSyncExternalStore(subscribeBelowSm, isBelowSm, () => false);

/**
 * Focus returns to what opened the overlay: Radix returns it only to its own `Trigger`, so a
 * controlled overlay opened from elsewhere would drop it. The opener is read when Radix moves the
 * focus in (its mount event fires before the move). When the opener is gone (detached) or nothing
 * was focused (a press on a scrim), the focus goes to `fallback`; without one, Radix keeps its own
 * behaviour (its `Trigger`).
 */
const useFocusReturn = (fallback?: RefObject<HTMLElement | null>) => {
    const opener = useRef<HTMLElement | null>(null);

    const onOpenAutoFocus = () => {
        const active = document.activeElement;
        opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    };

    const onCloseAutoFocus = (event: Event) => {
        const target = [opener.current, fallback?.current].find(element => element?.isConnected);
        opener.current = null;
        if (!target) {
            return;
        }
        event.preventDefault();
        target.focus();
    };

    return { onOpenAutoFocus, onCloseAutoFocus };
};

/** Controlled when `open` is passed, otherwise own state (a `trigger`-only overlay). */
const useOverlayOpen = (open: boolean | undefined, onOpenChange?: (open: boolean) => void) => {
    const [ownOpen, setOwnOpen] = useState(false);
    const isOpen = open ?? ownOpen;

    const setOpen = (next: boolean) => {
        if (open === undefined) {
            setOwnOpen(next);
        }
        onOpenChange?.(next);
    };

    return { isOpen, setOpen };
};

/**
 * The unsaved-input guard: while `dirty`, every dismissal (close, scrim, Escape, swipe) asks to
 * discard instead of closing; Discard closes, Cancel keeps the overlay and its input.
 */
const useDiscardGuard = (isOpen: boolean, dirty: boolean, setOpen: (open: boolean) => void) => {
    const [isAsking, setIsAsking] = useState(false);
    // Closed from outside (a controlled `open={false}`) while asking: the question is gone too, so
    // the next open does not ask at once.
    if (!isOpen && isAsking) {
        setIsAsking(false);
    }

    const requestOpenChange = (next: boolean) => {
        if (!next && dirty) {
            setIsAsking(true);
            return;
        }
        setOpen(next);
    };

    const discard = () => {
        setIsAsking(false);
        setOpen(false);
    };

    return { isAsking, setIsAsking, requestOpenChange, discard };
};

/** A drag farther than this share of the sheet (at least `SWIPE_MIN_PX`) dismisses it. */
const SWIPE_DISMISS_SHARE = 0.25;
const SWIPE_MIN_PX = 80;

/**
 * Swipe down on the grabber or header dismisses a phone sheet. The drag offset reaches the CSS as
 * the local `--_drag-y`; a short drag snaps back, a long one closes the sheet from its drag offset.
 * Off from `sm` (a dialog) and while `disabled`.
 */
const useSwipeToDismiss = (
    panelRef: RefObject<HTMLElement | null>,
    onDismiss: () => void,
    disabled: boolean,
) => {
    const startY = useRef<number | null>(null);

    const reset = () => {
        startY.current = null;
        const panel = panelRef.current;
        if (panel) {
            panel.style.removeProperty('--_drag-y');
            delete panel.dataset.dragging;
        }
    };

    const dragOffset = (event: PointerEvent<HTMLElement>): number =>
        startY.current === null ? 0 : Math.max(0, event.clientY - startY.current);

    const onPointerDown = (event: PointerEvent<HTMLElement>) => {
        const isOnControl =
            event.target instanceof Element && event.target.closest('button, a, input') !== null;
        // React events bubble through portals: a press inside an overlay opened from this header
        // (the help sheet of a `headerAction`) is not a swipe of this sheet.
        const isInside = event.target instanceof Node && event.currentTarget.contains(event.target);
        if (disabled || !isBelowSm() || event.button !== 0 || isOnControl || !isInside) {
            return;
        }
        startY.current = event.clientY;
        event.currentTarget.setPointerCapture(event.pointerId);
        if (panelRef.current) {
            panelRef.current.dataset.dragging = 'true';
        }
    };

    const onPointerMove = (event: PointerEvent<HTMLElement>) => {
        if (startY.current === null) {
            return;
        }
        panelRef.current?.style.setProperty('--_drag-y', `${dragOffset(event)}px`);
    };

    const onPointerUp = (event: PointerEvent<HTMLElement>) => {
        if (startY.current === null) {
            return;
        }
        const offset = dragOffset(event);
        const panel = panelRef.current;
        const height = panel?.getBoundingClientRect().height ?? 0;
        if (offset <= Math.max(SWIPE_MIN_PX, height * SWIPE_DISMISS_SHARE)) {
            reset();
            return;
        }
        // The offset stays: `slide-down-out` has no `from`, so the exit starts where the finger
        // let go, with no snap back first (#1103). The panel unmounts after the exit, so a reopen
        // starts at rest. When the sheet stays open (the discard question, busy), it snaps back on
        // the next frame.
        startY.current = null;
        onDismiss();
        requestAnimationFrame(() => {
            if (panel?.isConnected && panel.dataset.state !== 'closed') {
                reset();
            }
        });
    };

    return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: reset };
};

export {
    type DialogSize,
    isBelowSm,
    keepOpenOnTopLayer,
    useDiscardGuard,
    useFocusReturn,
    useIsBelowSm,
    useOverlayOpen,
    useSwipeToDismiss,
};
