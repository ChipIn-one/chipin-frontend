import { type ReactElement, type ReactNode, type RefObject, useRef, useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { AlertDialog as AlertDialogPrimitive } from 'radix-ui';
import { useTranslation } from 'react-i18next';

import { Button } from 'basics/buttons';

import { useFocusReturn, useOverlayOpen, useSwipeToDismiss } from './overlayBehavior';
import { useBackDismiss } from './overlayHistory';

import styles from './Overlay.module.css';

type ConfirmSheetTone = 'destructive' | 'neutral';

interface ConfirmSheetProps {
    /** A question: "Delete Lisbon trip?". */
    title: string;
    /** One line of consequence. */
    description: ReactNode;
    /** The action label: a verb ("Delete group"). Cancel is always there. */
    actionLabel: string;
    /**
     * Runs the action. A promise keeps the sheet pending until it settles: resolved closes it,
     * rejected keeps it open (the action owns its error message). A void result closes it at once,
     * unless `pending` is passed: then the consumer closes it (`onOpenChange`).
     */
    onAction: () => void | Promise<void>;
    /** destructive (default): the destructive Button and a danger tile; neutral: primary. */
    tone?: ConfirmSheetTone;
    /** A lucide icon for the 48 tile on phone; no tile without it. */
    icon?: ReactNode;
    /** Draws the tile in the warning roles instead of the `tone` ones (an action that is blocked). */
    tileTone?: 'warning';
    /** Replaces "Cancel" ("Close" while the action is blocked and cannot run). */
    cancelLabel?: string;
    /**
     * Pending from outside (a mutation in flight): same as a pending `onAction` promise. Passing
     * it (even `false`) makes the consumer own the close after a void `onAction`.
     */
    pending?: boolean;
    /** The action cannot run yet (a required pick below is missing); Cancel stays available. */
    isActionDisabled?: boolean;
    /** Extra content under the consequence line: a warning banner, a pick the action needs. */
    children?: ReactNode;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** The visible button that opens the confirm; focus returns to it on close. */
    trigger?: ReactElement;
    /**
     * Where the focus goes on close when nothing was focused at open (a press on a scrim) or the
     * opener is gone; without it Radix focuses `trigger`.
     */
    fallbackFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * A question before an action (Comp-Overlays: ConfirmSheet): an action sheet on phone (tile 48,
 * title, body, the action first and Cancel tertiary under it), a 400 confirm Dialog from `sm`
 * (Cancel left of the action). Cancel is first in the DOM, so the Tab order follows the desktop
 * order; on phone CSS draws the action above it. Pending: the action shows `loading`, Cancel is disabled, and the
 * scrim, Escape and swipe do not dismiss.
 */
const ConfirmSheet = ({
    title,
    description,
    actionLabel,
    onAction,
    tone = 'destructive',
    icon,
    tileTone,
    cancelLabel,
    pending,
    isActionDisabled = false,
    children,
    open,
    onOpenChange,
    trigger,
    fallbackFocusRef,
}: ConfirmSheetProps) => {
    const { t } = useTranslation('common');
    const panelRef = useRef<HTMLDivElement>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const isPending = pending === true || isSubmitting;
    const { isOpen, setOpen } = useOverlayOpen(open, onOpenChange);
    const focusReturn = useFocusReturn(fallbackFocusRef);

    const requestOpenChange = (next: boolean) => {
        if (!next && isPending) {
            return;
        }
        setOpen(next);
    };

    // System Back is Cancel; while pending it does nothing (OVL-001, OVL-003).
    useBackDismiss(isOpen, () => requestOpenChange(false));

    const swipe = useSwipeToDismiss(panelRef, () => requestOpenChange(false), isPending);

    const runAction = () => {
        if (isPending || isActionDisabled) {
            return;
        }
        const result = onAction();
        if (!(result instanceof Promise)) {
            // A controlled `pending` means the consumer closes it when its work is done.
            if (pending === undefined) {
                setOpen(false);
            }
            return;
        }
        setIsSubmitting(true);
        result
            .then(
                () => setOpen(false),
                () => {
                    // The action owns its user-facing error; keep the confirm open.
                },
            )
            .finally(() => setIsSubmitting(false));
    };

    return (
        <AlertDialogPrimitive.Root open={isOpen} onOpenChange={requestOpenChange}>
            {trigger && (
                <AlertDialogPrimitive.Trigger asChild>{trigger}</AlertDialogPrimitive.Trigger>
            )}
            <AlertDialogPrimitive.Portal>
                <Theme asChild>
                    {/* An alert dialog ignores outside presses; the scrim dismisses it when idle. */}
                    <AlertDialogPrimitive.Overlay
                        className={styles.scrim}
                        onClick={() => requestOpenChange(false)}
                    />
                </Theme>
                <Theme asChild>
                    <AlertDialogPrimitive.Content
                        ref={panelRef}
                        className={styles.panel}
                        data-kind="confirm"
                        data-size="confirm"
                        aria-busy={isPending || undefined}
                        onEscapeKeyDown={event => {
                            if (isPending) {
                                event.preventDefault();
                            }
                        }}
                        onOpenAutoFocus={focusReturn.onOpenAutoFocus}
                        onCloseAutoFocus={focusReturn.onCloseAutoFocus}
                    >
                        <div className={styles.grabber} aria-hidden {...swipe} />
                        <div className={styles.confirmText}>
                            {icon && (
                                <span
                                    className={styles.tile}
                                    data-tone={tileTone ?? tone}
                                    aria-hidden
                                >
                                    {icon}
                                </span>
                            )}
                            <AlertDialogPrimitive.Title className={styles.confirmTitle}>
                                {title}
                            </AlertDialogPrimitive.Title>
                            <AlertDialogPrimitive.Description className={styles.confirmDescription}>
                                {description}
                            </AlertDialogPrimitive.Description>
                        </div>
                        {children !== undefined && (
                            <div className={styles.confirmContent}>{children}</div>
                        )}
                        <div className={styles.confirmActions}>
                            <AlertDialogPrimitive.Cancel asChild>
                                <Button variant="tertiary" disabled={isPending}>
                                    {cancelLabel ?? t('buttons.cancel')}
                                </Button>
                            </AlertDialogPrimitive.Cancel>
                            <Button
                                variant={tone === 'destructive' ? 'destructive' : 'primary'}
                                loading={isPending}
                                disabled={isActionDisabled}
                                onClick={runAction}
                            >
                                {actionLabel}
                            </Button>
                        </div>
                    </AlertDialogPrimitive.Content>
                </Theme>
            </AlertDialogPrimitive.Portal>
        </AlertDialogPrimitive.Root>
    );
};

export { ConfirmSheet, type ConfirmSheetProps, type ConfirmSheetTone };
