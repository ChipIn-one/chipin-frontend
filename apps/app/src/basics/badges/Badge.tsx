import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './Badge.module.css';

type BadgeVariant = 'neutral' | 'success' | 'danger' | 'warning' | 'info' | 'solo';

interface BadgeProps extends Omit<ComponentPropsWithoutRef<'span'>, 'children'> {
    /** The colour of the word; the word carries the meaning, never the colour alone. */
    variant?: BadgeVariant;
    children: ReactNode;
}

/**
 * A badge preset (#1013, Comp-Lists "Badge, one size 20"): a 20 high pill with one caption word,
 * on its role surface. Only labels; never a button, a chip or a count.
 */
const Badge = ({ variant = 'neutral', className, children, ...spanProps }: BadgeProps) => (
    <span {...spanProps} className={cx(styles.root, className)} data-variant={variant}>
        {children}
    </span>
);

export { Badge, type BadgeProps, type BadgeVariant };
