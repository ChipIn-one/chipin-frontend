import { useEffect, useState } from 'react';

/**
 * How far the on-screen keyboard covers the layout viewport, in px (0 when closed). Read from
 * `visualViewport`; 0 where the browser lacks it (the bar then stays at the bottom, as before).
 */
const useKeyboardInset = (): number => {
    const [inset, setInset] = useState(0);

    useEffect(() => {
        const viewport = typeof window === 'undefined' ? undefined : window.visualViewport;
        if (!viewport) {
            return;
        }
        const update = () => {
            const covered = window.innerHeight - viewport.height - viewport.offsetTop;
            setInset(Math.max(0, Math.round(covered)));
        };
        update();
        viewport.addEventListener('resize', update);
        viewport.addEventListener('scroll', update);
        return () => {
            viewport.removeEventListener('resize', update);
            viewport.removeEventListener('scroll', update);
        };
    }, []);

    return inset;
};

export { useKeyboardInset };
