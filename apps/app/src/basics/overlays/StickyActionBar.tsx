import type { ReactNode } from 'react';

import styles from './StickyActionBar.module.css';

interface StickyActionBarProps {
    /** The one primary `Button` (not `fullWidth`: the bar stretches it on phone). */
    primary: ReactNode;
    /** An optional tertiary `Button` under the primary ("Not now"); left of it from `sm`. */
    tertiary?: ReactNode;
    /** A caption above the primary, only on a gated step whose primary is disabled (40 %). */
    hint?: ReactNode;
    /**
     * A status above the primary that must stay in view (the Split sheet's progress line, #469);
     * left of the primary from `sm`. Not a `hint`: the primary stays enabled.
     */
    summary?: ReactNode;
}

/**
 * The bottom action bar (Comp-Overlays: StickyActionBar): 16 + 48 + 16 + the safe area, one
 * full-width primary (optionally a tertiary under it), elevation 1. On phone the overlay panel
 * shrinks above the on-screen keyboard (`visualViewport`, OverlayShell), so the bar sits on it.
 * From `sm`, in a Dialog, it is the right-aligned footer.
 *
 * On forms the primary stays enabled-looking and shows the errors on submit (#1025); a disabled
 * primary with a `hint` is only for gated steps.
 */
const StickyActionBar = ({ primary, tertiary, hint, summary }: StickyActionBarProps) => (
    // A toast sits 16 above the bar, not over it (#1011).
    <div className={styles.root} data-toast-anchor="">
        {hint !== undefined && <p className={styles.hint}>{hint}</p>}
        {summary !== undefined && <div className={styles.summary}>{summary}</div>}
        <div className={styles.primary}>{primary}</div>
        {tertiary !== undefined && <div className={styles.tertiary}>{tertiary}</div>}
    </div>
);

export { StickyActionBar, type StickyActionBarProps };
