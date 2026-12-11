// KB USR-110..USR-116 (#140): the first-run onboarding gate in front of the protected pages.
import { Theme } from '@radix-ui/themes';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, type Mock, test, vi } from 'vitest';

import { currencyRatesQueryOptions } from 'entities/currency-rates';
import type { SelfUser } from 'entities/users';
import { useAuthStore } from 'store/authStore';
import { isOnboardingPending, useOnboardingStore } from 'store/onboardingStore';
import type { SessionSelfLoad } from 'store/sessionUser';
import { createTestQueryClient } from 'test/renderWithQueryClient';

import { OnboardingGate } from './OnboardingGate';

import 'i18n/index';

interface Mocks {
    tabUserId: string | undefined;
    selfUser: SelfUser | null;
    sessionLoad: SessionSelfLoad;
    isBlocked: boolean;
    updateSettings: Mock<(settings: { defaultCurrency?: string }) => Promise<void>>;
}

const mocks = vi.hoisted((): Mocks => ({
    tabUserId: 'user-new',
    selfUser: null,
    sessionLoad: { status: 'idle', user: null, isConfirmed: false },
    isBlocked: false,
    updateSettings: vi.fn<(settings: { defaultCurrency?: string }) => Promise<void>>(),
}));

vi.mock('hooks/useTabUserId', () => ({ useTabUserId: () => mocks.tabUserId }));
vi.mock('hooks/useSelfUser', async importOriginal => ({
    ...(await importOriginal<typeof import('hooks/useSelfUser')>()),
    useSelfUser: () => mocks.selfUser,
    useSessionSelfLoad: () => mocks.sessionLoad,
}));
vi.mock('hooks/useRequiresOnline', () => ({ useRequiresOnline: () => mocks.isBlocked }));
vi.mock('hooks/useUserMutations', async importOriginal => ({
    ...(await importOriginal<typeof import('hooks/useUserMutations')>()),
    useUpdateSelfSettings: () => ({ updateSettings: mocks.updateSettings, isPending: false }),
}));

const USER_ID = 'user-new';

const newUser = (id = USER_ID): SelfUser => ({
    id,
    email: `${id}@example.com`,
    displayName: 'Alex Doe',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: `invite-${id}`,
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
    createdAt: 1,
    updatedAt: 1,
});

const confirmed = (user = newUser()): SessionSelfLoad => ({
    status: 'loaded',
    user,
    isConfirmed: true,
});

/** The page the sign-in leads to: it shows its own address, so a kept target is visible. */
const Target = ({ name }: { name: string }) => {
    const { pathname, search } = useLocation();

    return <p data-testid="target">{[name, pathname + search].join(' ')}</p>;
};

const renderAt = (path: string) => {
    const client = createTestQueryClient();
    client.setQueryData(currencyRatesQueryOptions().queryKey, {
        base: 'USD',
        rates: { USD: '1', EUR: '0.9', GBP: '0.8', RUB: '90' },
        timestamp: 1,
        fetchedAt: 1,
        stale: false,
    });
    const router = createMemoryRouter(
        [
            {
                path: '/',
                element: (
                    <OnboardingGate>
                        <Outlet />
                    </OnboardingGate>
                ),
                children: [
                    { path: 'dashboard', element: <Target name="dashboard" /> },
                    { path: 'group/join/:inviteToken', element: <Target name="invite" /> },
                ],
            },
        ],
        { initialEntries: [path] },
    );
    const view = render(
        // The app root's `Theme` provides the tooltips (`OnlineOnly`).
        <Theme>
            <QueryClientProvider client={client}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        </Theme>,
    );

    return { ...view, router };
};

/** The gate reads the hook mocks: a store change re-renders it with the new values. */
const rerenderWith = (change: () => void) => {
    act(() => {
        change();
        useAuthStore.setState({});
        useOnboardingStore.setState(state => ({ markRevision: state.markRevision + 1 }));
    });
};

/** Another sheet or dialog of the app, open in `<body>` (as Radix portals it). */
const openOtherDialog = (): HTMLElement => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('data-state', 'open');
    act(() => {
        document.body.append(dialog);
    });
    return dialog;
};

