import * as Sentry from '@sentry/react';
import i18n from 'i18next';
import { create } from 'zustand';

import { checkIsPwaInstalled } from 'helpers/pwa';
import { toast } from 'helpers/toast';

/**
 * The end of `callPWAInstall`: `accepted` and `dismissed` are the person's choice in the browser's
 * dialog; `unavailable` — no stored event; `failed` — the browser refused (the event is dropped).
 */
export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable' | 'failed';

interface PwaStore {
    isPwaInstalled: boolean;
    pwaInstallPrompt: BeforeInstallPromptEvent | null;
    isSwUpdateAvailable: boolean;
    setIsPwaInstalled: (isPwaInstalled: boolean) => void;
    setPwaInstallPrompt: (pwaInstallPrompt: BeforeInstallPromptEvent | null) => void;
    setIsSwUpdateAvailable: (isSwUpdateAvailable: boolean) => void;
    callPWAInstall: () => Promise<PwaInstallOutcome>;
}

const initialPWAStore = {
    isPwaInstalled: checkIsPwaInstalled(),
    pwaInstallPrompt: null,
    isSwUpdateAvailable: false,
};

export const usePwaStore = create<PwaStore>((set, get) => ({
    ...initialPWAStore,

    setIsPwaInstalled: (isPwaInstalled: boolean) => {
        set({ isPwaInstalled });
    },

    setPwaInstallPrompt: (pwaInstallPrompt: BeforeInstallPromptEvent | null) => {
        set({ pwaInstallPrompt });
    },

    setIsSwUpdateAvailable: (isSwUpdateAvailable: boolean) => {
        set({ isSwUpdateAvailable });
    },

    callPWAInstall: (): Promise<PwaInstallOutcome> => {
        const { pwaInstallPrompt } = get();

        if (!pwaInstallPrompt) {
            return Promise.resolve('unavailable');
        }

        return pwaInstallPrompt
            .prompt()
            .then(() => pwaInstallPrompt.userChoice)
            .then(({ outcome }): PwaInstallOutcome => {
                if (outcome === 'accepted') {
                    set({ isPwaInstalled: true, pwaInstallPrompt: null });
                    toast.success(i18n.t('toasts:pwa.installing'));
                    return 'accepted';
                }

                set({ pwaInstallPrompt: null });
                return 'dismissed';
            })
            .catch((error: unknown): PwaInstallOutcome => {
                // A deferred install prompt cannot be reused after prompt(), so drop it.
                set({ pwaInstallPrompt: null });
                Sentry.captureException(error);
                return get().isPwaInstalled ? 'accepted' : 'failed';
            });
    },
}));
