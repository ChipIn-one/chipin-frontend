import { type CSSProperties, type ReactElement, type ReactNode, type Ref, useRef } from 'react';
import { Theme } from '@radix-ui/themes';
import { ArrowLeftIcon, XIcon } from 'lucide-react';
import { Dialog as DialogPrimitive, VisuallyHidden } from 'radix-ui';
import { useTranslation } from 'react-i18next';

import { IconButton } from 'basics/buttons';

import { ConfirmSheet } from './ConfirmSheet';
import {
    type DialogSize,
    keepOpenOnTopLayer,
    useDiscardGuard,
    useFocusReturn,
    useIsBelowSm,
    useOverlayOpen,
    useSwipeToDismiss,
} from './overlayBehavior';
import { useBackDismiss } from './overlayHistory';
import { useKeyboardInset } from './useKeyboardInset';

import styles from './Overlay.module.css';

/**
 * The name of the overlay: the visible header `title`, or (`titleInBody`) exactly one
 * `OverlayTitle` the body renders as its heading (a hero title), while the header shows only close.
 */
type OverlayTitleProps =
    | {
          /** The visible title (the dialog's accessible name). */
          title: string;
          titleInBody?: false;
          /** The title element, focusable (`tabIndex -1`) so a step change can move the focus to it. */
          titleRef?: Ref<HTMLHeadingElement>;
      }
    | { title?: never; titleInBody: true; titleRef?: never };

/** The props every Radix-Dialog overlay of the family shares (Dialog, Sheet, FullScreenTask). */
interface OverlayCommonProps {
    /** Read by screen readers only (the dialog's accessible description). */
    description?: string;
    /**
     * One visible helper line under the header (KB USR-119: "Who paid the bill?"). Without a
     * `description` it is also the dialog's accessible description.
     */
    subtitle?: string;
    /**
     * One icon button before the title (KB USR-118: the ⓘ that opens a help sheet); close stays
     * on the right. Not shown with `onBack`, which takes that place. It takes no text input.
     */
    headerAction?: ReactNode;
    /** Controlled open state; omit it with a `trigger` for an uncontrolled overlay. */
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** The visible button that opens the overlay; focus returns to it on close. */
    trigger?: ReactElement;
    /** Unsaved input: close, scrim, Escape and swipe ask to discard instead of closing. */
    dirty?: boolean;
    /** While saving: the close control is disabled and nothing dismisses the overlay. */
    busy?: boolean;
    /** The scrolling content. */
    children: ReactNode;
    /** Below the body, outside the scroll: usually a `StickyActionBar`. */
    footer?: ReactNode;
    /**
     * The children lay out the panel themselves: an `OverlayScroll` (the scrolling body) and,
     * when they have one, a `StickyActionBar` after it. For content that owns the state of both
     * (a form whose bar reads its fields); `footer` is then not used.
     */
    ownBody?: boolean;
    /** A step of a multi-step overlay: a Back control (44 x 44) before the title. */
    onBack?: () => void;
    isBackDisabled?: boolean;
    /**
     * Runs once the overlay has closed and the focus is back on its opener: an action that opens
     * another overlay (a Menu item opening a ConfirmSheet) starts here, so that one returns the
     * focus to the same opener.
     */
    onAfterClose?: () => void;
}

type OverlayBaseProps = OverlayCommonProps & OverlayTitleProps;

type OverlayShellProps = OverlayBaseProps & {
    kind: 'dialog' | 'sheet' | 'task';
    size: DialogSize;
};

// The keyboard inset reaches the module as a local custom property.
type KeyboardInsetStyle = CSSProperties & Record<'--_keyboard-inset', string>;

interface OverlayTitleElementProps {
    children: ReactNode;
    className?: string;
}

/**
 * The overlay's name rendered in its body (`titleInBody`): an `h2` that labels the dialog
 * (`aria-labelledby`); the caller styles it.
 */
const OverlayTitle = ({ children, className }: OverlayTitleElementProps) => (
    <DialogPrimitive.Title className={className}>{children}</DialogPrimitive.Title>
);

/** The scrolling body of an `ownBody` overlay; a `StickyActionBar` may follow it. */
const OverlayScroll = ({ children }: { children: ReactNode }) => (
    <div className={styles.body}>{children}</div>
);

/**
 * The one Radix Dialog tree of Dialog, Sheet and FullScreenTask; `kind` picks the phone layout
 * (Overlay.module.css), from `sm` every kind is a centred dialog of `size`.
 */
