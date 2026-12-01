import { useEffect, useState, useSyncExternalStore } from 'react';

import { MEDIA_QUERIES } from 'constants/breakpoints';

// A test environment without `matchMedia` (jsdom) reads the desktop layout, as `ChipInLoader` and
// the appearance store read "no preference" there.
const belowSmQuery = (): MediaQueryList | null =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(MEDIA_QUERIES.belowSm)
        : null;

export const useIsMobile = () => {
    const [isMobile, setIsMobile] = useState(() => belowSmQuery()?.matches ?? false);

    useEffect(() => {
        const mq = belowSmQuery();
        if (!mq) {
            return;
        }
        const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
        mq.addEventListener('change', handler);
        return () => mq.removeEventListener('change', handler);
    }, []);

    return isMobile;
};

// Without `matchMedia` (jsdom) the layout below `lg`.
const fromLgQuery = (): MediaQueryList | null =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(MEDIA_QUERIES.fromLg)
        : null;

const isFromLg = (): boolean => fromLgQuery()?.matches ?? false;

const subscribeFromLg = (onChange: () => void): (() => void) => {
    const query = fromLgQuery();
    if (!query) {
        return () => undefined;
    }
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
};

/**
 * From `lg` (1280, `MEDIA_QUERIES.fromLg`), where the app sidebar shows: the desktop layouts
 * (#1098 group page). Without `matchMedia` (jsdom) it reads false, the layout below `lg`.
 */
export const useIsDesktop = (): boolean =>
    useSyncExternalStore(subscribeFromLg, isFromLg, () => false);
