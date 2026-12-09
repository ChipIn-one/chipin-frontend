import { type RefObject, useLayoutEffect, useState } from 'react';

const NOT_OPENED = Symbol('not-opened');

/**
 * A page's record of the open whose title focus has been decided. The page keeps it
 * (useTitleFocusLatch) and hands it to its title, so the decision outlives a title that remounts
 * within the same open (a page that swaps its tree at `lg`).
 */
interface TitleFocusLatch {
    /** True the first time it is asked for an open (`openKey`), false after that. */
    claim: (openKey: unknown) => boolean;
}

const createTitleFocusLatch = (): TitleFocusLatch => {
    let decidedKey: unknown = NOT_OPENED;

    return {
        claim: openKey => {
            if (Object.is(decidedKey, openKey)) {
                return false;
            }
            decidedKey = openKey;

            return true;
        },
    };
};

/** The latch for one page; give it to every title the page renders (both layouts). */
const useTitleFocusLatch = (): TitleFocusLatch => useState(createTitleFocusLatch)[0];

interface Options {
    /** The page's latch: without it the title keeps its own, so it decides once per mount. */
    latch?: TitleFocusLatch;
    /** The open: a new key (another group on the same page) is a new open. */
    openKey?: unknown;
}

/**
 * When the page opens, the focus goes to its title heading (render it with `tabIndex={-1}` while
 * `isEnabled`): never a field, so no on-screen keyboard, as an overlay focuses its title (#1241).
 * It is decided once per open, by the first title mounted in it: `isEnabled` turning true later
 * (the window widened across `lg`) or the title remounting (the page swapped its tree) does not
 * take the focus again. TopBar's `focusTitleOnOpen` uses it; a page whose heading is not a
 * TopBar's (the desktop group header, GRP-064) uses it on its own heading.
 */
const useFocusTitleOnOpen = (
    titleRef: RefObject<HTMLElement | null>,
    isEnabled: boolean,
    { latch, openKey }: Options = {},
): void => {
    const ownLatch = useTitleFocusLatch();
    const openLatch = latch ?? ownLatch;

    useLayoutEffect(() => {
        if (openLatch.claim(openKey) && isEnabled) {
            titleRef.current?.focus({ preventScroll: true });
        }
    }, [isEnabled, openKey, openLatch, titleRef]);
};

export { type TitleFocusLatch, useFocusTitleOnOpen, useTitleFocusLatch };
