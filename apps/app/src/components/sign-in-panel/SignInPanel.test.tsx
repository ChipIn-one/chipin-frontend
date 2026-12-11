import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { checkIsPwaInstalled } from 'helpers/pwa';
import { i18n } from 'i18n';

import { SignInPanel } from './SignInPanel';

vi.mock('assets/google-icon.svg?react', () => ({
    default: () => <svg aria-hidden="true" />,
}));

vi.mock('@chipin/tokens/assets/logo.svg?react', () => ({
    default: () => <svg aria-hidden="true" data-testid="logo-mark" />,
}));

vi.mock('helpers/pwa', () => ({ checkIsPwaInstalled: vi.fn(() => false) }));

const IOS_SAFARI_UA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1';
const IOS_INSTAGRAM_UA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 307.0.1.24.108 (iPhone14,5; iOS 17_1_2; en_US; en; scale=3.00; 1170x2532; 532277137)';
const ANDROID_FACEBOOK_UA =
    'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.5845.163 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/432.0.0.29.102;]';
const ANDROID_INSTAGRAM_UA =
    'Mozilla/5.0 (Linux; Android 13; SM-S918B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0.6045.163 Mobile Safari/537.36 Instagram 309.0.0.40.113 Android (33/13; 480dpi; 1080x2115; samsung; SM-S918B; dm3q; qcom; en_US; 541635890)';
const ANDROID_WEBVIEW_UA =
    'Mozilla/5.0 (Linux; Android 5.1.1; Nexus 5 Build/LMY48B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/43.0.2357.65 Mobile Safari/537.36';

const SCENE_SELECTOR = 'svg[viewBox="0 0 240 180"]';
const GOOGLE = 'Continue with Google';

const mockUserAgent = (userAgent: string) => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
};

beforeEach(() => i18n.changeLanguage('en'));

afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(checkIsPwaInstalled).mockReset().mockReturnValue(false);
});