const stubDesktop = (isDesktop: boolean) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
        media: query,
        matches: isDesktop && query === '(min-width: 1280px)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
    }));
};

const continueButton = () => screen.getByRole('button', { name: 'Continue' });

const expectNoFocusedField = () => {
    expect(document.activeElement?.tagName).not.toBe('INPUT');
    expect(document.activeElement?.tagName).not.toBe('TEXTAREA');
};

beforeEach(() => {
    localStorage.clear();
    mocks.tabUserId = USER_ID;
    mocks.selfUser = newUser();
    mocks.sessionLoad = confirmed();
    mocks.isBlocked = false;
    mocks.updateSettings.mockReset();
    mocks.updateSettings.mockResolvedValue();
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online', isNewUser: null });
    useOnboardingStore.getState().reset();
    useOnboardingStore.getState().markPending(USER_ID);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('USR-110 / USR-111 when step 1 shows', () => {
    test('USR-111 a pending, confirmed user gets step 1 before the page, and the page waits', () => {
        renderAt('/dashboard');

        expect(screen.getByRole('heading', { name: 'Welcome, Alex' })).toBeTruthy();
        expect(screen.queryByTestId('target')).toBeNull();
        expect(useOnboardingStore.getState().isOpen).toBe(true);
    });

    test('USR-110 a user who is not new (no mark) gets the page and no step', () => {
        localStorage.clear();

        renderAt('/dashboard');

        expect(screen.getByTestId('target').textContent).toBe('dashboard /dashboard');
        expect(screen.queryByRole('heading', { name: /Welcome/ })).toBeNull();
        expect(useOnboardingStore.getState().isOpen).toBe(false);
    });

    test('USR-110 another user on this device does not see the mark of the new one', () => {
        mocks.tabUserId = 'user-other';
        mocks.selfUser = newUser('user-other');
        mocks.sessionLoad = confirmed(newUser('user-other'));

        renderAt('/dashboard');

        expect(screen.getByTestId('target')).toBeTruthy();
        expect(isOnboardingPending(USER_ID)).toBe(true);
    });

    test('USR-111 offline (a session on device-saved data) shows no step and the page works', () => {
        useAuthStore.setState({ sessionMode: 'offline-cached' });

        renderAt('/dashboard');

        expect(screen.getByTestId('target')).toBeTruthy();
        expect(screen.queryByRole('heading', { name: /Welcome/ })).toBeNull();
    });

    test('USR-111 a load that fell back to the cache (not confirmed) shows no step', () => {
        mocks.sessionLoad = { status: 'loaded', user: newUser(), isConfirmed: false };

        renderAt('/dashboard');

        expect(screen.getByTestId('target')).toBeTruthy();
    });

    test('USR-111 while the confirming load runs the page is held, then step 1 shows', () => {
        mocks.sessionLoad = { status: 'loading', user: null, isConfirmed: false };

        renderAt('/dashboard');
        expect(screen.queryByTestId('target')).toBeNull();
        expect(screen.queryByRole('heading', { name: /Welcome/ })).toBeNull();

        rerenderWith(() => {
            mocks.sessionLoad = confirmed();
        });

        expect(screen.getByRole('heading', { name: 'Welcome, Alex' })).toBeTruthy();
    });

    test('USR-111 confirmed later in the session, step 1 waits until no dialog is open', async () => {
        mocks.sessionLoad = { status: 'failed', user: null, isConfirmed: false };
        renderAt('/dashboard');
        expect(screen.getByTestId('target')).toBeTruthy();
        const dialog = openOtherDialog();

        rerenderWith(() => {
            mocks.sessionLoad = confirmed();
        });
        expect(screen.getByTestId('target')).toBeTruthy();

        await act(async () => {
            dialog.remove();
            await Promise.resolve();
        });

        expect(await screen.findByRole('heading', { name: 'Welcome, Alex' })).toBeTruthy();
    });

    test('USR-111 step 1 shows again on every start until it is saved', () => {
        const first = renderAt('/dashboard');
        expect(screen.getByRole('heading', { name: 'Welcome, Alex' })).toBeTruthy();
        first.unmount();

        renderAt('/dashboard');

        expect(screen.getByRole('heading', { name: 'Welcome, Alex' })).toBeTruthy();
    });
});

describe('USR-111 the page the sign-in leads to is kept until onboarding ends', () => {
    test.each([
        ['the default page', '/dashboard', 'dashboard /dashboard'],
        ['the invite confirmation (AUTH-075)', '/group/join/tok', 'invite /group/join/tok'],
        [
            'the create-group step (AUTH-080)',
            '/dashboard?next=create-group',
            'dashboard /dashboard?next=create-group',
        ],
    ])('%s opens after Continue and Skip', async (_name, path, shown) => {
        const user = userEvent.setup();
        const { router } = renderAt(path);
        expect(screen.queryByTestId('target')).toBeNull();
        expect(router.state.location.pathname + router.state.location.search).toBe(path);

        await user.click(continueButton());
        await user.click(await screen.findByRole('button', { name: 'Skip' }));

        expect(screen.getByTestId('target').textContent).toBe(shown);
    });
});

describe('USR-112 step 1: the suggested currency, one primary, the picker', () => {
    test('USR-112 preselects the suggestion with one Continue and no Skip; no field is focused', () => {
        vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);

        renderAt('/dashboard');

        expect(screen.getByRole('button', { name: /Euro/ })).toBeTruthy();
        expect(screen.getAllByRole('button', { name: 'Continue' })).toHaveLength(1);
        expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
        expectNoFocusedField();
    });

    test('USR-112 the picker lists the suggestion first and a manual pick wins', async () => {
        vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
        const user = userEvent.setup();
        renderAt('/dashboard');

        await user.click(screen.getByRole('button', { name: /Euro/ }));
        const picker = await screen.findByRole('dialog', { name: 'Default currency' });
        expectNoFocusedField();
        const suggested = within(picker).getByText('Suggested');
        const all = within(picker).getByText('All currencies');
        expect(
            suggested.compareDocumentPosition(all) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        await user.click(within(picker).getByRole('option', { name: /GBP/ }));

        expect(screen.getByRole('button', { name: /British Pound/i })).toBeTruthy();
        expect(screen.getByText('You can change it any time in Settings.')).toBeTruthy();
        await user.click(continueButton());
        expect(mocks.updateSettings).toHaveBeenCalledWith({ defaultCurrency: 'GBP' });
    });
});

describe('USR-114 Continue saves only the default currency', () => {
    test('USR-114 one update with only the currency; success closes step 1 and clears the mark', async () => {
        const user = userEvent.setup();
        renderAt('/dashboard');

        await user.click(continueButton());

        expect(mocks.updateSettings).toHaveBeenCalledTimes(1);
        expect(mocks.updateSettings).toHaveBeenCalledWith({ defaultCurrency: 'USD' });
        expect(isOnboardingPending(USER_ID)).toBe(false);
        expect(await screen.findByRole('heading', { name: 'Who paid' })).toBeTruthy();
    });

    test('USR-114 a failure keeps step 1 and the selection and offers Retry', async () => {
        vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
        mocks.updateSettings.mockRejectedValueOnce(new Error('offline'));
        const user = userEvent.setup();
        renderAt('/dashboard');

        await user.click(continueButton());

        expect(await screen.findByRole('alert')).toBeTruthy();
        expect(screen.getByRole('button', { name: /Euro/ })).toBeTruthy();
        expect(isOnboardingPending(USER_ID)).toBe(true);
        await user.click(screen.getByRole('button', { name: 'Retry' }));

        expect(mocks.updateSettings).toHaveBeenLastCalledWith({ defaultCurrency: 'EUR' });
        expect(await screen.findByRole('heading', { name: 'Who paid' })).toBeTruthy();
    });

    test('USR-114 (NET-006) without a usable network Continue is unavailable and says why', () => {
        mocks.isBlocked = true;
        renderAt('/dashboard');

        const button = continueButton();
        expect(button.hasAttribute('disabled')).toBe(true);
        expect(screen.getAllByText('An internet connection is required').length).toBeGreaterThan(0);
        expect(mocks.updateSettings).not.toHaveBeenCalled();
    });
});

describe('USR-112 / USR-114 a manual pick survives a failed save', () => {
    test('USR-114 a manual pick, a failure, then Retry sends the manual pick again', async () => {
        vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
        mocks.updateSettings.mockRejectedValueOnce(new Error('500'));
        const user = userEvent.setup();
        renderAt('/dashboard');

        await user.click(screen.getByRole('button', { name: /Euro/ }));
        const picker = await screen.findByRole('dialog', { name: 'Default currency' });
        await user.click(within(picker).getByRole('option', { name: /GBP/ }));
        await user.click(continueButton());

        expect(await screen.findByRole('alert')).toBeTruthy();
        expect(screen.getByRole('button', { name: /British Pound/i })).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'Retry' }));

        expect(mocks.updateSettings).toHaveBeenNthCalledWith(1, { defaultCurrency: 'GBP' });
        expect(mocks.updateSettings).toHaveBeenNthCalledWith(2, { defaultCurrency: 'GBP' });
        expect(await screen.findByRole('heading', { name: 'Who paid' })).toBeTruthy();
    });
});

