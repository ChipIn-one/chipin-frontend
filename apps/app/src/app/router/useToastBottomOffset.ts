import { useSyncExternalStore } from 'react';

import { TOAST_GAP_PX } from 'basics/toast';
import { OPEN_DIALOG_SELECTOR } from 'components/offline-status';

/**
 * Elements a toast sits above (`data-toast-anchor`): the mobile tab bar and the FAB on a page, the
 * shared sheet footer (`OverlayFooter`) inside a sheet.
 */
const TOAST_ANCHOR_SELECTOR = '[data-toast-anchor]';

/**
 * A sheet whose top is this close to the top edge is full height: 16 above it would put the toast
 * over the top bar, so the toast sits above the sheet's own anchor (its footer) instead.
 */
const MIN_SHEET_TOP_PX = 120;

const visibleTop = (element: Element): number | null => {
    const rect = element.getBoundingClientRect();

    return rect.height > 0 ? rect.top : null;
};

/** 16 above the highest visible anchor in `root`, or `null` when there is none. */
const offsetAboveAnchors = (root: ParentNode, viewportHeight: number): number | null => {
    const anchorTops = Array.from(root.querySelectorAll(TOAST_ANCHOR_SELECTOR))
        .map(visibleTop)
        .filter((top): top is number => top !== null && top < viewportHeight);

    if (anchorTops.length === 0) {
        return null;
    }
    return Math.max(
        TOAST_GAP_PX,
        Math.round(viewportHeight - Math.min(...anchorTops) + TOAST_GAP_PX),
    );
};

/**
 * #1011: with a sheet open, 16 above its top; a full-height sheet: 16 above its footer anchor, and
 * only without one 16 from the bottom edge. Without a sheet: 16 above the FAB or the tab bar, else
 * 16 from the bottom edge. Measured, so it follows the real layout (safe area, FAB lift, sheet
 * height).
 */
const measureBottomOffset = (): number => {
    const viewportHeight = window.innerHeight;
    const dialogs = document.querySelectorAll(OPEN_DIALOG_SELECTOR);
    const topDialog = dialogs.length > 0 ? dialogs[dialogs.length - 1] : undefined;

    if (topDialog) {
        const top = visibleTop(topDialog);

        if (top !== null && top >= MIN_SHEET_TOP_PX && top < viewportHeight) {
            return Math.round(viewportHeight - top + TOAST_GAP_PX);
        }
        return offsetAboveAnchors(topDialog, viewportHeight) ?? TOAST_GAP_PX;
    }

    return offsetAboveAnchors(document, viewportHeight) ?? TOAST_GAP_PX;
};

// The last measured offset: the snapshot is read on every render, the DOM only once per frame.
let measuredOffset = TOAST_GAP_PX;

const subscribe = (onChange: () => void): (() => void) => {
    let frame: number | null = null;

    // Many mutations and transition ends per frame (a sheet sliding in): one measurement per frame.
    const schedule = (): void => {
        if (frame !== null) {
            return;
        }
        frame = window.requestAnimationFrame(() => {
            frame = null;
            const next = measureBottomOffset();

            if (next !== measuredOffset) {
                measuredOffset = next;
                onChange();
            }
        });
    };

    const observer = new MutationObserver(schedule);

    observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributeFilter: ['data-state', 'role', 'data-toast-anchor'],
    });
    window.addEventListener('resize', schedule);
    // A sheet slides in: measure again once its animation or transition has ended.
    document.addEventListener('animationend', schedule, true);
    document.addEventListener('transitionend', schedule, true);
    schedule();

    return () => {
        if (frame !== null) {
            window.cancelAnimationFrame(frame);
        }
        observer.disconnect();
        window.removeEventListener('resize', schedule);
        document.removeEventListener('animationend', schedule, true);
        document.removeEventListener('transitionend', schedule, true);
    };
};

const subscribeNothing = (): (() => void) => () => undefined;

const getDesktopOffset = (): number => TOAST_GAP_PX;

const getMeasuredOffset = (): number => measuredOffset;

/**
 * The toaster's bottom offset; on desktop (no tab bar, centred dialogs) always 16, with no observer
 * and no measurement.
 */
const useToastBottomOffset = (isMobile: boolean): number =>
    useSyncExternalStore(
        isMobile ? subscribe : subscribeNothing,
        isMobile ? getMeasuredOffset : getDesktopOffset,
        getDesktopOffset,
    );

export { measureBottomOffset, useToastBottomOffset };
