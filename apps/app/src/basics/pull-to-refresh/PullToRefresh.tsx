import { type CSSProperties, type ReactNode, type TouchEvent, useRef, useState } from 'react';
import { VisuallyHidden } from 'radix-ui';
import { useTranslation } from 'react-i18next';

import styles from './PullToRefresh.module.css';

/** The pull (after the 0.5 resistance) that starts a refresh, and the most the spinner travels. */
const PULL_THRESHOLD_PX = 64;
const PULL_MAX_PX = 96;
const PULL_RESISTANCE = 0.5;

interface PullToRefreshProps {
    /**
     * Refetches the page's queries (TanStack `refetch`); the spinner stays until it settles. The
     * page patches nothing itself: failures show in the page's own error state with its Retry.
     */
    onRefresh: () => Promise<unknown>;
    /** No pull starts (offline: a refetch would pause and never settle). */
    disabled?: boolean;
    children: ReactNode;
}

const isAtTop = () => window.scrollY <= 0;

/**
 * Pull to refresh (#1015, Platforms "Pull to refresh"): one circular spinner under the top bar.
 * Touch only (a mouse or a keyboard never triggers it), it starts only with the page scrolled to
 * the top and a downward pull, and its listeners are passive: it never blocks the native scroll.
 */
const PullToRefresh = ({ onRefresh, disabled = false, children }: PullToRefreshProps) => {
    const { t } = useTranslation('common');
    const startYRef = useRef<number | null>(null);
    const [pull, setPull] = useState(0);
    const [isRefreshing, setIsRefreshing] = useState(false);

    const reset = () => {
        startYRef.current = null;
        setPull(0);
    };

    const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
        const touch = event.touches[0];

        startYRef.current = !disabled && !isRefreshing && touch && isAtTop() ? touch.clientY : null;
    };

    const onTouchMove = (event: TouchEvent<HTMLDivElement>) => {
        const touch = event.touches[0];
        const startY = startYRef.current;

        if (startY === null || !touch) {
            return;
        }
        // The page scrolled (or the finger went up): the native scroll owns the gesture.
        if (!isAtTop()) {
            reset();
            return;
        }
        setPull(Math.min(Math.max(0, (touch.clientY - startY) * PULL_RESISTANCE), PULL_MAX_PX));
    };

    const onTouchEnd = () => {
        const shouldRefresh = startYRef.current !== null && pull >= PULL_THRESHOLD_PX;

        reset();
        if (!shouldRefresh) {
            return;
        }
        setIsRefreshing(true);
        void onRefresh().finally(() => {
            setIsRefreshing(false);
        });
    };

    const indicatorHeight = isRefreshing ? PULL_THRESHOLD_PX : pull;
    const indicatorStyle: CSSProperties & Record<'--_pull' | '--_turn', string> = {
        '--_pull': `${indicatorHeight}px`,
        '--_turn': `${(pull / PULL_THRESHOLD_PX) * 270}deg`,
    };

    return (
        <div
            className={styles.root}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onTouchCancel={reset}
        >
            <div
                className={styles.indicator}
                style={indicatorStyle}
                data-state={isRefreshing ? 'refreshing' : pull > 0 ? 'pulling' : 'idle'}
                data-ready={pull >= PULL_THRESHOLD_PX || undefined}
                aria-hidden={!isRefreshing}
            >
                <span className={styles.spinner} />
            </div>
            <VisuallyHidden.Root aria-live="polite">
                {isRefreshing ? t('pullToRefresh.refreshing') : null}
            </VisuallyHidden.Root>
            {children}
        </div>
    );
};

export { PULL_THRESHOLD_PX, PullToRefresh, type PullToRefreshProps };
