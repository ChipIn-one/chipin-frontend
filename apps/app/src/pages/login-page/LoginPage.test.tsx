// Spec 04 §2.2 `login` (04-2f): the sign-in screen, its validated `?returnTo` and `?locale`.
import { Theme } from '@radix-ui/themes';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import {
    createBrowserRouter,
    createMemoryRouter,
    RouterProvider,
    useLocation,
} from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { SIGN_IN_ENTRY_LEFT_KEY, signInEntryLeftState } from 'helpers/url';
import { i18n } from 'i18n';
import { useAuthStore } from 'store/authStore';

import { LoginPage } from './LoginPage';

vi.mock('assets/google-icon.svg?react', () => ({
    default: () => <svg aria-hidden="true" />,
}));

vi.mock('@chipin/tokens/assets/logo.svg?react', () => ({
    default: () => <svg aria-hidden="true" />,
}));

vi.mock('basics/PageLoader', () => ({
    PageLoader: ({ children }: { children?: ReactNode }) => (
        <div data-testid="page-loader">{children}</div>
    ),
}));

const CurrentRoute = () => {
    const location = useLocation();

    return <main>{location.pathname + location.search}</main>;
};

const ROUTES_UNDER_TEST = [
    { path: '/login', element: <LoginPage /> },
    { path: '*', element: <CurrentRoute /> },
];

const renderLogin = (url: string, state: unknown = null) => {
    const { pathname, search } = new URL(url, window.location.origin);
    const router = createMemoryRouter(ROUTES_UNDER_TEST, {
        initialEntries: [{ pathname, search, state }],
    });

    render(
        <Theme>
            <RouterProvider router={router} />
        </Theme>,
    );
    return router;
};

/** The `returnTo` and `locale` the Google button sends to the backend. */
const signInTarget = (assign: ReturnType<typeof vi.fn>) => {
    const authUrl = new URL(String(assign.mock.calls[0]?.[0]));
    const callbackUrl = new URL(authUrl.searchParams.get('redirect_to') ?? '');

    return {
        callback: callbackUrl.pathname,
        returnTo: callbackUrl.searchParams.get('returnTo'),
        locale: authUrl.searchParams.get('locale'),
    };
};

