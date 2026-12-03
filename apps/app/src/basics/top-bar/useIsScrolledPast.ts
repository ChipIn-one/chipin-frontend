import { type RefObject, useEffect, useState } from 'react';

/** The bar height before it is measured (`--cp-bar-height`). */
const FALLBACK_BAR_HEIGHT_PX = 56;

/**
 * True once `target` has scrolled up under the bar: the large title or the cover is gone, so the
 * bar turns compact. The bar's real height is measured (56 plus the top safe area, plus 2 on a
 * cover) and measured again on resize (rotation changes the safe area) and when `remeasureKey`
 * changes: a caller whose bar mounts later (a breakpoint) passes what mounts it, since the resize
 * event fires before React mounts the bar. Without IntersectionObserver (old browsers, jsdom) the
 * bar stays expanded.
 */
const useIsScrolledPast = (
    target: RefObject<Element | null>,
    bar: RefObject<Element | null>,
    remeasureKey?: unknown,
): boolean => {
    const [isScrolledPast, setIsScrolledPast] = useState(false);

    useEffect(() => {
        const element = target.current;

        if (!element || typeof IntersectionObserver === 'undefined') {
            return undefined;
        }

        let observer: IntersectionObserver | undefined;

        const observe = () => {
            observer?.disconnect();
            const measured = bar.current?.getBoundingClientRect().height ?? 0;
            const offset = Math.ceil(measured > 0 ? measured : FALLBACK_BAR_HEIGHT_PX);

            observer = new IntersectionObserver(
                entries => {
                    const entry = entries[entries.length - 1];

                    if (entry) {
                        const { top, width, height } = entry.boundingClientRect;
                        // A hidden target (display: none, e.g. a header of another breakpoint)
                        // has an empty box: it never scrolled past.
                        const isHidden = width === 0 && height === 0;

                        // Out of view below the fold is not "scrolled past": only above the bar.
                        setIsScrolledPast(!entry.isIntersecting && !isHidden && top < offset);
                    }
                },
                { rootMargin: `-${offset}px 0px 0px 0px`, threshold: 0 },
            );
            observer.observe(element);
        };

        observe();
        window.addEventListener('resize', observe);

        return () => {
            observer?.disconnect();
            window.removeEventListener('resize', observe);
        };
        // `remeasureKey` only re-runs the effect: the bar it mounts is measured again.
    }, [bar, target, remeasureKey]);

    return isScrolledPast;
};

export { useIsScrolledPast };
