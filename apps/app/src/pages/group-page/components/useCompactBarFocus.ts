import {
    type FocusEvent,
    type RefObject,
    useEffect,
    useEffectEvent,
    useRef,
    useState,
} from 'react';

import { useExpenseModalStore } from 'store/expenseModalStore';

interface CompactBarFocus {
    /** Keep the bar shown (not inert or hidden) even with the card in view. */
    isHoldingFocus: boolean;
    onFocus: () => void;
    onBlur: (event: FocusEvent<HTMLElement>) => void;
}

/**
 * GRP-018: the desktop compact bar stays shown while the focus is in it, so hiding it never drops
 * the focus to the page:
 * - its own buttons and the dialogs its menus open (React focus events bubble through portals);
 * - the global expense dialog its Add expense opened (not its React child): from opening until
 *   the dialog closes and returns the focus to the button.
 * A blur clears the flag only a frame later, if the focus did not come back (Tab between two bar
 * buttons is a focusout and a separate focusin), and not while the window itself lost focus.
 */
const useCompactBarFocus = (barRef: RefObject<HTMLElement | null>): CompactBarFocus => {
    const [hasFocusWithin, setHasFocusWithin] = useState(false);
    const frameRef = useRef<number | undefined>(undefined);
    const isExpenseOpen = useExpenseModalStore(state => state.isOpened);
    const [wasExpenseOpen, setWasExpenseOpen] = useState(isExpenseOpen);
    const [isExpenseFromBar, setIsExpenseFromBar] = useState(false);

    const cancelCheck = () => {
        if (frameRef.current !== undefined) {
            cancelAnimationFrame(frameRef.current);
            frameRef.current = undefined;
        }
    };

    const scheduleCheck = () => {
        cancelCheck();
        frameRef.current = requestAnimationFrame(() => {
            frameRef.current = undefined;

            // Another window took the focus: the button keeps it for when the user comes back.
            if (!document.hasFocus() || barRef.current?.contains(document.activeElement)) {
                return;
            }
            setHasFocusWithin(false);
        });
    };

    // The expense dialog opened while the focus was in the bar: it returns the focus there when it
    // closes, so the bar holds on until a frame after that.
    if (wasExpenseOpen !== isExpenseOpen) {
        setWasExpenseOpen(isExpenseOpen);
        setIsExpenseFromBar(isExpenseOpen && hasFocusWithin);

        if (!isExpenseOpen && isExpenseFromBar) {
            setHasFocusWithin(true);
        }
    }

    // After the close the focus may not come back (the dialog navigated away): check once.
    const onExpenseClosed = useEffectEvent(() => {
        if (hasFocusWithin && frameRef.current === undefined) {
            scheduleCheck();
        }
    });

    useEffect(() => {
        if (!isExpenseOpen) {
            onExpenseClosed();
        }
    }, [isExpenseOpen]);

    useEffect(() => cancelCheck, []);

    return {
        isHoldingFocus: hasFocusWithin || isExpenseFromBar,
        onFocus: () => {
            cancelCheck();
            setHasFocusWithin(true);
        },
        onBlur: event => {
            if (
                event.relatedTarget instanceof Node &&
                event.currentTarget.contains(event.relatedTarget)
            ) {
                return;
            }
            scheduleCheck();
        },
    };
};

export { useCompactBarFocus };
