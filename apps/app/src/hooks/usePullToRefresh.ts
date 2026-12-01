import { useCallback, useSyncExternalStore } from 'react';
import { onlineManager } from '@tanstack/react-query';

import { isNetworkUsable } from 'shared/offline/network';

/** The longest the pull-to-refresh spinner waits for the refetch (#1015). */
export const PULL_TO_REFRESH_CAP_MS = 15_000;

const subscribeNetwork = (listener: () => void): (() => void) => onlineManager.subscribe(listener);

/**
 * The page side of pull to refresh (#1015): no refresh while the network is not usable (the
 * queries are `offlineFirst`, a refetch would pause and never settle), and the spinner ends when
 * the refetch settles, the network goes away (the fetch pauses) or after
 * `PULL_TO_REFRESH_CAP_MS`. The refetch itself keeps running; its failure is the page's Retry.
 */
export const usePullToRefresh = (refetch: () => Promise<unknown>) => {
    const isOnline = useSyncExternalStore(subscribeNetwork, isNetworkUsable);

    const onRefresh = useCallback((): Promise<unknown> => {
        if (!isNetworkUsable()) {
            return Promise.resolve();
        }

        let timer: ReturnType<typeof setTimeout> | undefined;
        let unsubscribe: (() => void) | undefined;
        const stop = new Promise<void>(resolve => {
            timer = setTimeout(resolve, PULL_TO_REFRESH_CAP_MS);
            unsubscribe = onlineManager.subscribe(online => {
                if (!online) {
                    resolve();
                }
            });
        });

        return Promise.race([refetch(), stop]).finally(() => {
            clearTimeout(timer);
            unsubscribe?.();
        });
    }, [refetch]);

    return { onRefresh, isDisabled: !isOnline };
};
