import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { copyTextToClipboard } from 'helpers/clipboard';
import { buildAndroidChromeIntentUrl, type InAppBrowser } from 'helpers/inAppBrowser';
import { SIGN_IN_ENTRY_LEFT_KEY } from 'helpers/url';

import { AuthButtons } from './AuthButtons';

import 'i18n/index';

vi.mock('assets/google-icon.svg?react', () => ({
    default: () => <svg aria-hidden="true" />,
}));

vi.mock('helpers/clipboard', () => ({ copyTextToClipboard: vi.fn() }));

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.mocked(copyTextToClipboard).mockReset();
    window.history.replaceState(null, '', '/');
});

const GOOGLE = 'Continue with Google';
const EMAIL = 'Continue with email';
const OPEN = 'Open in browser';
const COPY = 'Copy link';
const ANDROID_STEPS =
    /In the app menu \(⋮\), choose Open in Chrome, Open in browser or Open in external browser/;
const IOS_STEPS = 'Tap the menu at the top, then Open in browser.';
const INVITE_PATH = '/join/abc123?token=inv-tok_9&utm_source=instagram';

const ANDROID_FACEBOOK: InAppBrowser = { kind: 'facebook', platform: 'android' };
const ANDROID_TELEGRAM: InAppBrowser = { kind: 'telegram', platform: 'android' };
const ANDROID_INSTAGRAM: InAppBrowser = { kind: 'instagram', platform: 'android' };
const ANDROID_WEBVIEW: InAppBrowser = { kind: 'android-webview', platform: 'android' };
const IOS_INSTAGRAM: InAppBrowser = { kind: 'instagram', platform: 'ios' };

const renderAuthButtons = ({
    inAppBrowser = null,
    emailSignInEnabled = false,
    onEmailSignIn = vi.fn(),
}: {
    inAppBrowser?: InAppBrowser | null;
    emailSignInEnabled?: boolean;
    onEmailSignIn?: () => void;
} = {}) =>
    render(
        <AuthButtons
            inAppBrowser={inAppBrowser}
            emailSignInEnabled={emailSignInEnabled}
            onEmailSignIn={onEmailSignIn}
        />,
    );

const variantOf = (element: HTMLElement) => element.getAttribute('data-variant');