beforeEach(() => {
    useAuthStore.setState({ status: 'unauthenticated', unauthReason: 'missing' });
    vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['en-US']);
    return i18n.changeLanguage('en');
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('signed out', () => {
    test('04-2f login, AUTH-079: renders the shared sign-in content with its h1 and Google', () => {
        renderLogin('/login');

        expect(screen.getByRole('heading', { level: 1, name: 'Sign in to ChipIn' })).toBeTruthy();
        expect(screen.getByText('Split costs with friends.')).toBeTruthy();
        // #1180: the three steps replace the tagline.
        expect(screen.getByRole('list', { name: 'Get started' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
        expect(
            screen.getByText('We use only your name and email. We never post anything.'),
        ).toBeTruthy();
        expect(screen.getByText('New to ChipIn? Signing in creates your account.')).toBeTruthy();
    });

    test('AUTH-078 login: inside an in-app browser there is no Google button', () => {
        vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 307.0.1.24.108',
        );
        renderLogin('/login');

        expect(screen.getByText('Google sign-in is off in Instagram')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
    });

    test('04-2f login: an unresolved session shows the loader, not the sign-in', () => {
        useAuthStore.setState({ status: 'unknown', unauthReason: undefined });

        renderLogin('/login?returnTo=%2Fsettings');

        expect(screen.getByTestId('page-loader')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
    });

    test('#950: the loader of an unresolved session says "Signing you in…" in a status', () => {
        useAuthStore.setState({ status: 'unknown', unauthReason: undefined });

        renderLogin('/login');

        expect(screen.getByRole('status').textContent).toBe('Signing you in…');
    });

    test.each([
        ['%2Fgroup%2Fjoin%2Ftok-1', '/group/join/tok-1'],
        ['%2Fsettings%3Ftab%3Dprofile', '/settings?tab=profile'],
        ['', '/dashboard'],
        ['%2F%2Fevil.example', '/dashboard'],
        ['https%3A%2F%2Fevil.example', '/dashboard'],
        ['%2F%5Cevil.example', '/dashboard'],
        ['javascript%3Aalert(1)', '/dashboard'],
        ['%2Flogin%3FreturnTo%3D%252Fdashboard', '/dashboard'],
    ])(
        'AUTH-074 the Google sign-in for returnTo=%j returns to %s through the callback',
        async (encoded, expected) => {
            const assign = vi.fn();
            vi.stubGlobal('location', { ...window.location, assign });
            const interaction = userEvent.setup();
            renderLogin(`/login?returnTo=${encoded}`);

            await interaction.click(screen.getByRole('button', { name: 'Continue with Google' }));

            expect(signInTarget(assign)).toMatchObject({
                callback: '/oauth/callback',
                returnTo: expected,
            });
        },
    );

    test.each([
        ['/login?next=create-group', '/dashboard?next=create-group'],
        ['/login?locale=ru&next=create-group', '/dashboard?next=create-group'],
        ['/login?returnTo=%2Fdashboard&next=create-group', '/dashboard?next=create-group'],
        ['/login?next=unknown', '/dashboard'],
        ['/login?next=Create-Group', '/dashboard'],
        ['/login?next=https%3A%2F%2Fevil.example', '/dashboard'],
        ['/login?returnTo=%2F%2Fevil.example&next=create-group', '/dashboard?next=create-group'],
        ['/login?returnTo=%2Fgroup%2Fjoin%2Ftok-1&next=create-group', '/group/join/tok-1'],
        ['/login?returnTo=%2Fsettings&next=create-group', '/settings'],
    ])('AUTH-080 the Google sign-in from %s returns to %s', async (url, expected) => {
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        const interaction = userEvent.setup();
        renderLogin(url);

        await interaction.click(screen.getByRole('button', { name: 'Continue with Google' }));

        expect(signInTarget(assign)).toMatchObject({
            callback: '/oauth/callback',
            returnTo: expected,
        });
    });

    test.each([
        ['ru', 'ru'],
        ['en', 'en'],
        ['de', 'en'],
        ['ru-RU', 'en'],
    ])('AUTH-076 ?locale=%s gives the registration locale %s', async (locale, expected) => {
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        const interaction = userEvent.setup();
        renderLogin(`/login?locale=${locale}`);

        await interaction.click(screen.getByRole('button', { name: 'Continue with Google' }));

        expect(signInTarget(assign).locale).toBe(expected);
    });
});

describe('signed in', () => {
    beforeEach(() => {
        useAuthStore.setState({ status: 'authenticated', unauthReason: undefined });
    });

    test.each([
        ['/login', '/dashboard'],
        ['/login?returnTo=%2Fgroup%2Fjoin%2Ftok-1', '/group/join/tok-1'],
        ['/login?returnTo=%2Factivity%3Ffilter%3Dmine', '/activity?filter=mine'],
        ['/login?returnTo=%2F%2Fevil.example', '/dashboard'],
        ['/login?returnTo=%2F%5C%5Cevil.example', '/dashboard'],
        ['/login?returnTo=%2Flogin', '/dashboard'],
        ['/login?returnTo=%2Foauth%2Fcallback%3Fcode%3Dx', '/dashboard'],
    ])('AUTH-073 %s sends a signed-in user straight to %s', async (url, expected) => {
        const router = renderLogin(url);

        expect(await screen.findByRole('main')).toBeTruthy();
        expect(router.state.location.pathname + router.state.location.search).toBe(expected);
        // Replaced, not pushed: Back does not return to the sign-in screen (#835).
        expect(router.state.historyAction).toBe('REPLACE');
    });

    test.each([
        ['/login?next=create-group', '/dashboard?next=create-group'],
        ['/login?next=unknown', '/dashboard'],
        ['/login?next=', '/dashboard'],
        ['/login?returnTo=%2Fgroup%2Fjoin%2Ftok-1&next=create-group', '/group/join/tok-1'],
    ])('AUTH-080 %s sends a signed-in user straight to %s', async (url, expected) => {
        const router = renderLogin(url);

        expect(await screen.findByRole('main')).toBeTruthy();
        expect(router.state.location.pathname + router.state.location.search).toBe(expected);
        expect(router.state.historyAction).toBe('REPLACE');
    });
});

describe('AUTH-081 Back to the /login entry left for Google', () => {
    const MARKED = { [SIGN_IN_ENTRY_LEFT_KEY]: true };
    const INVITE_LOGIN = '/login?returnTo=%2Fgroup%2Fjoin%2Ftok-1';

    afterEach(() => {
        window.history.replaceState(null, '', '/');
    });

    test('AUTH-081 signed in: a marked invite entry goes to the dashboard, not the invite', async () => {
        useAuthStore.setState({ status: 'authenticated', unauthReason: undefined });
        const router = renderLogin(INVITE_LOGIN, MARKED);

        expect(await screen.findByRole('main')).toBeTruthy();
        expect(router.state.location.pathname + router.state.location.search).toBe('/dashboard');
        expect(router.state.historyAction).toBe('REPLACE');
    });

    test('AUTH-081 signed in: an unmarked invite entry still opens the invite', async () => {
        useAuthStore.setState({ status: 'authenticated', unauthReason: undefined });
        const router = renderLogin(INVITE_LOGIN, { other: true });

        expect(await screen.findByRole('main')).toBeTruthy();
        expect(router.state.location.pathname).toBe('/group/join/tok-1');
        expect(router.state.historyAction).toBe('REPLACE');
    });

    test('AUTH-081 signed out: a marked invite entry shows the sign-in, which still returns to the invite', async () => {
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        renderLogin(INVITE_LOGIN, MARKED);

        await userEvent.setup().click(screen.getByRole('button', { name: 'Continue with Google' }));

        expect(signInTarget(assign)).toMatchObject({
            callback: '/oauth/callback',
            returnTo: '/group/join/tok-1',
        });
    });

    test('AUTH-081 the marker written into the browser history reaches the router', async () => {
        useAuthStore.setState({ status: 'authenticated', unauthReason: undefined });
        window.history.replaceState(signInEntryLeftState(window.history.state), '', INVITE_LOGIN);
        const router = createBrowserRouter(ROUTES_UNDER_TEST);

        render(
            <Theme>
                <RouterProvider router={router} />
            </Theme>,
        );

        try {
            expect(await screen.findByRole('main')).toBeTruthy();
            expect(router.state.location.pathname + router.state.location.search).toBe(
                '/dashboard',
            );
        } finally {
            router.dispose();
        }
    });

    test('AUTH-081 a sign-in completed on a marked entry while it is shown keeps the invite', async () => {
        const router = renderLogin(INVITE_LOGIN, MARKED);
        expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();

        act(() => {
            useAuthStore.setState({ status: 'authenticated', unauthReason: undefined });
        });

        expect(await screen.findByRole('main')).toBeTruthy();
        expect(router.state.location.pathname).toBe('/group/join/tok-1');
        expect(router.state.historyAction).toBe('REPLACE');
    });

    test('AUTH-081 a marked entry that resolves the session as signed in goes to the dashboard', async () => {
        useAuthStore.setState({ status: 'unknown', unauthReason: undefined });
        const router = renderLogin(INVITE_LOGIN, MARKED);
        expect(screen.getByTestId('page-loader')).toBeTruthy();

        act(() => {
            useAuthStore.setState({ status: 'authenticated', unauthReason: undefined });
        });

        expect(await screen.findByRole('main')).toBeTruthy();
        expect(router.state.location.pathname + router.state.location.search).toBe('/dashboard');
    });
    // #1130: the browser shows the entry again from its back-forward cache with the state it had
    // when it was left. The page reloads; the reloaded page is a fresh mount that checks again.
    // The "reloaded page" halves below document that cold load (the marker coming back from the
    // browser history is covered by "the marker written into the browser history reaches the
    // router"); the reload itself is what the fix adds.
    const showFromBackForwardCache = (persisted: boolean) => {
        act(() => {
            window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
        });
    };

    const stubReload = () => {
        const reload = vi.fn();
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, reload, assign });
        return { reload, assign };
    };

    test('AUTH-081 a marked entry restored from the back-forward cache reloads only once restored', () => {
        const { reload } = stubReload();
        renderLogin(INVITE_LOGIN, MARKED);
        expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();

        showFromBackForwardCache(false);
        expect(reload).not.toHaveBeenCalled();

        showFromBackForwardCache(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    test('AUTH-081 a page restored after leaving /login does not reload', async () => {
        const { reload } = stubReload();
        const router = renderLogin(INVITE_LOGIN, MARKED);

        await act(() => router.navigate('/dashboard'));
        expect(await screen.findByRole('main')).toBeTruthy();
        showFromBackForwardCache(true);
        expect(reload).not.toHaveBeenCalled();
    });

    test('AUTH-081 a sign-in in progress restored from the back-forward cache reloads', () => {
        const { reload } = stubReload();
        useAuthStore.setState({ status: 'unknown', unauthReason: undefined });
        renderLogin(INVITE_LOGIN, MARKED);
        expect(screen.getByTestId('page-loader')).toBeTruthy();

        showFromBackForwardCache(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    test('AUTH-081 restored from the back-forward cache, signed in since: the reload lands on the dashboard', async () => {
        const { reload } = stubReload();
        renderLogin(INVITE_LOGIN, MARKED);
        showFromBackForwardCache(true);
        expect(reload).toHaveBeenCalledTimes(1);

        // The reloaded page: the session check finds the session Google started meanwhile.
        cleanup();
        useAuthStore.setState({ status: 'unknown', unauthReason: undefined });
        const router = renderLogin(INVITE_LOGIN, MARKED);
        act(() => {
            useAuthStore.setState({ status: 'authenticated', unauthReason: undefined });
        });

        expect(await screen.findByRole('main')).toBeTruthy();
        expect(router.state.location.pathname + router.state.location.search).toBe('/dashboard');
        expect(router.state.historyAction).toBe('REPLACE');
    });

    test('AUTH-081 restored from the back-forward cache, still signed out: the reload shows a fresh sign-in to the invite', async () => {
        const { reload, assign } = stubReload();
        renderLogin(INVITE_LOGIN, MARKED);
        showFromBackForwardCache(true);
        expect(reload).toHaveBeenCalledTimes(1);

        // The reloaded page: the session check finds no session.
        cleanup();
        useAuthStore.setState({ status: 'unknown', unauthReason: undefined });
        renderLogin(INVITE_LOGIN, MARKED);
        act(() => {
            useAuthStore.setState({ status: 'unauthenticated', unauthReason: 'missing' });
        });

        await userEvent.setup().click(screen.getByRole('button', { name: 'Continue with Google' }));
        expect(signInTarget(assign)).toMatchObject({
            callback: '/oauth/callback',
            returnTo: '/group/join/tok-1',
        });
    });
});
