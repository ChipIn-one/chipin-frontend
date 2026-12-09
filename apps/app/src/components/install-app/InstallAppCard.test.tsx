import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { LS_KEY_PWA_INSTALL, LS_KEY_USER, lsKeyEarlySupporterPromo } from 'constants/localstorage';
import { DAY } from 'constants/time';
import { getPwaInstallRecord, type PwaInstallRecord, resetTabUserId } from 'helpers/localStorage';
import { useConnectivityStore } from 'store/connectivityStore';
import { type PwaInstallOutcome, usePwaStore } from 'store/pwaStore';

import { InstallAppCard } from './InstallAppCard';
import { InstallAppRow } from './InstallAppRow';

import 'i18n/index';

const isDesktop = vi.hoisted(() => ({ value: false }));

vi.mock('hooks/common', async importOriginal => ({
    ...(await importOriginal<typeof import('hooks/common')>()),
    useIsDesktop: () => isDesktop.value,
}));

const IPHONE_SAFARI =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const CARD_NAME = 'Install ChipIn';

const promptEvent = (outcome: 'accepted' | 'dismissed'): BeforeInstallPromptEvent =>
    ({
        platforms: [],
        prompt: () => Promise.resolve(),
        userChoice: Promise.resolve({ outcome, platform: 'web' }),
    }) as unknown as BeforeInstallPromptEvent;

const stubBrowser = (userAgent: string, maxTouchPoints = 0) => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
        value: maxTouchPoints,
        configurable: true,
    });
};

const storeRecord = (record: PwaInstallRecord) => {
    localStorage.setItem(LS_KEY_PWA_INSTALL, JSON.stringify(record));
};

const renderCard = (props: { isHomeCalm?: boolean; hasGroups?: boolean } = {}) =>
    render(
        <InstallAppCard
            isHomeCalm={props.isHomeCalm ?? true}
            hasGroups={props.hasGroups ?? true}
        />,
    );

const { callPWAInstall } = usePwaStore.getState();

const queryCard = () => screen.queryByRole('region', { name: CARD_NAME });

beforeEach(() => {
    localStorage.clear();
    isDesktop.value = false;
    stubBrowser(ANDROID_CHROME);
    usePwaStore.setState({ isPwaInstalled: false, pwaInstallPrompt: null, callPWAInstall });
    resetTabUserId();
    useConnectivityStore.setState({ mode: 'online' });
});

afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(window.navigator, 'maxTouchPoints');
});

test('USR-098 Android: no card without a stored install event', () => {
    storeRecord({ dismissCount: 0, expenseSavedAt: Date.now() });

    renderCard();

    expect(queryCard()).toBeNull();
});

test('USR-098 no card in the installed app', () => {
    storeRecord({ dismissCount: 0, expenseSavedAt: Date.now() });
    usePwaStore.setState({ isPwaInstalled: true, pwaInstallPrompt: promptEvent('accepted') });

    renderCard();

    expect(queryCard()).toBeNull();
});

test('USR-100 the card waits for a saved expense or a later-day visit', () => {
    usePwaStore.setState({ pwaInstallPrompt: promptEvent('accepted') });

    renderCard();

    expect(queryCard()).toBeNull();
    // The first Home visit in a browser that can install is recorded for the later-day reason.
    expect(getPwaInstallRecord().firstSeenAt).toBeTypeOf('number');
});

test('USR-100 the card waits for a calm Home, online, below lg', () => {
    storeRecord({ dismissCount: 0, expenseSavedAt: Date.now() });
    usePwaStore.setState({ pwaInstallPrompt: promptEvent('accepted') });

    const { rerender } = renderCard({ isHomeCalm: false });
    expect(queryCard()).toBeNull();

    isDesktop.value = true;
    rerender(<InstallAppCard isHomeCalm hasGroups />);
    expect(queryCard()).toBeNull();

    isDesktop.value = false;
    act(() => {
        useConnectivityStore.setState({ mode: 'offline' });
    });
    rerender(<InstallAppCard isHomeCalm hasGroups />);
    expect(queryCard()).toBeNull();

    act(() => {
        useConnectivityStore.setState({ mode: 'online' });
    });
    expect(queryCard()).not.toBeNull();
});

test('USR-100 not on the visit of a pending early supporter promo', () => {
    storeRecord({ dismissCount: 0, expenseSavedAt: Date.now() });
    usePwaStore.setState({ pwaInstallPrompt: promptEvent('accepted') });
    localStorage.setItem(LS_KEY_USER, JSON.stringify({ id: 'user-1', settings: {} }));
    localStorage.setItem(lsKeyEarlySupporterPromo('user-1'), JSON.stringify({ status: 'pending' }));

    renderCard();

    expect(queryCard()).toBeNull();
});

