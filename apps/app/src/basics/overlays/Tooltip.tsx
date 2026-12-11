import {
    type ComponentPropsWithRef,
    type ReactElement,
    type SyntheticEvent,
    useState,
} from 'react';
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

/** Whether the trigger got the focus from the keyboard (a pointer focus shows no tooltip). */
const isFocusVisible = (element: Element): boolean => {
    try {
        return element.matches(':focus-visible');
    } catch {
        // An engine without `:focus-visible`: any focus counts, as Radix's own focus handler.
        return true;
    }
};

/**
 * A plain tooltip (Comp-Overlays: Tooltip) for icon-only buttons: on pointer hover and keyboard
 * focus only (Radix ignores touch; a tap does not open it), never the only label. The text repeats
 * the trigger's name, so it is visual only: the trigger gets no `aria-describedby` and the content
 * is `aria-hidden` (a screen reader reads the name once). The Tooltip provider is the root `Theme`.
 *
 * `isDisabled` (KB DSH-033): Radix's own hover and focus handlers are skipped (no provider open,
 * no "another tooltip opened" event, the skip-delay is untouched) and it never shows. A keyboard
 * focus is still remembered, so a trigger enabled while it has that focus (the sidebar toggle
 * after a keyboard collapse) shows its name at once.
 */
const Tooltip = ({
    content,
    children,
    side = 'top',
    isDisabled = false,
    ...triggerProps
}: TooltipProps) => {
    const [isOpen, setIsOpen] = useState(false);
    const [hasKeyboardFocus, setHasKeyboardFocus] = useState(false);
    // A handler that calls `preventDefault` makes Radix skip its own one (composeEventHandlers).
    const skipRadixWhileDisabled = (event: SyntheticEvent) => {
        if (isDisabled) {
            event.preventDefault();
        }
    };

    return (
        <TooltipPrimitive.Root
            delayDuration={TOOLTIP_DELAY_MS}
            open={!isDisabled && (isOpen || hasKeyboardFocus)}
            onOpenChange={isDisabled ? undefined : setIsOpen}
        >
            {/* Props of an outer `asChild` trigger (a menu trigger) reach the element too. */}
            <TooltipPrimitive.Trigger
                {...triggerProps}
                onFocus={event => {
                    triggerProps.onFocus?.(event);
                    setHasKeyboardFocus(isFocusVisible(event.currentTarget));
                    skipRadixWhileDisabled(event);
                }}
                onBlur={event => {
                    triggerProps.onBlur?.(event);
                    setHasKeyboardFocus(false);
                }}
                onPointerDown={event => {
                    triggerProps.onPointerDown?.(event);
                    setHasKeyboardFocus(false);
                }}
                onPointerMove={event => {
                    triggerProps.onPointerMove?.(event);
                    skipRadixWhileDisabled(event);
                }}
                asChild
            >
                <TriggerWithoutDescription>{children}</TriggerWithoutDescription>
            </TooltipPrimitive.Trigger>
            <TooltipPrimitive.Portal>
                <Theme asChild>
                    <TooltipPrimitive.Content
                        className={styles.root}
                        side={side}
                        sideOffset={6}
                        aria-hidden
                        onEscapeKeyDown={() => {
                            setHasKeyboardFocus(false);
                        }}
                    >
                        {content}
                    </TooltipPrimitive.Content>
                </Theme>
            </TooltipPrimitive.Portal>
        </TooltipPrimitive.Root>
    );
};

export { Tooltip, type TooltipProps };
