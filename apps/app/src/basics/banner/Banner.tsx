import {
    CircleAlertIcon,
    CircleCheckIcon,
    InfoIcon,
    type LucideIcon,
    TriangleAlertIcon,
    XIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { Button, type ButtonProps, IconButton } from 'basics/buttons';

import styles from './Banner.module.css';

type BannerVariant = 'info' | 'warning' | 'danger' | 'success';

/** `none` renders no live region: a notice that is part of the content from the start. */
type BannerRole = 'status' | 'alert' | 'none';

/** #1289: a close button at the end; the caller remembers the dismissal and stops rendering it. */
interface BannerDismiss {
    /** The translated name of the icon-only button (`common:buttons.close`). */
    label: string;
    onDismiss: () => void;
}

interface Props {
    variant: BannerVariant;
    /** The body: a short text, or the text and its inline controls. */
    children: ReactNode;
    title?: string;
    /** Replaces the variant icon (offline, in-app browser). Always decorative. */
    icon?: LucideIcon;
    /** One `BannerAction`, on the right and vertically centred. */
    action?: ReactNode;
    /** 3+ lines of text: the icon stays on the first line. */
    long?: boolean;
    /** Defaults to `alert` for danger (a failure) and `status` for the rest. */
    role?: BannerRole;
    /** A close button after the action (sm ghost `IconButton`, 44 hit area). */
    dismiss?: BannerDismiss;
}

const VARIANT_ICONS: Record<BannerVariant, LucideIcon> = {
    info: InfoIcon,
    warning: TriangleAlertIcon,
    danger: CircleAlertIcon,
    success: CircleCheckIcon,
};

const BANNER_ICON_SIZE = 24;

/** The one inline notice (#1011): info, warning, danger or success, with an optional action. */
const Banner = ({ variant, children, title, icon, action, long = false, role, dismiss }: Props) => {
    const Icon = icon ?? VARIANT_ICONS[variant];
    const resolvedRole = role ?? (variant === 'danger' ? 'alert' : 'status');
    const className = [styles.root, styles[variant], long ? styles.long : undefined]
        .filter(Boolean)
        .join(' ');

    return (
        <div
            className={className}
            role={resolvedRole === 'none' ? undefined : resolvedRole}
            data-banner={variant}
            data-banner-long={long}
        >
            <span className={styles.icon} aria-hidden="true">
                <Icon size={BANNER_ICON_SIZE} />
            </span>
            <div className={styles.content}>
                {title ? <p className={styles.title}>{title}</p> : null}
                {typeof children === 'string' ? (
                    <p className={styles.text}>{children}</p>
                ) : (
                    children
                )}
            </div>
            {action ? (
                <div className={styles.actionSlot} data-banner-action>
                    {action}
                </div>
            ) : null}
            {dismiss ? (
                <div className={styles.dismissSlot} data-banner-dismiss>
                    <IconButton size="sm" aria-label={dismiss.label} onClick={dismiss.onDismiss}>
                        <XIcon aria-hidden="true" />
                    </IconButton>
                </div>
            ) : null}
        </div>
    );
};

type BannerActionProps = Omit<ButtonProps, 'size' | 'variant' | 'fullWidth'>;

/**
 * The DS `Button` (#1035) as the Banner action: sm (36) tertiary, with the Button's 44 px hit
 * area; `asChild` for a link. The label is the text colour, underlined (#1011), not the accent.
 */
const BannerAction = ({ className, ...props }: BannerActionProps) => (
    <Button
        {...props}
        variant="tertiary"
        size="sm"
        className={[styles.action, className].filter(Boolean).join(' ')}
    />
);

export { Banner, BannerAction };
export type { BannerDismiss, BannerRole, BannerVariant };
