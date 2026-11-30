import type { CSSProperties, ReactNode } from 'react';

import { useKeyboardInset } from './useKeyboardInset';

import styles from './StickyActionBar.module.css';

interface StickyActionBarProps {
    /** The one primary `Button` (not `fullWidth`: the bar stretches it on phone). */
    primary: ReactNode;
    /** An optional tertiary `Button` under the primary ("Not now"); left of it from `sm`. */
    tertiary?: ReactNode;
    /** A caption above the primary, only on a gated step whose primary is disabled (40 %). */
    hint?: ReactNode;
}

// The keyboard inset reaches the module as a local custom property.
type KeyboardInsetStyle = CSSProperties & Record<'--_keyboard-inset', string>;

/**
 * The bottom action bar (Comp-Overlays: StickyActionBar): 16 + 48 + 16 + the safe area, one
 * full-width primary (optionally a tertiary under it), elevation 1. It rides above the on-screen
 * keyboard (`visualViewport`). From `sm`, in a Dialog, it is the right-aligned footer.
 *
 * On forms the primary stays enabled-looking and shows the errors on submit (#1025); a disabled
 * primary with a `hint` is only for gated steps.
 */
const StickyActionBar = ({ primary, tertiary, hint }: StickyActionBarProps) => {
    const keyboardInset = useKeyboardInset();
    const style: KeyboardInsetStyle = { '--_keyboard-inset': `${keyboardInset}px` };

    return (
        <div
            className={styles.root}
            style={style}
            data-keyboard={keyboardInset > 0 ? 'open' : undefined}
            // A toast sits 16 above the bar, not over it (#1011).
            data-toast-anchor=""
        >
            {hint !== undefined && <p className={styles.hint}>{hint}</p>}
            <div className={styles.primary}>{primary}</div>
            {tertiary !== undefined && <div className={styles.tertiary}>{tertiary}</div>}
        </div>
    );
};

export { StickyActionBar, type StickyActionBarProps };
