import { Theme } from '@radix-ui/themes';
import { Slot, Tooltip as TooltipPrimitive } from 'radix-ui';
import type { ComponentPropsWithRef, ReactElement } from 'react';

import styles from './Tooltip.module.css';

/** The hover delay before a tooltip shows; keyboard focus shows it at once (Radix). */
const TOOLTIP_DELAY_MS = 400;

interface TooltipProps {
    /** The translated text; it repeats the trigger's name, never replaces it. */
    content: string;
    /** One focusable element that already has its own accessible name (`aria-label`). */
    children: ReactElement;
    side?: 'top' | 'right' | 'bottom' | 'left';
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
const Tooltip = ({ content, children, side = 'top' }: TooltipProps) => (
    <TooltipPrimitive.Root delayDuration={TOOLTIP_DELAY_MS}>
        <TooltipPrimitive.Trigger asChild>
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

export { Tooltip, type TooltipProps };
