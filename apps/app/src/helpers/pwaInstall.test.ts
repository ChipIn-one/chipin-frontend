import { beforeEach, describe, expect, test } from 'vitest';

import { LS_KEY_PWA_INSTALL } from 'constants/localstorage';
import { DAY } from 'constants/time';

import { getPwaInstallRecord, type PwaInstallRecord } from './localStorage';
import {
    getInstallMethod,
    hasInstallReason,
    type InstallEnvironment,
    isInstallCardSnoozed,
    markInstallExpenseSaved,
    markInstallFirstSeen,
    withInstallCardDismissed,
} from './pwaInstall';

// Keep the samples current: browser user agents drift as the browsers update.
const UA = {
    iphoneSafari:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    ipadOsSafari:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    iphoneChrome:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    iphoneFirefox:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
    iphoneEdge:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.2903.68 Mobile/15E148 Safari/605.1.15',
    iphoneGoogleApp:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/343.0.695551749 Mobile/15E148 Safari/604.1',
    iphoneInstagram:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 659456133)',
    iphoneWebView:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    macSafari:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    macFirefox:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
    androidChrome:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};

const environment = (overrides: Partial<InstallEnvironment>): InstallEnvironment => ({
    isInstalled: false,
    hasPromptEvent: false,
    userAgent: UA.androidChrome,
    maxTouchPoints: 0,
    ...overrides,
});

const NOW = new Date(2026, 11, 9, 12, 0).getTime();

describe('USR-098 install method', () => {
    test('a stored beforeinstallprompt installs through the browser dialog', () => {
        expect(getInstallMethod(environment({ hasPromptEvent: true }))).toBe('prompt');
    });

    test('nothing in the installed app, even with a stored event or on iOS Safari', () => {
        expect(getInstallMethod(environment({ isInstalled: true, hasPromptEvent: true }))).toBe(
            null,
        );
        expect(
            getInstallMethod(
                environment({ isInstalled: true, userAgent: UA.iphoneSafari, maxTouchPoints: 5 }),
            ),
        ).toBe(null);
    });

    test('nothing without an install event outside iOS Safari', () => {
        expect(getInstallMethod(environment({ userAgent: UA.androidChrome }))).toBe(null);
        expect(getInstallMethod(environment({ userAgent: UA.macSafari }))).toBe(null);
        expect(getInstallMethod(environment({ userAgent: UA.macFirefox }))).toBe(null);
    });

    test('Safari on iPhone and on iPadOS (a Mac user agent with touch) shows the steps', () => {
        expect(
            getInstallMethod(environment({ userAgent: UA.iphoneSafari, maxTouchPoints: 5 })),
        ).toBe('ios-steps');
        expect(
            getInstallMethod(environment({ userAgent: UA.ipadOsSafari, maxTouchPoints: 5 })),
        ).toBe('ios-steps');
    });

    test('other iOS browsers and in-app browsers show nothing', () => {
        for (const userAgent of [
            UA.iphoneChrome,
            UA.iphoneFirefox,
            UA.iphoneEdge,
            UA.iphoneGoogleApp,
            UA.iphoneInstagram,
            UA.iphoneWebView,
        ]) {
            expect(getInstallMethod(environment({ userAgent, maxTouchPoints: 5 }))).toBe(null);
        }
        expect(
            getInstallMethod(
                environment({
                    userAgent: UA.iphoneSafari,
                    maxTouchPoints: 5,
                    hasTelegramWebviewProxy: true,
                }),
            ),
        ).toBe(null);
    });
});

describe('USR-100 reason to suggest the install', () => {
    const empty: PwaInstallRecord = { dismissCount: 0 };

    test('none before an expense is saved here or a later-day visit', () => {
        expect(hasInstallReason(empty, true, NOW)).toBe(false);
        expect(hasInstallReason({ ...empty, firstSeenAt: NOW - 60_000 }, true, NOW)).toBe(false);
    });

    test('an expense saved in this browser', () => {
        expect(hasInstallReason({ ...empty, expenseSavedAt: NOW }, false, NOW)).toBe(true);
    });

    test('a later day than the first Home visit, with a group', () => {
        const yesterday = new Date(2026, 11, 8, 23, 30).getTime();

        expect(hasInstallReason({ ...empty, firstSeenAt: yesterday }, true, NOW)).toBe(true);
        expect(hasInstallReason({ ...empty, firstSeenAt: yesterday }, false, NOW)).toBe(false);
    });
});

describe('USR-103 dismissal of the Home card', () => {
    test('the first dismissal hides the card for 30 days', () => {
        const once = withInstallCardDismissed({ dismissCount: 0 }, NOW);

        expect(once).toEqual({ dismissCount: 1, dismissedAt: NOW });
        expect(isInstallCardSnoozed(once, NOW + 29 * DAY)).toBe(true);
        expect(isInstallCardSnoozed(once, NOW + 30 * DAY)).toBe(false);
    });

    test('the second dismissal is final', () => {
        const twice = withInstallCardDismissed(
            withInstallCardDismissed({ dismissCount: 0 }, NOW),
            NOW + 31 * DAY,
        );

        expect(twice.dismissCount).toBe(2);
        expect(isInstallCardSnoozed(twice, NOW + 3650 * DAY)).toBe(true);
        expect(withInstallCardDismissed(twice, NOW).dismissCount).toBe(2);
    });

    test('never dismissed: not snoozed', () => {
        expect(isInstallCardSnoozed({ dismissCount: 0 }, NOW)).toBe(false);
    });
});

describe('USR-100 / USR-103 the per-device record', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('keeps the first saved expense and the first visit', () => {
        markInstallExpenseSaved(NOW);
        markInstallExpenseSaved(NOW + DAY);
        markInstallFirstSeen(NOW + 5);
        markInstallFirstSeen(NOW + DAY);

        expect(getPwaInstallRecord()).toEqual({
            expenseSavedAt: NOW,
            firstSeenAt: NOW + 5,
            dismissCount: 0,
        });
    });

    test('reads an invalid stored record field by field', () => {
        localStorage.setItem(
            LS_KEY_PWA_INSTALL,
            JSON.stringify({ expenseSavedAt: 'x', firstSeenAt: NOW, dismissCount: -1 }),
        );
        expect(getPwaInstallRecord()).toEqual({ firstSeenAt: NOW, dismissCount: 0 });

        localStorage.setItem(LS_KEY_PWA_INSTALL, '{broken');
        expect(getPwaInstallRecord()).toEqual({ dismissCount: 0 });

        localStorage.setItem(LS_KEY_PWA_INSTALL, JSON.stringify([1, 2]));
        expect(getPwaInstallRecord()).toEqual({ dismissCount: 0 });
    });
});
