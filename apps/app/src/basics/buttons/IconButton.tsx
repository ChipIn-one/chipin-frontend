import { Slot } from '@radix-ui/themes';
import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './IconButton.module.css';

type IconButtonVariant = 'ghost' | 'neutral-soft' | 'on-media';
type IconButtonSize = 'md' | 'sm';

interface IconButtonBaseProps extends Omit<
    ComponentPropsWithRef<'button'>,
    'aria-label' | 'children'
> {
    /** ghost (back, close, toolbar), neutral-soft (a filled round button), on-media (on a photo). */
    variant?: IconButtonVariant;
    /**
     * md (default) 44 with a 20 px icon; sm a 36 circle with a 16 px icon inside the same 44 hit
     * area (beside 36 controls: filter chips, a sm Button). sm is for ghost and neutral-soft.
     */
    size?: IconButtonSize;
    /** One lucide icon, sized 20 by the button; with `asChild`, the one element that holds it. */
    children: ReactNode;
}

/** A native button: icon-only, so it always has a translated name (`t('buttons.close')`). */
interface IconButtonOwnProps extends IconButtonBaseProps {
    'aria-label': string;
    asChild?: false;
}

/**
 * Render the one child element (a router `Link`, a file-picker `<label>`) with the button's look
 * (Radix `Slot`). The name may come from the child (a labelled inner input), so it is optional.
 */
interface IconButtonAsChildProps extends IconButtonBaseProps {
    'aria-label'?: string;
    asChild: true;
}

type IconButtonProps = IconButtonOwnProps | IconButtonAsChildProps;

/**
 * The DS icon button (#1035): 44 x 44 hit area with a 20 px icon (size sm: a 36 circle with a
 * 16 px icon, the hit area stays 44, #450). on-media draws a 40 px dark
 * translucent circle inside the 44 hit. Disabled is the real look at `--cp-opacity-disabled`.
 */
const IconButton = ({
    variant = 'ghost',
    size = 'md',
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
            data-size={size === 'md' ? undefined : size}
        />
    );
};

export { IconButton, type IconButtonProps, type IconButtonVariant };
