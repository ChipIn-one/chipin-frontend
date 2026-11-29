import { useEffect, useRef, useState } from 'react';
import * as Sentry from '@sentry/react';
import { TriangleAlertIcon } from 'lucide-react';

import { APP_VERSION } from 'constants/version';
import { checkForServiceWorkerUpdate, reloadApp, updateServiceWorker } from 'helpers/appUpdate';
import { i18n } from 'i18n';

import BackgroundBox from 'basics/BackgroundBox';
import { ResultScreen } from 'basics/result-screen';

import './styles.css';

interface GlobalErrorFallbackProps {
    timestamp: string;
}

const RECOVERY_ACTION = {
    manualReload: 'manual-reload',
    updateApplied: 'update-applied',
} as const;

type RecoveryAction = (typeof RECOVERY_ACTION)[keyof typeof RECOVERY_ACTION];

const reportRecoveryAction = (action: RecoveryAction, timestamp: string): void => {
    try {
        Sentry.captureMessage('Application recovery action', {
            extra: {
                action,
                appVersion: APP_VERSION,
                errorTimestamp: timestamp,
            },
            level: 'info',
            tags: {
                errorBoundary: 'global',
                recoveryAction: action,
            },
        });
    } catch {
        // Recovery must continue when diagnostics are unavailable or offline.
    }
};

const GlobalErrorFallback = ({ timestamp }: GlobalErrorFallbackProps) => {
    const [isActionPending, setIsActionPending] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const [isUpdateAvailable, setIsUpdateAvailable] = useState(false);
    const isActionPendingRef = useRef(false);

    useEffect(() => {
        let isMounted = true;

        checkForServiceWorkerUpdate().then(
            hasWaitingWorker => {
                if (isMounted) {
                    setIsUpdateAvailable(hasWaitingWorker);
                }
            },
            () => {
                // Recovery UI can continue without an update check result.
            },
        );

        return () => {
            isMounted = false;
        };
    }, []);

    // ResultScreen "Something went wrong" (#1011): one Reload. With a waiting worker it applies the
    // update (spec 04 §2.11, A-26: the single update path of `ServiceWorkerManager`, which reloads
    // once the new worker takes control, or after its timeout when the activation fails).
    const onReload = (): void => {
        if (isActionPendingRef.current) {
            return;
        }

        isActionPendingRef.current = true;
        setIsActionPending(true);

        if (isUpdateAvailable) {
            setIsUpdating(true);
            reportRecoveryAction(RECOVERY_ACTION.updateApplied, timestamp);
            void updateServiceWorker(true, { keepDraft: false });
            return;
        }

        reportRecoveryAction(RECOVERY_ACTION.manualReload, timestamp);
        // The open draft may be what crashed: it is not saved for after the reload (no crash loop).
        reloadApp({ keepDraft: false });
    };

    // Rendered without the Radix theme (a crash outside the providers): a native button styled by
    // `styles.css`, inside the token-styled ResultScreen.
    return (
        <BackgroundBox>
            {/* The root Radix theme is gone here, so its `color-scheme` is too: the wrapper sets the
                page surface and the scheme itself (`.dark` on <html> stays). */}
            <div className="global-error" data-global-error>
                <ResultScreen
                    as="main"
                    role="alert"
                    fullHeight
                    icon={TriangleAlertIcon}
                    tone="danger"
                    title={i18n.t('errorBoundary.title')}
                    description={i18n.t('errorBoundary.description')}
                    action={
                        <button
                            className="global-error__action"
                            type="button"
                            disabled={isActionPending}
                            onClick={onReload}
                        >
                            {isUpdating
                                ? i18n.t('errorBoundary.updatingApp')
                                : i18n.t('errorBoundary.reload')}
                        </button>
                    }
                />
            </div>
        </BackgroundBox>
    );
};

export { GlobalErrorFallback };
