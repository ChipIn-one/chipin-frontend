import { type RefObject, useLayoutEffect } from 'react';

/**
 * When the page opens, the focus goes to its title heading (render it with `tabIndex={-1}` while
 * `isEnabled`): never a field, so no on-screen keyboard, as an overlay focuses its title (#1241).
 * TopBar's `focusTitleOnOpen` uses it; a page whose heading is not a TopBar's (the desktop group
 * header, GRP-064) uses it on its own heading.
 */
const useFocusTitleOnOpen = (titleRef: RefObject<HTMLElement | null>, isEnabled: boolean): void => {
    useLayoutEffect(() => {
        if (isEnabled) {
            titleRef.current?.focus({ preventScroll: true });
        }
    }, [isEnabled, titleRef]);
};

export { useFocusTitleOnOpen };
