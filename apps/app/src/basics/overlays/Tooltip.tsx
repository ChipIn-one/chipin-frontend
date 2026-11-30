import { Theme } from '@radix-ui/themes';
import { Tooltip as TooltipPrimitive } from 'radix-ui';
import type { ReactElement } from 'react';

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
 * A plain tooltip (Comp-Overlays: Tooltip) for icon-only buttons: on pointer hover and keyboard
 * focus only (Radix ignores touch; a tap does not open it), never the only label.
 */
const Tooltip = ({ content, children, side = 'top' }: TooltipProps) => (
    <TooltipPrimitive.Provider delayDuration={TOOLTIP_DELAY_MS}>
        <TooltipPrimitive.Root>
            <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
            <TooltipPrimitive.Portal>
                <Theme asChild>
                    <TooltipPrimitive.Content className={styles.root} side={side} sideOffset={6}>
                        {content}
                    </TooltipPrimitive.Content>
                </Theme>
            </TooltipPrimitive.Portal>
        </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
);

export { Tooltip, type TooltipProps };
