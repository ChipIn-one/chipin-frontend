import { Spinner } from '@radix-ui/themes';
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Toaster } from 'sonner';

import styles from './AppToaster.module.css';

/**
 * One toast at a time (#1011). This only hides older toasts; `helpers/toast` dismisses the current
 * toast before it shows a new one, so no hidden toast keeps its timer or comes back.
 */
const VISIBLE_TOASTS = 1;

/** The gap between a toast and what it sits above (tab bar, FAB, sheet top, screen edge). */
const TOAST_GAP_PX = 16;

// Sonner's own runtime stylesheet gives the toaster a huge z-index of its own; an inline style
// (spread onto the toaster list) wins over it and puts the toaster on the token scale (NET-003).
const TOASTER_STYLE: CSSProperties = { zIndex: 'var(--cp-z-toast)' };

const ICON_SIZE_PX = 20;

const TOAST_ICONS = {
    success: <CircleCheckIcon size={ICON_SIZE_PX} />,
    info: <InfoIcon size={ICON_SIZE_PX} />,
    warning: <TriangleAlertIcon size={ICON_SIZE_PX} />,
    error: <CircleAlertIcon size={ICON_SIZE_PX} />,
    loading: <Spinner size="2" />,
};

const TOAST_CLASS_NAMES = {
    toast: styles.toast,
    icon: styles.icon,
    description: styles.description,
    actionButton: styles.action,
    closeButton: styles.close,
    success: styles.success,
    error: styles.error,
};

interface Props {
    theme: 'light' | 'dark';
    isMobile: boolean;
    /** Distance from the bottom edge: 16 above the tab bar, the FAB or an open sheet top. */
    bottomOffset?: number;
}

/**
 * The one toaster (#1011), rendered by `TopLayer`: inverse surface, elevation 3, one toast at a
 * time, at the bottom (never over the top-bar controls). Sonner's section is the polite live region
 * that announces each toast; its label and the close label come from i18n.
 */
const AppToaster = ({ theme, isMobile, bottomOffset = TOAST_GAP_PX }: Props) => {
    const { t } = useTranslation(['toasts', 'common']);
    const offset = { bottom: bottomOffset, left: TOAST_GAP_PX, right: TOAST_GAP_PX };

    return (
        <Toaster
            theme={theme}
            className={styles.toaster}
            style={TOASTER_STYLE}
            visibleToasts={VISIBLE_TOASTS}
            position={isMobile ? 'bottom-center' : 'bottom-left'}
            offset={offset}
            mobileOffset={offset}
            containerAriaLabel={t('toasts:common.region')}
            icons={TOAST_ICONS}
            toastOptions={{
                classNames: TOAST_CLASS_NAMES,
                closeButtonAriaLabel: t('common:buttons.close'),
            }}
        />
    );
};

export { AppToaster, TOAST_GAP_PX, VISIBLE_TOASTS };
