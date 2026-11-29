import { useSyncExternalStore } from 'react';

import { TOAST_GAP_PX } from 'basics/toast';
import { OPEN_DIALOG_SELECTOR } from 'components/offline-status';

/** Elements a toast sits above on a phone: the mobile tab bar and the FAB (`data-toast-anchor`). */
const TOAST_ANCHOR_SELECTOR = '[data-toast-anchor]';

/**
 * A sheet whose top is this close to the top edge is full height: 16 above it would put the toast
 * over the top bar, so the toast goes back to the bottom edge (above the sheet, NET-003).
 */
const MIN_SHEET_TOP_PX = 120;

const visibleTop = (element: Element): number | null => {
    const rect = element.getBoundingClientRect();

    return rect.height > 0 ? rect.top : null;
};

/**
 * #1011: 16 above the top of an open sheet, else 16 above the FAB or the tab bar, else 16 from the
 * bottom edge. Measured, so it follows the real layout (safe area, the FAB lift, the sheet height).
 */
const measureBottomOffset = (): number => {
    const viewportHeight = window.innerHeight;
    const dialogs = document.querySelectorAll(OPEN_DIALOG_SELECTOR);
    const topDialog = dialogs.length > 0 ? dialogs[dialogs.length - 1] : undefined;

    if (topDialog) {
        const top = visibleTop(topDialog);

        return top !== null && top >= MIN_SHEET_TOP_PX && top < viewportHeight
            ? Math.round(viewportHeight - top + TOAST_GAP_PX)
            : TOAST_GAP_PX;
    }

    const anchorTops = Array.from(document.querySelectorAll(TOAST_ANCHOR_SELECTOR))
        .map(visibleTop)
        .filter((top): top is number => top !== null && top < viewportHeight);

    if (anchorTops.length === 0) {
        return TOAST_GAP_PX;
    }
    return Math.max(
        TOAST_GAP_PX,
        Math.round(viewportHeight - Math.min(...anchorTops) + TOAST_GAP_PX),
    );
};

const subscribe = (onChange: () => void): (() => void) => {
    const observer = new MutationObserver(onChange);

    observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributeFilter: ['data-state', 'role', 'data-toast-anchor'],
    });
    window.addEventListener('resize', onChange);
    // A sheet slides in: measure again once its animation or transition has ended.
    document.addEventListener('animationend', onChange, true);
    document.addEventListener('transitionend', onChange, true);

    return () => {
        observer.disconnect();
        window.removeEventListener('resize', onChange);
        document.removeEventListener('animationend', onChange, true);
        document.removeEventListener('transitionend', onChange, true);
    };
};

const subscribeNothing = (): (() => void) => () => undefined;

const getDesktopOffset = (): number => TOAST_GAP_PX;

/** The toaster's bottom offset; on desktop (no tab bar, centred dialogs) always 16. */
const useToastBottomOffset = (isMobile: boolean): number =>
    useSyncExternalStore(
        isMobile ? subscribe : subscribeNothing,
        isMobile ? measureBottomOffset : getDesktopOffset,
        getDesktopOffset,
    );

export { measureBottomOffset, useToastBottomOffset };
