import { createPortal } from 'react-dom';
import { Theme } from '@radix-ui/themes';

import { UpdateRequiredScreen } from 'app/pwa/UpdateRequiredScreen';
import { useIsMobile } from 'hooks/common';
import { selectResolvedAppearance, useAppearanceStore } from 'store/ui-prefs';

import { AppToaster } from 'basics/toast';
import { OfflineStatus } from 'components/offline-status';

import { useToastBottomOffset } from './useToastBottomOffset';

/**
 * Notices above every dialog, sheet and the unavailable screen (NET-003, NET-004), and the
 * blocking update screen above them all. The root Radix
 * theme is a `z-index: 0` stacking context and the dialogs are portaled after it, so the layer is
 * portaled out of it: into the app root container (a sibling of the root theme, which the session
 * expiry of `AuthLayout` does not hide), or `<body>` when there is none. It is also outside the
 * content that `BackendUnavailableGate` makes inert. The nested `Theme` (not root: no stacking
 * context, no background) keeps the Radix variables and the appearance of the app for the icons.
 */
const TopLayer = () => {
    const appearance = useAppearanceStore(selectResolvedAppearance);
    const isMobile = useIsMobile();
    const bottomOffset = useToastBottomOffset(isMobile);

    return createPortal(
        <Theme data-top-layer="">
            <AppToaster theme={appearance} isMobile={isMobile} bottomOffset={bottomOffset} />
            <OfflineStatus />
            {/* Last and at `--cp-z-blocking`: the blocking update screen covers the toasts too. */}
            <UpdateRequiredScreen />
        </Theme>,
        document.getElementById('root') ?? document.body,
    );
};

export { TopLayer };
