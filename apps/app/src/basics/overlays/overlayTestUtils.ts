import { act, fireEvent } from '@testing-library/react';

import { MEDIA_QUERIES } from 'constants/breakpoints';

/** jsdom has no `matchMedia` (the desktop layout); this one matches below `sm` (a phone). */
const emulatePhone = (): void => {
    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
            matches: query === MEDIA_QUERIES.belowSm,
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        }),
    });
};

const resetViewport = (): void => {
    Reflect.deleteProperty(window, 'matchMedia');
};

/** Radix registers its outside-press listener a tick after the overlay mounts. */
const nextTick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

/**
 * A press (tap or left click) on `target`: pointerdown, then the click that ends it. Radix 1.8
 * dismisses a modal overlay on the click of an outside press, not on its pointerdown, so a test
 * of an outside press (the scrim, the top layer) fires both, as a real tap does.
 */
const press = (target: Element): void => {
    fireEvent.pointerDown(target);
    fireEvent.click(target);
};

/**
 * jsdom traverses history in queued tasks, and a Back may chain more traversals (an overlay closing,
 * an orphan entry skipped): let them all land.
 */
const settleHistory = (): Promise<void> =>
    act(async () => {
        for (let tick = 0; tick < 10; tick += 1) {
            await nextTick();
        }
    });

/** System Back (the Android button, the iOS edge swipe, browser Back), then everything it starts. */
const pressBack = async (): Promise<void> => {
    window.history.back();
    await settleHistory();
};

export { emulatePhone, nextTick, press, pressBack, resetViewport, settleHistory };
