import { useEffect, useRef, useState } from 'react';
import { Box } from '@radix-ui/themes';
import { WifiOffIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useTabUserId } from 'hooks/useTabUserId';
import { useConnectivityStore } from 'store/connectivityStore';

import { Banner, BannerAction } from 'basics/banner';

const noticeKey = (hasRetryFailed: boolean, hasSavedUser: boolean) => {
    if (hasRetryFailed) {
        return hasSavedUser ? 'network.retryFailed' : 'network.retryFailedNoData';
    }
    return hasSavedUser ? 'network.offlineBanner' : 'network.offlineBannerNoData';
};

// Mounted only while offline, so every offline episode starts with fresh retry state.
const OfflineNotice = () => {
    const { t } = useTranslation('errors');
    const retryBackendHealth = useConnectivityStore(state => state.retryBackendHealth);
    const [isChecking, setIsChecking] = useState(false);
    const [hasRetryFailed, setHasRetryFailed] = useState(false);
    const isMountedRef = useRef(true);
    // NET-001: with no user saved on this device there is no saved data to speak of.
    const hasSavedUser = useTabUserId() !== undefined;

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const onRetry = (): void => {
        if (isChecking) {
            return;
        }
        setIsChecking(true);
        setHasRetryFailed(false);

        retryBackendHealth()
            .then(
                () => undefined,
                () => {
                    if (isMountedRef.current) {
                        setHasRetryFailed(true);
                    }
                },
            )
            .finally(() => {
                if (isMountedRef.current) {
                    setIsChecking(false);
                }
            });
    };

    return (
        <Box mb="3">
            <Banner
                variant="warning"
                icon={WifiOffIcon}
                action={
                    <BannerAction loading={isChecking} disabled={isChecking} onClick={onRetry}>
                        {t('network.retry')}
                    </BannerAction>
                }
            >
                {t(noticeKey(hasRetryFailed, hasSavedUser))}
            </Banner>
        </Box>
    );
};

/**
 * Non-blocking notice while the network is not usable (spec 03 §1.8): a warning `Banner` with a
 * visible Retry (#1011); the app stays usable. Retry probes `/health`: the way out when the browser
 * never fires `online` (DNS/TLS failure, captive portal) and nothing else sends a request.
 */
const OfflineBanner = () => {
    const isOffline = useConnectivityStore(state => state.mode === 'offline');

    return isOffline ? <OfflineNotice /> : null;
};

export { OfflineBanner };
