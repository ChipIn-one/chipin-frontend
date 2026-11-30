import { type RefObject, useEffect, useState } from 'react';

/** A focused field inside `container` that brings up the on-screen keyboard. */
const isTypingIn = (
    container: HTMLElement | null,
    active: EventTarget | null = document.activeElement,
): boolean => {
    return (
        active instanceof HTMLElement &&
        container !== null &&
        container.contains(active) &&
        (active.matches('input, textarea') || active.isContentEditable)
    );
};

/**
 * How far the on-screen keyboard covers the layout viewport, in px (0 when closed), while
 * `enabled`. Read from `visualViewport`; 0 where the browser lacks it. A pinch zoom (`scale` not 1)
 * also shrinks the visual viewport, so a reading while zoomed is not trusted: the last inset is
 * kept only while a field in `container` still has the focus (the keyboard is up), else it is 0.
 */
const useKeyboardInset = (enabled: boolean, container: RefObject<HTMLElement | null>): number => {
    const [inset, setInset] = useState(0);

    useEffect(() => {
        const viewport =
            enabled && typeof window !== 'undefined' ? window.visualViewport : undefined;
        if (!viewport) {
            return;
        }
        // During `focusout` the active element is `body`; the field taking the focus is
        // `relatedTarget`, so moving to the next field while zoomed keeps the inset.
        const update = (event?: Event) => {
            if (viewport.scale !== 1) {
                const focused =
                    event instanceof FocusEvent ? event.relatedTarget : document.activeElement;
                // Read at the event: the panel mounts in a portal after this effect ran.
                if (!isTypingIn(container.current, focused)) {
                    setInset(0);
                }
                return;
            }
            const covered = window.innerHeight - viewport.height - viewport.offsetTop;
            setInset(Math.max(0, Math.round(covered)));
        };
        update();
        viewport.addEventListener('resize', update);
        viewport.addEventListener('scroll', update);
        // Leaving the field while zoomed: no viewport event may follow.
        document.addEventListener('focusout', update);
        return () => {
            viewport.removeEventListener('resize', update);
            viewport.removeEventListener('scroll', update);
            document.removeEventListener('focusout', update);
        };
    }, [enabled, container]);

    return enabled ? inset : 0;
};

export { useKeyboardInset };
