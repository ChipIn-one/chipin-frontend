import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { resolveApiErrorMessageFromError } from 'helpers/errors';
import { toast } from 'helpers/toast';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useAuthStore } from 'store/authStore';

/**
 * Sign out on other devices (phone Privacy & Security row, desktop pane button, #1235): ends the
 * other sessions and keeps this one; one request at a time, online only (§2.9).
 */
const useLogoutOtherDevices = () => {
    const { t } = useTranslation('settings');
    const logoutOtherDevices = useAuthStore(s => s.logoutOtherDevices);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    // §2.9: an action, so the flag is read here instead of an `<OnlineOnly>` wrapper.
    const isBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.logoutOtherDevices);

    const onLogoutOtherDevices = () => {
        if (isLoggingOut || isBlocked) {
            return;
        }
        setIsLoggingOut(true);

        logoutOtherDevices()
            .then(() => {
                toast.success(t('toasts:settings.logoutOtherDevicesSuccess'));
            })
            .catch((error: unknown) => {
                toast.error(
                    resolveApiErrorMessageFromError(error, t('toasts:common.requestFailed')),
                );
            })
            .finally(() => {
                setIsLoggingOut(false);
            });
    };

    return { isLoggingOut, isBlocked, onLogoutOtherDevices };
};

export { useLogoutOtherDevices };