test('USR-101 Android: the row opens the browser dialog; accepting hides the card', async () => {
    const user = userEvent.setup();
    storeRecord({ dismissCount: 0, expenseSavedAt: Date.now() });
    usePwaStore.setState({ pwaInstallPrompt: promptEvent('accepted') });
    renderCard();

    // USR-104: nothing takes the focus on show.
    expect(document.activeElement).toBe(document.body);

    await user.click(screen.getByRole('button', { name: /Install ChipIn/ }));

    await waitFor(() => {
        expect(queryCard()).toBeNull();
    });
    expect(usePwaStore.getState().isPwaInstalled).toBe(true);
    expect(getPwaInstallRecord().dismissCount).toBe(0);
});

test('USR-101 Android: Cancel in the browser dialog counts as not now', async () => {
    const user = userEvent.setup();
    storeRecord({ dismissCount: 0, expenseSavedAt: Date.now() });
    usePwaStore.setState({ pwaInstallPrompt: promptEvent('dismissed') });
    renderCard();

    await user.click(screen.getByRole('button', { name: /Install ChipIn/ }));

    await waitFor(() => {
        expect(getPwaInstallRecord().dismissCount).toBe(1);
    });
    expect(queryCard()).toBeNull();
});

test('USR-103 × hides the card for 30 days, the second × for good', async () => {
    const user = userEvent.setup();
    storeRecord({ dismissCount: 0, expenseSavedAt: Date.now() });
    usePwaStore.setState({ pwaInstallPrompt: promptEvent('accepted') });
    const { unmount } = renderCard();

    await user.click(screen.getByRole('button', { name: 'Not now' }));

    expect(queryCard()).toBeNull();
    expect(getPwaInstallRecord()).toMatchObject({ dismissCount: 1 });
    unmount();

    // 31 days later the card is back; its second × is final.
    storeRecord({
        dismissCount: 1,
        dismissedAt: Date.now() - 31 * DAY,
        expenseSavedAt: Date.now() - 40 * DAY,
    });
    renderCard();
    await user.click(screen.getByRole('button', { name: 'Not now' }));

    expect(queryCard()).toBeNull();
    expect(getPwaInstallRecord()).toMatchObject({ dismissCount: 2 });
});

test('USR-102 iOS Safari: the row opens the steps; closing them counts as not now', async () => {
    const user = userEvent.setup();
    stubBrowser(IPHONE_SAFARI, 5);
    storeRecord({ dismissCount: 0, expenseSavedAt: Date.now() });
    renderCard();

    await user.click(screen.getByRole('button', { name: /Install ChipIn/ }));

    const sheet = await screen.findByRole('dialog', { name: 'Add to Home Screen' });
    expect(sheet.textContent).toContain('Tap Add in the top right corner.');
    // USR-104: no text field in the steps, so no keyboard.
    expect(sheet.querySelector('input, textarea')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Got it' }));

    await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(queryCard()).toBeNull();
    expect(getPwaInstallRecord().dismissCount).toBe(1);
});

test('USR-099 the Settings row ignores the dismissals and hides once installed', () => {
    storeRecord({ dismissCount: 2, dismissedAt: Date.now() });
    usePwaStore.setState({ pwaInstallPrompt: promptEvent('accepted') });

    const { rerender } = render(<InstallAppRow />);

    expect(screen.getByRole('button', { name: /Install app/ }).textContent).toContain(
        'Add it to your home screen',
    );

    act(() => {
        usePwaStore.setState({ isPwaInstalled: true, pwaInstallPrompt: null });
    });
    rerender(<InstallAppRow />);

    expect(screen.queryByRole('button', { name: /Install app/ })).toBeNull();
});

test('USR-099 desktop: the row has an Install button and the own-window wording', async () => {
    const user = userEvent.setup();
    isDesktop.value = true;
    const prompt = vi.fn(() => Promise.resolve<PwaInstallOutcome>('accepted'));
    usePwaStore.setState({ pwaInstallPrompt: promptEvent('accepted'), callPWAInstall: prompt });

    render(<InstallAppRow />);

    expect(screen.getByText('Open ChipIn in its own window')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Install' }));
    expect(prompt).toHaveBeenCalledTimes(1);
});

test('USR-099 desktop Safari and Firefox: no row', () => {
    isDesktop.value = true;
    stubBrowser(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
    );

    const { container } = render(<InstallAppRow />);

    expect(container.textContent).toBe('');
});

test('USR-102 iOS Safari: the Settings row opens the steps', async () => {
    const user = userEvent.setup();
    stubBrowser(IPHONE_SAFARI, 5);
    render(<InstallAppRow />);

    await user.click(screen.getByRole('button', { name: /Install app/ }));

    expect(await screen.findByRole('dialog', { name: 'Add to Home Screen' })).toBeTruthy();
});