const OverlayShell = ({
    kind,
    size,
    title,
    titleInBody = false,
    description,
    subtitle,
    headerAction,
    open,
    onOpenChange,
    trigger,
    dirty = false,
    busy = false,
    children,
    footer,
    ownBody = false,
    onBack,
    isBackDisabled = false,
    titleRef,
    onAfterClose,
}: OverlayShellProps) => {
    const { t } = useTranslation('common');
    const panelRef = useRef<HTMLDivElement>(null);
    const { isOpen, setOpen } = useOverlayOpen(open, onOpenChange);
    const guard = useDiscardGuard(isOpen, dirty, setOpen);
    const focusReturn = useFocusReturn();
    // Below `sm` the on-screen keyboard shrinks the panel (Overlay.module.css), so the body stays
    // scrollable and the StickyActionBar sits on the keyboard; from `sm` nothing moves.
    const isBelowSm = useIsBelowSm();
    const keyboardInset = useKeyboardInset(isOpen && isBelowSm, panelRef);
    const keyboardStyle: KeyboardInsetStyle = { '--_keyboard-inset': `${keyboardInset}px` };

    const requestOpenChange = (next: boolean) => {
        if (!next && busy) {
            return;
        }
        guard.requestOpenChange(next);
    };

    // System Back (OVL-001..003): an inner step goes one step back (as the Back control), else it
    // closes as the close control does (busy keeps it open, unsaved input asks to discard).
    useBackDismiss(isOpen, () => {
        if (!onBack) {
            requestOpenChange(false);
        } else if (!isBackDisabled && !busy) {
            onBack();
        }
    });

    const swipe = useSwipeToDismiss(
        panelRef,
        () => requestOpenChange(false),
        kind !== 'sheet' || busy,
    );

    return (
        <DialogPrimitive.Root open={isOpen} onOpenChange={requestOpenChange}>
            {trigger && <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>}
            <DialogPrimitive.Portal>
                <Theme asChild>
                    <DialogPrimitive.Overlay className={styles.scrim} />
                </Theme>
                <Theme asChild>
                    <DialogPrimitive.Content
                        ref={panelRef}
                        className={styles.panel}
                        data-kind={kind}
                        data-size={size}
                        data-keyboard={keyboardInset > 0 ? 'open' : undefined}
                        style={keyboardStyle}
                        // Without a description Radix wants `aria-describedby` set to undefined.
                        {...(description === undefined &&
                            subtitle === undefined && { 'aria-describedby': undefined })}
                        onInteractOutside={keepOpenOnTopLayer}
                        // No text field takes the focus as the overlay opens (#1123): Radix focuses
                        // the first header control (Back, the `headerAction` or Close). While busy
                        // Back and Close are disabled, so the panel takes it instead of the first
                        // field of the body.
                        onOpenAutoFocus={event => {
                            focusReturn.onOpenAutoFocus();
                            if (busy) {
                                event.preventDefault();
                                panelRef.current?.focus();
                            }
                        }}
                        onCloseAutoFocus={event => {
                            focusReturn.onCloseAutoFocus(event);
                            // After every focus move of this close (Radix's own fallback runs after
                            // this handler), so the action starts from the focused opener.
                            if (onAfterClose) {
                                queueMicrotask(onAfterClose);
                            }
                        }}
                    >
                        {kind === 'sheet' && (
                            <div className={styles.grabber} aria-hidden {...swipe} />
                        )}
                        <div className={styles.header} {...(kind === 'sheet' ? swipe : {})}>
                            {onBack ? (
                                <IconButton
                                    className={styles.back}
                                    variant="ghost"
                                    aria-label={t('buttons.back')}
                                    disabled={isBackDisabled || busy}
                                    onClick={onBack}
                                >
                                    <ArrowLeftIcon />
                                </IconButton>
                            ) : headerAction ? (
                                <span className={styles.headerAction}>{headerAction}</span>
                            ) : (
                                <span className={styles.headerSpacer} aria-hidden />
                            )}
                            {titleInBody ? (
                                // The body names the dialog; the column keeps close on the right.
                                <span className={styles.title} aria-hidden />
                            ) : (
                                <DialogPrimitive.Title
                                    ref={titleRef}
                                    className={styles.title}
                                    tabIndex={titleRef ? -1 : undefined}
                                >
                                    {title}
                                </DialogPrimitive.Title>
                            )}
                            <DialogPrimitive.Close asChild>
                                <IconButton
                                    className={styles.close}
                                    variant="ghost"
                                    aria-label={t('buttons.close')}
                                    disabled={busy}
                                >
                                    <XIcon />
                                </IconButton>
                            </DialogPrimitive.Close>
                        </div>
                        {description !== undefined && (
                            <VisuallyHidden.Root>
                                <DialogPrimitive.Description>
                                    {description}
                                </DialogPrimitive.Description>
                            </VisuallyHidden.Root>
                        )}
                        {subtitle !== undefined &&
                            (description === undefined ? (
                                <DialogPrimitive.Description className={styles.subtitle}>
                                    {subtitle}
                                </DialogPrimitive.Description>
                            ) : (
                                <p className={styles.subtitle}>{subtitle}</p>
                            ))}
                        {ownBody ? (
                            children
                        ) : (
                            <>
                                <OverlayScroll>{children}</OverlayScroll>
                                {footer}
                            </>
                        )}
                        <ConfirmSheet
                            open={guard.isAsking}
                            onOpenChange={guard.setIsAsking}
                            title={t('overlays.discardTitle')}
                            description={t('overlays.discardBody')}
                            actionLabel={t('buttons.discard')}
                            onAction={guard.discard}
                            // Opened by a press on the scrim, nothing was focused: back to the panel.
                            fallbackFocusRef={panelRef}
                        />
                    </DialogPrimitive.Content>
                </Theme>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
};

export { type OverlayBaseProps, OverlayScroll, OverlayShell, OverlayTitle };
