import { type PointerEvent, type RefObject, useRef, useState, useSyncExternalStore } from 'react';

import { MEDIA_QUERIES } from 'constants/breakpoints';

/** The dialog widths from `sm`: forms 560 (Create group, Add expense), other forms 480, confirm 400. */
type DialogSize = 'form-lg' | 'form' | 'confirm';

// NET-003 (as in `BaseModal`): the top layer (toasts, the update-required screen) is above the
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

/** Below `sm` (768, the breakpoint of `styles/modal-overlay.css`): only where the tree differs. */
const useIsBelowSm = (): boolean => useSyncExternalStore(subscribeBelowSm, isBelowSm, () => false);

/**
 * Focus returns to what opened the overlay: Radix returns it only to its own `Trigger`, so a
 * controlled overlay opened from elsewhere would drop it. The opener is read when Radix moves the
 * focus in (its mount event fires before the move).
 */
const useFocusReturn = () => {
    const opener = useRef<HTMLElement | null>(null);

    const onOpenAutoFocus = () => {
        const active = document.activeElement;
        opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    };

    const onCloseAutoFocus = (event: Event) => {
        event.preventDefault();
        opener.current?.focus();
        opener.current = null;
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
const useDiscardGuard = (dirty: boolean, setOpen: (open: boolean) => void) => {
    const [isAsking, setIsAsking] = useState(false);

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
 * the local `--_drag-y`; a short drag snaps back. Off from `sm` (a dialog) and while `disabled`.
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
        if (disabled || !isBelowSm() || event.button !== 0 || isOnControl) {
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
        const height = panelRef.current?.getBoundingClientRect().height ?? 0;
        reset();
        if (offset > Math.max(SWIPE_MIN_PX, height * SWIPE_DISMISS_SHARE)) {
            onDismiss();
        }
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