describe('USR-115 / USR-116 step 2, How ChipIn works', () => {
    test('USR-116 the focus moves to the card heading on open and on every page change', async () => {
        const user = userEvent.setup();
        renderAt('/dashboard');
        await user.click(continueButton());

        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Who paid' }));
        // Hidden from assistive technology on page 1, so it has no accessible name to query by.
        expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
        const back = screen.getByTestId('first-run-how').querySelector('[aria-label="Back"]');
        expect(back?.getAttribute('aria-hidden')).toBe('true');
        expect(back?.getAttribute('tabindex')).toBe('-1');
        expect(back?.hasAttribute('disabled')).toBe(true);

        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Who shares' }));

        await user.click(screen.getByRole('button', { name: 'Back' }));
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Who paid' }));
        expect(document.activeElement).not.toBe(document.body);
    });

    test('USR-116 below desktop a pager: one card, Next as the only primary, Start last', async () => {
        const user = userEvent.setup();
        renderAt('/dashboard');
        await user.click(continueButton());

        expect(screen.getByText('1 of 3')).toBeTruthy();
        expect(screen.getByRole('heading', { name: 'Who paid' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
        for (const scene of screen.getAllByTestId('first-run-how-scene')) {
            expect(scene.getAttribute('aria-hidden')).toBe('true');
        }
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(screen.getByRole('heading', { name: 'Who shares' })).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(screen.getByRole('heading', { name: 'Debts net out' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
        expectNoFocusedField();

        await user.click(screen.getByRole('button', { name: 'Start' }));

        expect(screen.getByTestId('target')).toBeTruthy();
        expect(useOnboardingStore.getState().isOpen).toBe(false);
    });

    test('USR-116 at desktop widths one page with the three cards and one Start', async () => {
        stubDesktop(true);
        const user = userEvent.setup();
        renderAt('/dashboard');
        await user.click(continueButton());

        expect(screen.getByRole('heading', { name: 'How ChipIn works' })).toBeTruthy();
        for (const title of ['Who paid', 'Who shares', 'Debts net out']) {
            expect(screen.getByRole('heading', { name: title })).toBeTruthy();
        }
        expect(screen.getAllByRole('button', { name: 'Start' })).toHaveLength(1);
        expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
        expect(screen.getAllByTestId('first-run-how-scene')).toHaveLength(3);
    });

    test('USR-115 Skip ends it, and it is not shown again on a later start', async () => {
        const user = userEvent.setup();
        const first = renderAt('/dashboard');
        await user.click(continueButton());
        await user.click(screen.getByRole('button', { name: 'Skip' }));
        expect(screen.getByTestId('target')).toBeTruthy();
        first.unmount();

        renderAt('/dashboard');

        expect(screen.getByTestId('target')).toBeTruthy();
        expect(screen.queryByRole('heading', { name: 'Who paid' })).toBeNull();
    });

    test('USR-115 step 2 is shown only after step 1 was saved in this session', () => {
        localStorage.clear();

        renderAt('/dashboard');

        expect(screen.queryByRole('heading', { name: 'Who paid' })).toBeNull();
        expect(screen.getByTestId('target')).toBeTruthy();
    });
});