describe('AUTH-079 normal browser', () => {
    test('offers Continue with Google as a full-width card button and no email row until #710', () => {
        renderAuthButtons();

        const google = screen.getByRole('button', { name: GOOGLE });
        expect(variantOf(google)).toBe('secondary');
        expect(screen.queryByRole('button', { name: EMAIL })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Sign in with Apple' })).toBeNull();
    });

    test('leaves for Google sign-in once and keeps the button busy while the page unloads', async () => {
        const user = userEvent.setup();
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        renderAuthButtons();
        const button = screen.getByRole<HTMLButtonElement>('button', { name: GOOGLE });

        expect(button.disabled).toBe(false);
        await user.click(button);
        expect(assign).toHaveBeenCalledOnce();
        // Busy keeps the focus: aria-disabled, not a native disabled.
        expect(button.getAttribute('aria-disabled')).toBe('true');
        expect(button.getAttribute('aria-busy')).toBe('true');

        await user.click(button);
        expect(assign).toHaveBeenCalledOnce();
    });

    test.each([
        ['a bfcache restore (persisted pageshow) frees the button', true, 'false', 2],
        ['a fresh pageshow keeps the button busy', false, 'true', 1],
    ])('#1138 %s', async (_name, persisted, busy, assignCalls) => {
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        renderAuthButtons();
        const button = screen.getByRole<HTMLButtonElement>('button', { name: GOOGLE });

        const user = userEvent.setup();
        await user.click(button);
        expect(button.getAttribute('aria-busy')).toBe('true');

        act(() => {
            window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
        });

        expect(button.getAttribute('aria-busy') ?? 'false').toBe(busy);
        expect(button.getAttribute('aria-disabled') ?? 'false').toBe(busy);
        // Tappable again only after a restore: a second tap starts the sign-in once more.
        await user.click(button);
        expect(assign).toHaveBeenCalledTimes(assignCalls);
    });

    test('#710 flag on: Continue with email sits under Google as a secondary button', async () => {
        const onEmailSignIn = vi.fn();
        renderAuthButtons({ emailSignInEnabled: true, onEmailSignIn });

        const buttons = screen.getAllByRole('button');
        expect(buttons.map(button => button.textContent)).toEqual([GOOGLE, EMAIL]);
        expect(variantOf(screen.getByRole('button', { name: EMAIL }))).toBe('secondary');

        await userEvent.setup().click(screen.getByRole('button', { name: EMAIL }));
        expect(onEmailSignIn).toHaveBeenCalledOnce();
    });
});

describe('AUTH-080 the /login entry left for Google loses the intent', () => {
    test.each([
        ['/login?locale=ru&next=create-group', '/login?locale=ru'],
        [
            '/login?returnTo=%2Fdashboard%3Fnext%3Dcreate-group&locale=en',
            '/login?returnTo=%2Fdashboard&locale=en',
        ],
    ])('%s is replaced by %s before leaving for Google', async (from, expected) => {
        window.history.replaceState(null, '', from);
        const order: string[] = [];
        const replaceState = vi
            .spyOn(window.history, 'replaceState')
            .mockImplementation(() => order.push('replace'));
        const assign = vi.fn(() => order.push('assign'));
        vi.stubGlobal('location', { ...window.location, assign });
        renderAuthButtons();

        await userEvent.setup().click(screen.getByRole('button', { name: GOOGLE }));

        expect(replaceState).toHaveBeenCalledOnce();
        expect(replaceState.mock.calls[0]?.[2]).toBe(expected);
        expect(order).toEqual(['replace', 'assign']);
    });

    test.each(['/login?locale=ru', '/login?returnTo=%2Fgroup%2Fjoin%2Finv-tok'])(
        '%s keeps its URL',
        async from => {
            window.history.replaceState(null, '', from);
            const replaceState = vi.spyOn(window.history, 'replaceState');
            const assign = vi.fn();
            vi.stubGlobal('location', { ...window.location, assign });
            renderAuthButtons();

            await userEvent.setup().click(screen.getByRole('button', { name: GOOGLE }));

            expect(assign).toHaveBeenCalledOnce();
            // AUTH-081 marks the entry; its URL stays as it is.
            expect(replaceState).toHaveBeenCalledOnce();
            expect(replaceState.mock.calls[0]?.[2]).toBe(from);
        },
    );

    test('/groups/1?next=create-group is left as it is', async () => {
        window.history.replaceState(null, '', '/groups/1?next=create-group');
        const replaceState = vi.spyOn(window.history, 'replaceState');
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        renderAuthButtons();

        await userEvent.setup().click(screen.getByRole('button', { name: GOOGLE }));

        expect(assign).toHaveBeenCalledOnce();
        expect(replaceState).not.toHaveBeenCalled();
    });
});

describe('AUTH-081 the /login entry left for Google is marked', () => {
    const MARKED = { [SIGN_IN_ENTRY_LEFT_KEY]: true };

    test.each([
        [
            'an invite',
            '/login?returnTo=%2Fgroup%2Fjoin%2Finv-tok',
            '/login?returnTo=%2Fgroup%2Fjoin%2Finv-tok',
        ],
        ['a plain', '/login', '/login'],
        ['a create-group', '/login?locale=ru&next=create-group', '/login?locale=ru'],
    ])(
        'AUTH-081 %s entry is marked once before leaving for Google',
        async (_name, from, expected) => {
            window.history.replaceState({ idx: 2, key: 'k2', usr: { from: 'site' } }, '', from);
            const order: string[] = [];
            const replaceState = vi.spyOn(window.history, 'replaceState');
            const assign = vi.fn(() => order.push('assign'));
            replaceState.mockImplementation((...args) => {
                order.push('replace');
                History.prototype.replaceState.apply(window.history, args);
            });
            vi.stubGlobal('location', { ...window.location, assign });
            renderAuthButtons();

            await userEvent.setup().click(screen.getByRole('button', { name: GOOGLE }));

            expect(replaceState).toHaveBeenCalledOnce();
            expect(replaceState.mock.calls[0]?.[2]).toBe(expected);
            expect(window.history.state).toEqual({
                idx: 2,
                key: 'k2',
                usr: { from: 'site', ...MARKED },
            });
            expect(order).toEqual(['replace', 'assign']);
        },
    );

    test('AUTH-081 a page under the sign-in prompt is not marked', async () => {
        const state = { idx: 1, key: 'k1', usr: null };
        window.history.replaceState(state, '', '/group/join/inv-tok');
        const replaceState = vi.spyOn(window.history, 'replaceState');
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        renderAuthButtons();

        await userEvent.setup().click(screen.getByRole('button', { name: GOOGLE }));

        expect(assign).toHaveBeenCalledOnce();
        expect(replaceState).not.toHaveBeenCalled();
        expect(window.history.state).toEqual(state);
    });

    test('AUTH-081 a refused replace still leaves for Google', async () => {
        window.history.replaceState(null, '', '/login?returnTo=%2Fgroup%2Fjoin%2Finv-tok');
        vi.spyOn(window.history, 'replaceState').mockImplementation(() => {
            throw new DOMException('Too many calls', 'SecurityError');
        });
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        renderAuthButtons();

        await userEvent.setup().click(screen.getByRole('button', { name: GOOGLE }));

        expect(assign).toHaveBeenCalledOnce();
    });
});

describe('AUTH-078 in-app browser actions', () => {
    test('Android app with an intent: primary Open in browser of the current page, secondary Copy link, no Google', () => {
        window.history.replaceState(null, '', INVITE_PATH);
        renderAuthButtons({ inAppBrowser: ANDROID_FACEBOOK });

        expect(screen.queryByRole('button', { name: GOOGLE })).toBeNull();
        const open = screen.getByRole('link', { name: OPEN });
        expect(variantOf(open)).toBe('primary');
        expect(open.getAttribute('href')).toBe(buildAndroidChromeIntentUrl(window.location.href));
        expect(open.getAttribute('href')).toContain(`${INVITE_PATH}#Intent;`);
        expect(variantOf(screen.getByRole('button', { name: COPY }))).toBe('secondary');
        expect(screen.queryByText(ANDROID_STEPS)).toBeNull();
        expect(screen.queryByRole('button', { name: EMAIL })).toBeNull();
    });

    test.each([
        ['Telegram', ANDROID_TELEGRAM],
        ['Instagram', ANDROID_INSTAGRAM],
    ])('%s on Android also gets a primary Open in browser and a secondary Copy link', (_, app) => {
        renderAuthButtons({ inAppBrowser: app });

        expect(variantOf(screen.getByRole('link', { name: OPEN }))).toBe('primary');
        expect(variantOf(screen.getByRole('button', { name: COPY }))).toBe('secondary');
        expect(screen.queryByRole('button', { name: GOOGLE })).toBeNull();
    });

    test('a generic Android WebView: the Android menu steps and a primary Copy link', () => {
        renderAuthButtons({ inAppBrowser: ANDROID_WEBVIEW });

        expect(screen.queryByRole('link', { name: OPEN })).toBeNull();
        expect(screen.getByText(ANDROID_STEPS)).toBeTruthy();
        expect(variantOf(screen.getByRole('button', { name: COPY }))).toBe('primary');
        expect(screen.queryByRole('button', { name: GOOGLE })).toBeNull();
    });

    test('iOS: the menu steps and a primary Copy link', () => {
        renderAuthButtons({ inAppBrowser: IOS_INSTAGRAM });

        expect(screen.getByText(IOS_STEPS)).toBeTruthy();
        expect(screen.queryByText(ANDROID_STEPS)).toBeNull();
        expect(variantOf(screen.getByRole('button', { name: COPY }))).toBe('primary');
        expect(screen.queryByRole('link', { name: OPEN })).toBeNull();
        expect(screen.queryByRole('button', { name: GOOGLE })).toBeNull();
    });

    test('#710 flag on, Android app: primary Continue with email, tertiary Open in browser', () => {
        renderAuthButtons({ inAppBrowser: ANDROID_FACEBOOK, emailSignInEnabled: true });

        expect(variantOf(screen.getByRole('button', { name: EMAIL }))).toBe('primary');
        expect(variantOf(screen.getByRole('link', { name: OPEN }))).toBe('tertiary');
        expect(screen.queryByRole('button', { name: COPY })).toBeNull();
        expect(screen.queryByRole('button', { name: GOOGLE })).toBeNull();
    });

    test('#710 flag on, iOS: primary Continue with email, the steps and a tertiary Copy link', () => {
        renderAuthButtons({ inAppBrowser: IOS_INSTAGRAM, emailSignInEnabled: true });

        expect(variantOf(screen.getByRole('button', { name: EMAIL }))).toBe('primary');
        expect(screen.getByText(IOS_STEPS)).toBeTruthy();
        expect(variantOf(screen.getByRole('button', { name: COPY }))).toBe('tertiary');
    });

    test('confirms a copied link', async () => {
        const user = userEvent.setup();
        window.history.replaceState(null, '', INVITE_PATH);
        vi.mocked(copyTextToClipboard).mockResolvedValue('copied');
        renderAuthButtons({ inAppBrowser: IOS_INSTAGRAM });

        await user.click(screen.getByRole('button', { name: COPY }));

        expect(copyTextToClipboard).toHaveBeenCalledWith(window.location.href);
        expect(await screen.findByText(/Link copied/)).toBeTruthy();
        expect(screen.queryByRole('group', { name: 'Link to this page' })).toBeNull();
    });

    test.each([
        ['the clipboard is unsupported', () => Promise.resolve('unsupported' as const)],
        ['the copy rejects', () => Promise.reject(new Error('denied'))],
    ])('shows the full URL as selectable text to copy by hand when %s', async (_, copy) => {
        const user = userEvent.setup();
        window.history.replaceState(null, '', INVITE_PATH);
        vi.mocked(copyTextToClipboard).mockImplementation(copy);
        renderAuthButtons({ inAppBrowser: ANDROID_FACEBOOK });

        await user.click(screen.getByRole('button', { name: COPY }));

        expect(await screen.findByText(/Could not copy the link/)).toBeTruthy();
        const address = screen.getByRole('group', { name: 'Link to this page' });
        expect(within(address).getByText(window.location.href).tagName).toBe('CODE');
        expect(window.location.href).toContain(INVITE_PATH);
        expect(screen.queryByRole('textbox')).toBeNull();
    });

    test('announces a repeated copy failure again', async () => {
        const user = userEvent.setup();
        vi.mocked(copyTextToClipboard).mockResolvedValue('unsupported');
        renderAuthButtons({ inAppBrowser: IOS_INSTAGRAM });

        await user.click(screen.getByRole('button', { name: COPY }));
        expect(await screen.findByText(/Could not copy the link/)).toBeTruthy();

        let resolveCopy: (value: 'unsupported') => void = () => undefined;
        vi.mocked(copyTextToClipboard).mockReturnValue(
            new Promise(resolve => {
                resolveCopy = resolve;
            }),
        );
        await user.click(screen.getByRole('button', { name: COPY }));
        // The live region is cleared while the copy runs, so the same result is spoken again.
        expect(screen.queryByText(/Could not copy the link/)).toBeNull();

        resolveCopy('unsupported');
        expect(await screen.findByText(/Could not copy the link/)).toBeTruthy();
    });
});
