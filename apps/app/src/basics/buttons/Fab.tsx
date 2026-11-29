import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './Fab.module.css';

interface FabProps extends Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'children'> {
    /** The translated name of the action (`t('buttons.addExpense')`). */
    'aria-label': string;
    /** One lucide icon, sized 24 by the FAB. */
    icon: ReactNode;
    /** Slid out and hidden from the tab order and the accessibility tree (scrolling down). */
    isHidden?: boolean;
}

/**
 * The DS floating action button (#1035): 56 px primary circle, elevation 2, no ring. Phone
 * only; the caller places it (bottom-right, 16 px above the tab bar) and decides `isHidden`.
 */
const Fab = ({ icon, isHidden = false, className, type, ...props }: FabProps) => (
    <button
        {...props}
        type={type ?? 'button'}
        className={cx(styles.root, className)}
        data-hidden={isHidden}
    >
        {icon}
    </button>
);

export { Fab, type FabProps };
