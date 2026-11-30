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
 * focus only (Radix ignores touch; a tap does not open it), never the only label. The text repeats
 * the trigger's name, so it is visual only: the trigger gets no `aria-describedby` and the content
 * is `aria-hidden` (a screen reader reads the name once). The Tooltip provider is the root `Theme`.
 */
const Tooltip = ({ content, children, side = 'top' }: TooltipProps) => (
    <TooltipPrimitive.Root delayDuration={TOOLTIP_DELAY_MS}>
        <TooltipPrimitive.Trigger asChild aria-describedby={undefined}>
            {children}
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
