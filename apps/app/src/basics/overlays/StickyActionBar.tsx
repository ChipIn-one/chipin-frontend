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
     * Why a form's primary is dimmed (#1025): a calm caption under it (left of it from `sm`), no
     * icon, no danger colour, not a live region. The primary is `aria-disabled` (still focusable,
     * a press is a submit attempt) and names it with `aria-describedby={primaryHintId}`.
     */
    primaryHint?: ReactNode;
    /** The id of the `primaryHint`, for the primary's `aria-describedby`. */
    primaryHintId?: string;
    /**
     * Keeps the hint's line (empty, hidden from assistive tech) while no `primaryHint` is shown:
     * a field's error replaced it (#1025). A press on the primary blurs the field, which swaps the
     * hint for the error; on phone the hint sits under the primary, so without its line the bar
     * would shrink and the primary move away under the press (the click would be lost).
     */
    isPrimaryHintReserved?: boolean;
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
 * On forms a primary blocked by a missing value is dimmed with `aria-disabled` and a
 * `primaryHint`, and a press shows the errors (#1025); a disabled primary with a `hint` is only
 * for gated steps.
 */
const StickyActionBar = ({
    primary,
    tertiary,
    hint,
    primaryHint,
    primaryHintId,
    isPrimaryHintReserved = false,
    summary,
}: StickyActionBarProps) => (
    // A toast sits 16 above the bar, not over it (#1011).
    <div className={styles.root} data-toast-anchor="">
        {hint !== undefined && <p className={styles.hint}>{hint}</p>}
        {summary !== undefined && <div className={styles.summary}>{summary}</div>}
        <div className={styles.primary}>{primary}</div>
        {primaryHint !== undefined && (
            <p id={primaryHintId} className={styles.primaryHint}>
                {primaryHint}
            </p>
        )}
        {primaryHint === undefined && isPrimaryHintReserved && (
            // One caption line (a no-break space), so the primary stays where it was pressed.
            <p className={styles.primaryHint} aria-hidden="true">
                {'\u00a0'}
            </p>
        )}
        {tertiary !== undefined && <div className={styles.tertiary}>{tertiary}</div>}
    </div>
);

export { StickyActionBar, type StickyActionBarProps };