describe('AUTH-079 sign-in content', () => {
    test('#1180 #1289 shows the scene, no logo of its own, title, value line, the three steps, Google, trust and new-account lines', () => {
        mockUserAgent(IOS_SAFARI_UA);
        const { container } = render(<SignInPanel />);

        const scene = container.querySelector(SCENE_SELECTOR);
        expect(scene?.getAttribute('aria-hidden')).toBe('true');
        // #1059: the shipped illus-cast-welcome.svg, inline at the hero size with its art tokens.
        expect(scene?.getAttribute('focusable')).toBe('false');
        expect(scene?.getAttribute('width')).toBe('280');
        expect(scene?.getAttribute('height')).toBe('210');
        expect(scene?.innerHTML).toContain('var(--cp-illus-line)');
        // #1289: the page Header shows the logo once; the panel has no second lockup.
        expect(screen.queryByTestId('logo-mark')).toBeNull();
        expect(screen.queryByText('Chip')).toBeNull();
        expect(screen.getByRole('heading', { level: 1, name: 'Sign in to ChipIn' })).toBeTruthy();
        expect(screen.getByText('Split costs with friends.')).toBeTruthy();
        const steps = screen.getByRole('list', { name: 'Get started' });
        expect(Array.from(steps.querySelectorAll('li')).map(item => item.textContent)).toEqual([
            '1Create a group',
            '2Invite people',
            '3Add expenses',
        ]);
        expect(steps.querySelector('[aria-hidden="true"]')?.textContent).toBe('1');
        expect(screen.queryByText('Chip in, win-win')).toBeNull();
        expect(screen.getByRole('button', { name: GOOGLE })).toBeTruthy();
        expect(
            screen.getByText('We use only your name and email. We never post anything.'),
        ).toBeTruthy();
        expect(screen.getByText('New to ChipIn? Signing in creates your account.')).toBeTruthy();
        expect(screen.queryByText(/Google sign-in is off/)).toBeNull();
        expect(screen.queryByRole('button', { name: 'Continue with email' })).toBeNull();
    });

    test('#1180 in Russian the copy and the three steps are Russian', async () => {
        await i18n.changeLanguage('ru');
        mockUserAgent(IOS_SAFARI_UA);
        render(<SignInPanel />);

        expect(screen.getByRole('heading', { level: 1, name: 'Вход в ChipIn' })).toBeTruthy();
        expect(screen.getByText('Делите расходы с друзьями.')).toBeTruthy();
        expect(screen.getByRole('list', { name: 'С чего начать' }).textContent).toBe(
            '1Создайте группу2Пригласите людей3Добавляйте расходы',
        );
        expect(screen.queryByText('Chip in, win-win')).toBeNull();
        expect(screen.getByRole('button', { name: 'Продолжить с Google' })).toBeTruthy();
        expect(screen.getByText('Берём только имя и почту. Ничего не публикуем.')).toBeTruthy();
        expect(screen.getByText('Впервые в ChipIn? Вход сразу создаёт аккаунт.')).toBeTruthy();
        expect(document.activeElement).toBe(document.body);
    });

    test('in the modal (heading none) the panel has no heading: the Sheet header shows the title', () => {
        mockUserAgent(IOS_SAFARI_UA);
        render(<SignInPanel heading="none" />);

        expect(screen.queryByRole('heading')).toBeNull();
        expect(screen.getByText('Split costs with friends.')).toBeTruthy();
    });

    test('#710 flag on: Continue with email under Google', () => {
        mockUserAgent(IOS_SAFARI_UA);
        render(<SignInPanel emailSignInEnabled />);

        expect(screen.getByRole('button', { name: GOOGLE })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Continue with email' })).toBeTruthy();
    });
});

describe('AUTH-078 in-app browser state', () => {
    test('Instagram: a notice naming the app, only title, value line and actions; no Google, scene, tagline, trust or new-account line', () => {
        mockUserAgent(IOS_INSTAGRAM_UA);
        const { container } = render(<SignInPanel />);

        expect(screen.getByText('Google sign-in is off in Instagram')).toBeTruthy();
        expect(screen.getByText('Open this page in your browser.')).toBeTruthy();
        expect(screen.queryByRole('button', { name: GOOGLE })).toBeNull();
        expect(container.querySelector(SCENE_SELECTOR)).toBeNull();
        expect(screen.getByRole('button', { name: 'Copy link' }).getAttribute('data-variant')).toBe(
            'primary',
        );
        expect(screen.queryByTestId('logo-mark')).toBeNull();
        expect(screen.getByRole('heading', { level: 1, name: 'Sign in to ChipIn' })).toBeTruthy();
        expect(screen.getByText('Split costs with friends.')).toBeTruthy();
        expect(screen.queryByText('Chip in, win-win')).toBeNull();
        expect(screen.queryByRole('list', { name: 'Get started' })).toBeNull();
        expect(
            screen.queryByText('We use only your name and email. We never post anything.'),
        ).toBeNull();
        expect(screen.queryByText('New to ChipIn? Signing in creates your account.')).toBeNull();
    });

    test('Instagram in Russian: the named-app title', async () => {
        await i18n.changeLanguage('ru');
        mockUserAgent(IOS_INSTAGRAM_UA);
        render(<SignInPanel />);

        expect(screen.getByText('Google-вход в Instagram недоступен')).toBeTruthy();
        expect(screen.getByText('Откройте страницу в браузере.')).toBeTruthy();
    });

    test('Instagram on Android: Open in browser leads, Copy link is secondary', () => {
        mockUserAgent(ANDROID_INSTAGRAM_UA);
        render(<SignInPanel />);

        expect(screen.getByText('Google sign-in is off in Instagram')).toBeTruthy();
        expect(
            screen.getByRole('link', { name: 'Open in browser' }).getAttribute('data-variant'),
        ).toBe('primary');
        expect(screen.getByRole('button', { name: 'Copy link' }).getAttribute('data-variant')).toBe(
            'secondary',
        );
        expect(screen.queryByRole('button', { name: GOOGLE })).toBeNull();
    });

    test('Facebook or Messenger on Android: the generic title, Open in browser leads', () => {
        mockUserAgent(ANDROID_FACEBOOK_UA);
        render(<SignInPanel />);

        expect(screen.getByText('Google sign-in is off in this app')).toBeTruthy();
        expect(
            screen.getByRole('link', { name: 'Open in browser' }).getAttribute('data-variant'),
        ).toBe('primary');
    });

    test('Telegram found through window.TelegramWebviewProxy with a Safari user agent', () => {
        mockUserAgent(IOS_SAFARI_UA);
        Object.defineProperty(window, 'TelegramWebviewProxy', { value: {}, configurable: true });

        try {
            render(<SignInPanel />);

            expect(screen.getByText('Google sign-in is off in Telegram')).toBeTruthy();
            expect(screen.queryByRole('button', { name: GOOGLE })).toBeNull();
        } finally {
            Reflect.deleteProperty(window, 'TelegramWebviewProxy');
        }
        expect('TelegramWebviewProxy' in window).toBe(false);
    });

    test('an unnamed app gets the generic title in EN and RU', async () => {
        mockUserAgent(ANDROID_WEBVIEW_UA);
        const { unmount } = render(<SignInPanel />);

        expect(screen.getByText('Google sign-in is off in this app')).toBeTruthy();
        unmount();

        await i18n.changeLanguage('ru');
        render(<SignInPanel />);
        expect(screen.getByText('Google-вход здесь недоступен')).toBeTruthy();
        expect(screen.getByText('Откройте страницу в браузере.')).toBeTruthy();
    });

    test('#710 flag on: the notice offers email first', () => {
        mockUserAgent(IOS_INSTAGRAM_UA);
        render(<SignInPanel emailSignInEnabled />);

        expect(screen.getByText('Use email, or open in your browser.')).toBeTruthy();
        expect(
            screen
                .getByRole('button', { name: 'Continue with email' })
                .getAttribute('data-variant'),
        ).toBe('primary');
    });

    test('an installed PWA shows no notice and keeps Google', () => {
        mockUserAgent(ANDROID_FACEBOOK_UA);
        vi.mocked(checkIsPwaInstalled).mockReturnValue(true);
        render(<SignInPanel />);

        expect(screen.queryByText(/Google sign-in is off/)).toBeNull();
        expect(screen.getByRole('button', { name: GOOGLE })).toBeTruthy();
    });
});
