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

export { emulatePhone, nextTick, resetViewport };
