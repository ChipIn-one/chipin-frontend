import { type RefObject, useEffect, useState } from 'react';

/**
 * True once `target` has scrolled up under the top `offsetPx` of the viewport (the bar): the
 * large title or the cover is gone, so the bar turns compact. Without IntersectionObserver (old
 * browsers, jsdom) the bar stays expanded.
 */
const useIsScrolledPast = (target: RefObject<Element | null>, offsetPx: number): boolean => {
    const [isScrolledPast, setIsScrolledPast] = useState(false);

    useEffect(() => {
        const element = target.current;

        if (!element || typeof IntersectionObserver === 'undefined') {
            return undefined;
        }

        const observer = new IntersectionObserver(
            entries => {
                const entry = entries[entries.length - 1];

                if (entry) {
                    // Out of view below the fold is not "scrolled past": only above the bar.
                    setIsScrolledPast(
                        !entry.isIntersecting && entry.boundingClientRect.top < offsetPx,
                    );
                }
            },
            { rootMargin: `-${offsetPx}px 0px 0px 0px`, threshold: 0 },
        );

        observer.observe(element);

        return () => {
            observer.disconnect();
        };
    }, [offsetPx, target]);

    return isScrolledPast;
};

export { useIsScrolledPast };
