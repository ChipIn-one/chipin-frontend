import { useEffect, useState } from 'react';

/** Page movement (px) before a scroll counts as a direction: ignores jitter and small nudges. */
const SCROLL_DIRECTION_THRESHOLD = 8;

/**
 * True while the page scrolls down, false again on scroll up or at the top (#1035: the FAB hides
 * on scroll down). One passive window scroll listener while the caller is mounted; no other
 * side effect. Reduced motion is the caller's CSS (the `--cp-duration-*` tokens are 0 there).
 */
const useHideOnScrollDown = (): boolean => {
    const [isHidden, setIsHidden] = useState(false);

    useEffect(() => {
        let lastY = window.scrollY;

        const onScroll = () => {
            const y = window.scrollY;

            // At the top (or in the iOS overscroll bounce above it) the control is always shown.
            if (y <= 0) {
                lastY = y;
                setIsHidden(false);
                return;
            }

            const delta = y - lastY;

            if (Math.abs(delta) < SCROLL_DIRECTION_THRESHOLD) {
                return;
            }

            lastY = y;
            setIsHidden(delta > 0);
        };

        window.addEventListener('scroll', onScroll, { passive: true });

        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    return isHidden;
};

export { useHideOnScrollDown };
