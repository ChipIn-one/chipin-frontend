import { useEffect, useRef, useState } from 'react';
import { Button, Dialog } from '@radix-ui/themes';
import { CloudOffIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useConnectivityStore } from 'store/connectivityStore';

import { ResultScreen } from 'basics/result-screen';

import styles from './BackendUnavailablePage.module.css';

const BackendUnavailablePage = () => {
    const { t } = useTranslation('errors');
    const retryBackendHealth = useConnectivityStore(state => state.retryBackendHealth);
    const [isChecking, setIsChecking] = useState(false);
    const [hasRetryFailed, setHasRetryFailed] = useState(false);
    const isMountedRef = useRef(true);

    useEffect(() => {
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const onTryAgain = (): void => {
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

    // NET-002/NET-005: a blocking dialog (focus stays in it, Escape and outside clicks do nothing)
    // that shows the full-page ResultScreen (#1011); Try again stays focusable and operable.
    return (
        <Dialog.Root open>
            <Dialog.Content
                className={styles.root}
                onEscapeKeyDown={event => event.preventDefault()}
                onInteractOutside={event => event.preventDefault()}
            >
                <ResultScreen
                    icon={CloudOffIcon}
                    fullHeight
                    title={t('backendUnavailable.title')}
                    description={t('backendUnavailable.description')}
                    renderTitle={({ className, children }) => (
                        <Dialog.Title as="h1" className={className}>
                            {children}
                        </Dialog.Title>
                    )}
                    renderDescription={({ className, children }) => (
                        <Dialog.Description className={className}>{children}</Dialog.Description>
                    )}
                    action={
                        <Button
                            type="button"
                            size="4"
                            disabled={isChecking}
                            loading={isChecking}
                            aria-busy={isChecking}
                            onClick={onTryAgain}
                        >
                            {t('backendUnavailable.tryAgain')}
                        </Button>
                    }
                    footer={
                        <p
                            className={styles.retryMessage}
                            role="status"
                            aria-live="polite"
                            aria-hidden={!hasRetryFailed}
                            data-visible={hasRetryFailed}
                        >
                            {t('backendUnavailable.retryFailed')}
                        </p>
                    }
                />
            </Dialog.Content>
        </Dialog.Root>
    );
};

export { BackendUnavailablePage };
