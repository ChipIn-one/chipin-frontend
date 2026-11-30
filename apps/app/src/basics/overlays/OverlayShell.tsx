import { type ReactElement, type ReactNode, type Ref, useRef } from 'react';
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
    useOverlayOpen,
    useSwipeToDismiss,
} from './overlayBehavior';

import styles from './Overlay.module.css';

/** The props every Radix-Dialog overlay of the family shares (Dialog, Sheet, FullScreenTask). */
interface OverlayBaseProps {
    /** The visible title (the dialog's accessible name). */
    title: string;
    /** Read by screen readers only (the dialog's accessible description). */
    description?: string;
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
    /** The title element, focusable (`tabIndex -1`) so a step change can move the focus to it. */
    titleRef?: Ref<HTMLHeadingElement>;
}

interface OverlayShellProps extends OverlayBaseProps {
    kind: 'dialog' | 'sheet' | 'task';
    size: DialogSize;
}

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
    description,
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
}: OverlayShellProps) => {
    const { t } = useTranslation('common');
    const panelRef = useRef<HTMLDivElement>(null);
    const { isOpen, setOpen } = useOverlayOpen(open, onOpenChange);
    const guard = useDiscardGuard(dirty, setOpen);
    const focusReturn = useFocusReturn();

    const requestOpenChange = (next: boolean) => {
        if (!next && busy) {
            return;
        }
        guard.requestOpenChange(next);
    };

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
                        // Without a description Radix wants `aria-describedby` set to undefined.
                        {...(description === undefined && { 'aria-describedby': undefined })}
                        onInteractOutside={keepOpenOnTopLayer}
                        onOpenAutoFocus={focusReturn.onOpenAutoFocus}
                        onCloseAutoFocus={focusReturn.onCloseAutoFocus}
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
                            ) : (
                                <span className={styles.headerSpacer} aria-hidden />
                            )}
                            <DialogPrimitive.Title
                                ref={titleRef}
                                className={styles.title}
                                tabIndex={titleRef ? -1 : undefined}
                            >
                                {title}
                            </DialogPrimitive.Title>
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
                        />
                    </DialogPrimitive.Content>
                </Theme>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
};

export { type OverlayBaseProps, OverlayScroll, OverlayShell };
