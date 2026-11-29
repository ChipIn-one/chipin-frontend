import { Slot, Slottable } from '@radix-ui/themes';
import { LoaderCircleIcon } from 'lucide-react';
import type { ComponentPropsWithRef, MouseEvent, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './Button.module.css';

type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'destructive' | 'link';
type ButtonSize = 'md' | 'sm';

interface ButtonProps extends ComponentPropsWithRef<'button'> {
    /** One primary per screen (L8); destructive only in a confirm (ConfirmSheet / AlertDialog). */
    variant: ButtonVariant;
    /** md 48 (default) or sm 36 inside a 44 hit area. The link variant has no height. */
    size?: ButtonSize;
    /** An icon before the label (lucide); sized by the button: 20 at md, 16 at sm. */
    leadingIcon?: ReactNode;
    fullWidth?: boolean;
    /** A spinner in the icon slot, `aria-busy`, clicks ignored; not for the link variant. */
    loading?: boolean;
    /**
     * Render the one child element (a router `Link`, an `<a href>`) with the button's look and
     * props instead of a `<button>` (Radix `Slot`).
     */
    asChild?: boolean;
}

/**
 * The DS button (#1035): a native `<button>` (or, `asChild`, its one child) styled from the
 * `--cp-*` roles. Disabled renders the real fill at `--cp-opacity-disabled`, never grey.
 */
const Button = ({
    variant,
    size = 'md',
    leadingIcon,
    fullWidth = false,
    loading = false,
    asChild = false,
    disabled = false,
    className,
    children,
    onClick,
    type,
    ...props
}: ButtonProps) => {
    const isLoading = loading && variant !== 'link';
    // Loading keeps the focus (a native `disabled` would drop it), so it only blocks the click.
    const isInert = disabled || isLoading;
    // Loading wins over disabled: the button stays focusable (aria-disabled) while it saves.
    const isNativeDisabled = disabled && !isLoading;
    const Root = asChild ? Slot : 'button';
    const icon = isLoading ? (
        <LoaderCircleIcon className={styles.spinner} aria-hidden />
    ) : (
        leadingIcon
    );

    const onRootClick = (event: MouseEvent<HTMLButtonElement>) => {
        if (isInert) {
            event.preventDefault();
            return;
        }
        onClick?.(event);
    };

    return (
        <Root
            {...props}
            {...(asChild
                ? { tabIndex: disabled ? -1 : props.tabIndex }
                : { type: type ?? 'button', disabled: isNativeDisabled })}
            className={cx(styles.root, fullWidth && styles.fullWidth, className)}
            data-variant={variant}
            data-size={variant === 'link' ? undefined : size}
            aria-disabled={(asChild && disabled) || isLoading ? true : props['aria-disabled']}
            aria-busy={isLoading || undefined}
            onClick={onRootClick}
        >
            {icon ? <span className={styles.icon}>{icon}</span> : null}
            <Slottable>{children}</Slottable>
        </Root>
    );
};

export { Button, type ButtonProps, type ButtonSize, type ButtonVariant };
