import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './FilterChip.module.css';

type OwnedButtonProps = 'aria-pressed' | 'type' | 'children';

interface FilterChipProps extends Omit<ComponentPropsWithRef<'button'>, OwnedButtonProps> {
    /** The filter is on: `aria-pressed="true"` and the accent look. */
    selected: boolean;
    /** How many items the filter keeps, after the label ("Owes you 3"). */
    count?: number;
    children: ReactNode;
}

/**
 * A filter toggle (#1013, Comp-Actions "FilterChip 36 pill (44 hit)"): a native button with
 * `aria-pressed`. Default is the secondary fill with a default border; selected is the accent
 * surface, border and text. Hover only on pointer devices, pressed on `:active`, the focus ring
 * outside, disabled at `--cp-opacity-disabled`.
 */
const FilterChip = ({ selected, count, className, children, ...buttonProps }: FilterChipProps) => (
    <button
        type="button"
        {...buttonProps}
        className={cx(styles.root, className)}
        aria-pressed={selected}
    >
        {children}
        {count === undefined ? null : (
            <>
                {/* A space keeps "Owes you 3" apart in the accessible name; flex drops it visually. */}{' '}
                <span className={styles.count}>{count}</span>
            </>
        )}
    </button>
);

interface FilterChipGroupProps {
    /** The translated name of the filter set ("Group filters"). */
    label: string;
    children: ReactNode;
    className?: string;
}

/** A row of FilterChips, 8 apart, named as one group; wraps when it does not fit. */
const FilterChipGroup = ({ label, children, className }: FilterChipGroupProps) => (
    <div className={cx(styles.group, className)} role="group" aria-label={label}>
        {children}
    </div>
);

export { FilterChip, FilterChipGroup, type FilterChipGroupProps, type FilterChipProps };
