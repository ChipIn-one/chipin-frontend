import { type ComponentPropsWithRef, type ReactElement, useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { Slot, Tooltip as TooltipPrimitive } from 'radix-ui';

import styles from './Tooltip.module.css';

/** The hover delay before a tooltip shows; keyboard focus shows it at once (Radix). */
const TOOLTIP_DELAY_MS = 400;

interface TooltipProps extends Omit<
    ComponentPropsWithRef<typeof TooltipPrimitive.Trigger>,
    'asChild' | 'children' | 'content'
> {
    /** The translated text; it repeats the trigger's name, never replaces it. */
    content: string;
    /** One focusable element that already has its own accessible name (`aria-label`). */
    children: ReactElement;
    side?: 'top' | 'right' | 'bottom' | 'left';
    /**
     * Never shows while true; the trigger stays the same element, so switching keeps its focus
     * (the side navigation shows names only in its rail, KB DSH-033).
     */
    isDisabled?: boolean;
}

/**
 * The trigger without a description: Radix points the trigger's `aria-describedby` at the content
 * while it shows, and its `Slot` keeps that id whatever the child sets, so it is dropped here.
 */
const TriggerWithoutDescription = ({
    'aria-describedby': _describedBy,
    ...props
}: ComponentPropsWithRef<typeof Slot.Root>) => <Slot.Root {...props} />;

/**
 * A plain tooltip (Comp-Overlays: Tooltip) for icon-only buttons: on pointer hover and keyboard
 * focus only (Radix ignores touch; a tap does not open it), never the only label. The text repeats
 * the trigger's name, so it is visual only: the trigger gets no `aria-describedby` and the content
 * is `aria-hidden` (a screen reader reads the name once). The Tooltip provider is the root `Theme`.
 */
const Tooltip = ({
    content,
    children,
    side = 'top',
    isDisabled = false,
    ...triggerProps
}: TooltipProps) => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <TooltipPrimitive.Root
            delayDuration={TOOLTIP_DELAY_MS}
            open={isOpen && !isDisabled}
            onOpenChange={open => {
                setIsOpen(open && !isDisabled);
            }}
        >
            {/* Props of an outer `asChild` trigger (a menu trigger) reach the element too. */}
            <TooltipPrimitive.Trigger {...triggerProps} asChild>
                <TriggerWithoutDescription>{children}</TriggerWithoutDescription>
            </TooltipPrimitive.Trigger>
            <TooltipPrimitive.Portal>
                <Theme asChild>
                    <TooltipPrimitive.Content
                        className={styles.root}
                        side={side}
                        sideOffset={6}
                        aria-hidden
                    >
                        {content}
                    </TooltipPrimitive.Content>
                </Theme>
            </TooltipPrimitive.Portal>
        </TooltipPrimitive.Root>
    );
};

export { Tooltip, type TooltipProps };
