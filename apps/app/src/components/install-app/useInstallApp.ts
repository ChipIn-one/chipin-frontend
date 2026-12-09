import { getInstallMethod, type InstallMethod } from 'helpers/pwaInstall';
import { type PwaInstallOutcome, usePwaStore } from 'store/pwaStore';

const readUserAgent = (): string => (typeof navigator === 'undefined' ? '' : navigator.userAgent);

// Older engines (and jsdom) lack `maxTouchPoints`: read it as no touch.
const readMaxTouchPoints = (): number => {
    const value: unknown = typeof navigator === 'undefined' ? undefined : navigator.maxTouchPoints;

    return typeof value === 'number' ? value : 0;
};

const readTelegramHint = (): boolean =>
    typeof window !== 'undefined' && 'TelegramWebviewProxy' in window;

export interface InstallApp {
    /** USR-098: how ChipIn installs here; `null` hides every install suggestion. */
    method: InstallMethod | null;
    /** USR-101: the browser's own install dialog from the stored event. */
    prompt: () => Promise<PwaInstallOutcome>;
}

/** #1133: the install method of this browser, re-read when the PWA store changes. */
export const useInstallApp = (): InstallApp => {
    const isInstalled = usePwaStore(state => state.isPwaInstalled);
    const hasPromptEvent = usePwaStore(state => state.pwaInstallPrompt !== null);
    const prompt = usePwaStore(state => state.callPWAInstall);
    const method = getInstallMethod({
        isInstalled,
        hasPromptEvent,
        userAgent: readUserAgent(),
        maxTouchPoints: readMaxTouchPoints(),
        hasTelegramWebviewProxy: readTelegramHint(),
    });

    return { method, prompt };
};
