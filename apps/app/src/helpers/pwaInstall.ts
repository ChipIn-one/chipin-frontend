// #1133 (KB USR-098…USR-104): the in-app suggestion to install ChipIn (Home card below `lg`,
// Settings › App row). Pure rules of their inputs; the callers read the user agent, the PWA store
// and the clock. The per-device record lives in localStorage (`helpers/localStorage`).
import { DAY } from 'constants/time';

import { detectInAppBrowser } from './inAppBrowser';
import { getPwaInstallRecord, type PwaInstallRecord, setPwaInstallRecord } from './localStorage';

/**
 * How this browser installs ChipIn: `prompt` — the stored `beforeinstallprompt` (Android Chrome,
 * desktop Chrome / Edge); `ios-steps` — Safari on iPhone or iPad, which has no install event, so
 * the Add to Home Screen steps.
 */
export type InstallMethod = 'prompt' | 'ios-steps';

export interface InstallEnvironment {
    /** The app runs installed (`display-mode: standalone`, `navigator.standalone`, `appinstalled`). */
    isInstalled: boolean;
    /** A `beforeinstallprompt` event is stored and not used yet. */
    hasPromptEvent: boolean;
    userAgent: string;
    /** `navigator.maxTouchPoints`: iPadOS Safari reports a Mac user agent with touch. */
    maxTouchPoints: number;
    /** `window.TelegramWebviewProxy` exists (Telegram's iOS webview has no user agent token). */
    hasTelegramWebviewProxy?: boolean;
}

/** USR-103: the first × (or a cancelled install dialog, or closed steps) hides the card this long. */
export const INSTALL_CARD_SNOOZE_MS = 30 * DAY;
/** USR-103: the second × hides the card for good on this device. */
export const INSTALL_CARD_DISMISS_LIMIT = 2;

const IOS_DEVICE_PATTERN = /\b(iPhone|iPad|iPod)\b/;
const MAC_PATTERN = /\bMacintosh\b/;
// Safari's own user agent carries `Version/x` and `Safari/x`; WKWebView in-app browsers carry
// neither. Other iOS browsers keep both tokens but add their own: they are left out for now
// (owner, 2026-12-08: iOS Safari only).
const SAFARI_PATTERN = /\bVersion\/[\d.]+.*\bSafari\//;
const IOS_OTHER_BROWSER_PATTERN = /\b(CriOS|FxiOS|EdgiOS|OPiOS|OPT|GSA|YaBrowser|DuckDuckGo|Ddg)\//;

/** Safari on iPhone, iPod or iPad (iPadOS reports a Mac with touch), not another app's browser. */
export const isIosSafari = ({
    userAgent,
    maxTouchPoints,
    hasTelegramWebviewProxy = false,
}: Pick<
    InstallEnvironment,
    'userAgent' | 'maxTouchPoints' | 'hasTelegramWebviewProxy'
>): boolean => {
    const isIosDevice =
        IOS_DEVICE_PATTERN.test(userAgent) || (MAC_PATTERN.test(userAgent) && maxTouchPoints > 1);

    return (
        isIosDevice &&
        SAFARI_PATTERN.test(userAgent) &&
        !IOS_OTHER_BROWSER_PATTERN.test(userAgent) &&
        detectInAppBrowser(userAgent, { hasTelegramWebviewProxy }) === null
    );
};

/**
 * USR-098: how ChipIn can be installed here, or `null` (installed already, or a browser without
 * an install event: desktop Safari and Firefox, iOS browsers other than Safari, in-app browsers).
 */
export const getInstallMethod = (environment: InstallEnvironment): InstallMethod | null => {
    if (environment.isInstalled) {
        return null;
    }
    if (environment.hasPromptEvent) {
        return 'prompt';
    }

    return isIosSafari(environment) ? 'ios-steps' : null;
};

const startOfLocalDay = (time: number): number => {
    const date = new Date(time);

    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/**
 * USR-100: a reason to suggest the install: an expense was saved in this browser, or the person
 * comes back on a later day than the first Home visit here and has a group.
 */
export const hasInstallReason = (
    record: PwaInstallRecord,
    hasGroups: boolean,
    now: number,
): boolean =>
    record.expenseSavedAt !== undefined ||
    (hasGroups &&
        record.firstSeenAt !== undefined &&
        startOfLocalDay(record.firstSeenAt) < startOfLocalDay(now));

/** USR-103: the card is hidden for 30 days after the first dismissal and for good after the second. */
export const isInstallCardSnoozed = (record: PwaInstallRecord, now: number): boolean => {
    if (record.dismissCount >= INSTALL_CARD_DISMISS_LIMIT) {
        return true;
    }
    if (record.dismissCount === 0) {
        return false;
    }

    return record.dismissedAt === undefined || now - record.dismissedAt < INSTALL_CARD_SNOOZE_MS;
};

/** USR-103: the record after one more dismissal of the card at `now`. */
export const withInstallCardDismissed = (
    record: PwaInstallRecord,
    now: number,
): PwaInstallRecord => ({
    ...record,
    dismissCount: Math.min(record.dismissCount + 1, INSTALL_CARD_DISMISS_LIMIT),
    dismissedAt: now,
});

/** USR-100: an expense was saved in this browser (kept from the first one on). */
export const markInstallExpenseSaved = (now: number): void => {
    const record = getPwaInstallRecord();

    if (record.expenseSavedAt === undefined) {
        setPwaInstallRecord({ ...record, expenseSavedAt: now });
    }
};

/** USR-100: the first Home visit in this browser (kept from the first one on). */
export const markInstallFirstSeen = (now: number): void => {
    const record = getPwaInstallRecord();

    if (record.firstSeenAt === undefined) {
        setPwaInstallRecord({ ...record, firstSeenAt: now });
    }
};
