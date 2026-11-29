import { Slot } from '@radix-ui/themes';
import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './IconButton.module.css';

type IconButtonVariant = 'ghost' | 'neutral-soft' | 'on-media';

interface IconButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'children'> {
    /** ghost (back, close, toolbar), neutral-soft (a filled round button), on-media (on a photo). */
    variant?: IconButtonVariant;
    /** The translated name: an icon-only control always has one (`t('buttons.close')`). */
    'aria-label': string;
    /** One lucide icon, sized 20 by the button; with `asChild`, the one element that holds it. */
    children: ReactNode;
    /** Render the one child element (a router `Link`) with the button's look (Radix `Slot`). */
    asChild?: boolean;
}

/**
 * The DS icon button (#1035): 44 x 44 hit area with a 20 px icon. on-media draws a 40 px dark
 * translucent circle inside the 44 hit. Disabled is the real look at `--cp-opacity-disabled`.
 */
const IconButton = ({
    variant = 'ghost',
    asChild = false,
    className,
    type,
    ...props
}: IconButtonProps) => {
    const Root = asChild ? Slot : 'button';

    return (
        <Root
            {...props}
            {...(!asChild && { type: type ?? 'button' })}
            className={cx(styles.root, className)}
            data-variant={variant}
        />
    );
};

export { IconButton, type IconButtonProps, type IconButtonVariant };
