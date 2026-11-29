import { PROP_COLOR } from '@chipin/tokens/theme';
import { Button } from '@radix-ui/themes';
import {
    CircleAlertIcon,
    CircleCheckIcon,
    InfoIcon,
    type LucideIcon,
    TriangleAlertIcon,
} from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import styles from './Banner.module.css';

type BannerVariant = 'info' | 'warning' | 'danger' | 'success';

/** `none` renders no live region: a notice that is part of the content from the start. */
type BannerRole = 'status' | 'alert' | 'none';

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
}

const VARIANT_ICONS: Record<BannerVariant, LucideIcon> = {
    info: InfoIcon,
    warning: TriangleAlertIcon,
    danger: CircleAlertIcon,
    success: CircleCheckIcon,
};

const BANNER_ICON_SIZE = 24;

/** The one inline notice (#1011): info, warning, danger or success, with an optional action. */
const Banner = ({ variant, children, title, icon, action, long = false, role }: Props) => {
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
        </div>
    );
};

type BannerActionProps = Omit<ComponentProps<typeof Button>, 'size' | 'variant' | 'color'>;

/** The small (36) tertiary Banner button with a 44 px hit area; `asChild` for a link. */
const BannerAction = ({ className, type, asChild, ...props }: BannerActionProps) => (
    <Button
        {...props}
        asChild={asChild}
        type={asChild ? undefined : (type ?? 'button')}
        size="2"
        variant="ghost"
        color={PROP_COLOR.neutral}
        highContrast
        className={[styles.action, className].filter(Boolean).join(' ')}
    />
);

export { Banner, BannerAction };
export type { BannerRole, BannerVariant };
