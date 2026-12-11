import { type ReactNode, useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import { lsKeyEarlySupporterPromo } from 'constants/localstorage';
import type { PremiumPromo } from 'entities/users';
import { usersKeys } from 'entities/users';
import { clearEarlySupporterPromo } from 'helpers/localStorage';
import { useAuthStore } from 'store/authStore';
import { useConnectivityStore } from 'store/connectivityStore';
import { useOnboardingStore } from 'store/onboardingStore';
import { setupMswServer } from 'test/mswServer';
import { getDefaultTestQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { Sheet } from 'basics/overlays';

import { EarlySupporterPromoModal } from './EarlySupporterPromoModal';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        i18n: {
            language: 'en',
            resolvedLanguage: 'en',
        },
        t: (key: string, options?: { date?: string; position?: string; total?: string }) => {
            const translations: Record<string, string> = {
                'buttons.close': 'Close',
                'promo.button': 'Thank you',
                'promo.cardTitle': 'A year of Premium, free',
                'promo.intro': 'Thank you for being with ChipIn early.',
                'promo.label': 'Early supporter',
            };

            if (key === 'promo.freeUntil') {
                return `Free until ${options?.date ?? ''}`;
            }
            if (key === 'promo.position') {
                return `You’re #${options?.position ?? ''} of ${options?.total ?? ''}.`;
            }

            return translations[key] ?? key;
        },
    }),
}));

const YEAR_SEC = 365 * 24 * 60 * 60;
// Relative to now: Premium for a year from today, and one that ended a day ago.
const ACTIVE_UNTIL = Math.floor(Date.now() / 1000) + YEAR_SEC;
const EXPIRED_UNTIL = Math.floor(Date.now() / 1000) - 24 * 60 * 60;
const PROMO_DIALOG = { name: 'A year of Premium, free' };

const createUser = (id: string, subscriptionUntil: number | null): SelfUser => ({
    id,
    email: `${id}@example.com`,
    displayName: 'User',
    picture: null,
    role: 'USER',
    subscriptionUntil,
    inviteToken: 'invite-token-user',
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: true,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
    createdAt: 1,
    updatedAt: 1,
});

const server = setupMswServer();

/** A `GET /users/premium-promo` body: `premiumPromoLimit` is absent on older backends. */
interface PromoBody {
    premiumPromoRemaining: number;
    premiumPromoLimit?: number;
}

/** Serves `GET /users/premium-promo` (`failed`: a 500, `pending`: never answers). */
const servePromo = (promo: PromoBody | 'failed' | 'pending'): { count: number } => {
    const counter = { count: 0 };

    server.use(
        http.get('*/users/premium-promo', () => {
            counter.count += 1;
            if (promo === 'pending') {
                return new Promise<never>(() => undefined);
            }
            return promo === 'failed'
                ? HttpResponse.json({}, { status: 500 })
                : HttpResponse.json(promo);
        }),
    );
    return counter;
};

/**
 * Signs `user` in on its user client. `promo`: a counter already in `users.premiumPromo`, or what
 * the counter request answers.
 */
const setSession = (
    isNewUser: boolean | null,
    user: SelfUser,
    promo: PremiumPromo | PromoBody | 'failed' | 'pending' = { remaining: 4688, limit: 5000 },
): { count: number } => {
    mountAsUserClient(user.id);
    const client = getDefaultTestQueryClient();
    let requests = { count: 0 };
    if (typeof promo === 'object' && 'remaining' in promo) {
        client.setQueryData(usersKeys.premiumPromo(), promo);
    } else {
        requests = servePromo(promo);
    }
    act(() => {
        useAuthStore.setState({ isNewUser, status: 'authenticated' });
        client.setQueryData(usersKeys.self(), user);
    });
    return requests;
};

interface RenderOptions {
    /** What the dashboard route renders (the page's own overlays). */
    dashboard?: ReactNode;
    isBlocked?: boolean;
}

/** Renders the promo in a shell on `path`, with a router the test can move. */
const renderAt = (path: string, { dashboard = null, isBlocked = false }: RenderOptions = {}) => {
    const router = createMemoryRouter(
        [
            {
                path: '/',
                element: (
                    <>
                        <Outlet />
                        <EarlySupporterPromoModal isBlocked={isBlocked} />
                    </>
                ),
                children: [
                    { path: 'dashboard', element: dashboard },
                    { path: '*', element: null },
                ],
            },
        ],
        { initialEntries: [path] },
    );
    const view = render(<RouterProvider router={router} />);
    const navigate = (to: string) => act(() => router.navigate(to));

    return { ...view, navigate };
};

const GROUP_FORM = 'Group form';

/** A page overlay open from the page's first render, closed by its close control. */
const OpenOnMount = () => {
    const [isOpen, setIsOpen] = useState(true);

    return (
        <Sheet title="New group" open={isOpen} onOpenChange={setIsOpen}>
            <p>{GROUP_FORM}</p>
        </Sheet>
    );
};

const storedPromo = (userId: string): unknown => {
    const raw = localStorage.getItem(lsKeyEarlySupporterPromo(userId));
    return raw === null ? null : JSON.parse(raw);
};

const storePromo = (userId: string, record: object): void => {
    localStorage.setItem(lsKeyEarlySupporterPromo(userId), JSON.stringify(record));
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

const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 10)));

beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ isNewUser: null, status: 'unauthenticated', unauthReason: 'missing' });
    useConnectivityStore.setState({ mode: 'online' });
    useOnboardingStore.getState().reset();
});

afterEach(() => {
    vi.restoreAllMocks();
});

test('USR-037 shows the promo once for a new user with active Premium on Home', async () => {
    setSession(true, createUser('new-user', ACTIVE_UNTIL));

    renderAt('/dashboard');

    const dialog = await screen.findByRole('dialog', PROMO_DIALOG);
    const expectedDate = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(new Date(ACTIVE_UNTIL * 1000));

    expect(dialog).toBeTruthy();
    expect(screen.getByRole('heading', PROMO_DIALOG)).toBeTruthy();
    expect(screen.getByText('Early supporter')).toBeTruthy();
    expect(screen.getByText('Thank you for being with ChipIn early.')).toBeTruthy();
    expect(screen.getByText('You’re #312 of 5,000.')).toBeTruthy();
    expect(screen.getByText(`Free until ${expectedDate}`)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thank you' })).toBeTruthy();
    // Recorded as seen as it opens, with the place for the Settings detail.
    expect(storedPromo('new-user')).toEqual({ status: 'seen', position: 312, limit: 5000 });
});

test('USR-037 never shows the promo again after it was seen, on a remount or reload', async () => {
    const user = userEvent.setup();
    setSession(true, createUser('seen-user', ACTIVE_UNTIL));
    const first = renderAt('/dashboard');

    await screen.findByRole('dialog', PROMO_DIALOG);
    await user.click(screen.getByRole('button', { name: 'Thank you' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    first.unmount();

    // A remount in the same session (`isNewUser` still set).
    const second = renderAt('/dashboard');
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    second.unmount();

    // A reload: the auth store no longer has `isNewUser`.
    setSession(false, createUser('seen-user', ACTIVE_UNTIL));
    renderAt('/dashboard');
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
});

test('USR-037 records the promo as seen when it opens, before any close', async () => {
    setSession(true, createUser('reload-user', ACTIVE_UNTIL));
    const first = renderAt('/dashboard');
    await screen.findByRole('dialog', PROMO_DIALOG);

    // A reload while the promo is on screen.
    first.unmount();
    setSession(false, createUser('reload-user', ACTIVE_UNTIL));
    renderAt('/dashboard');
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
});

test('USR-037 never shows the promo to an existing user and sends no counter request', async () => {
    const requests = setSession(false, createUser('existing-user', ACTIVE_UNTIL), {
        premiumPromoRemaining: 4688,
        premiumPromoLimit: 5000,
    });

    renderAt('/dashboard');
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests.count).toBe(0);
    expect(storedPromo('existing-user')).toBeNull();
});

test('USR-037 does not mark the promo for a new user without Premium', async () => {
    setSession(true, createUser('no-premium-user', null));

    renderAt('/dashboard');
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedPromo('no-premium-user')).toBeNull();
});

test('USR-037 keeps the promo pending across a reload and shows it on Home', async () => {
    setSession(true, createUser('pending-user', ACTIVE_UNTIL));
    const first = renderAt('/group/join/invite-token');
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedPromo('pending-user')).toEqual({
        status: 'pending',
        position: 312,
        limit: 5000,
    });
    first.unmount();

    setSession(false, createUser('pending-user', ACTIVE_UNTIL));
    renderAt('/dashboard');

    expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
    expect(screen.getByText('You’re #312 of 5,000.')).toBeTruthy();
});

test('USR-037 marks the promo pending at once and keeps it closed while the counter is pending', async () => {
    setSession(true, createUser('waiting-user', ACTIVE_UNTIL), 'pending');

    renderAt('/dashboard');
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedPromo('waiting-user')).toEqual({ status: 'pending' });
});

test('USR-037 a sign-out removes a pending promo: the next sign-in (not new) shows nothing', async () => {
    setSession(true, createUser('signed-out-user', ACTIVE_UNTIL));
    const first = renderAt('/settings');
    await settle();
    expect(storedPromo('signed-out-user')).toMatchObject({ status: 'pending' });
    first.unmount();

    // The sign-out's `dropUserData` (authStore.userData.test.ts covers the call).
    clearEarlySupporterPromo('signed-out-user');
    setSession(false, createUser('signed-out-user', ACTIVE_UNTIL));
    renderAt('/dashboard');
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedPromo('signed-out-user')).toBeNull();
});

test('USR-037 shows nothing when the open-time write fails', async () => {
    storePromo('full-storage-user', { status: 'pending' });
    setSession(false, createUser('full-storage-user', ACTIVE_UNTIL));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError');
    });

    renderAt('/dashboard');
    await settle();
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedPromo('full-storage-user')).toEqual({ status: 'pending' });
});

test('USR-037 requests the counter once for a new user', async () => {
    const requests = setSession(true, createUser('requesting-user', ACTIVE_UNTIL), {
        premiumPromoRemaining: 4999,
        premiumPromoLimit: 5000,
    });

    renderAt('/dashboard');

    expect(await screen.findByText('You’re #1 of 5,000.')).toBeTruthy();
    await settle();
    expect(requests.count).toBe(1);
});

test.each([
    { name: 'the counter request failed', promo: 'failed' as const },
    { name: 'an older backend omits the limit', promo: { premiumPromoRemaining: 485 } },
    { name: 'no place is taken (position 0)', promo: { remaining: 500, limit: 500 } },
    { name: 'the counter is above the limit', promo: { remaining: 600, limit: 500 } },
])('USR-036 leaves the position line out when $name', async ({ promo }) => {
    setSession(true, createUser('no-place-user', ACTIVE_UNTIL), promo);

    renderAt('/dashboard');

    expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
    expect(screen.queryByText(/You’re #/)).toBeNull();
    expect(storedPromo('no-place-user')).toEqual({ status: 'seen' });
});

test('USR-037 closes from the shared close control', async () => {
    const user = userEvent.setup();
    setSession(true, createUser('close-user', ACTIVE_UNTIL));
    renderAt('/dashboard');

    await screen.findByRole('dialog', PROMO_DIALOG);
    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).toBeNull();
});

test('USR-037 shows nothing when the storage cannot be read', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
    });
    setSession(true, createUser('private-user', ACTIVE_UNTIL));

    renderAt('/dashboard');
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
});

test('USR-038 waits while Create group from next=create-group is the first task', async () => {
    setSession(true, createUser('intent-user', ACTIVE_UNTIL));
    const { navigate } = renderAt('/dashboard?next=create-group');
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();

    // The dashboard drops the intent and Create group is open: still waiting.
    const createGroup = openOtherDialog();
    await navigate('/dashboard');
    await settle();
    expect(screen.queryByRole('dialog', PROMO_DIALOG)).toBeNull();

    // Create group done or closed: the next calm Home visit shows it.
    act(() => {
        createGroup.remove();
    });

    expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
});

test.each(['/group/join/invite-token', '/friends/join/invite-token', '/settings'])(
    'USR-038 does not show the promo on %s and shows it on the next Home visit',
    async path => {
        setSession(true, createUser('elsewhere-user', ACTIVE_UNTIL));
        const { navigate } = renderAt(path);
        await settle();
        expect(screen.queryByRole('dialog')).toBeNull();

        await navigate('/dashboard');

        expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
    },
);

test('USR-038 does not open over a page overlay mounted with the navigation to Home', async () => {
    const user = userEvent.setup();
    setSession(true, createUser('same-commit-user', ACTIVE_UNTIL));
    const { navigate } = renderAt('/settings', { dashboard: <OpenOnMount /> });
    await settle();

    await navigate('/dashboard');
    await settle();
    await settle();
    expect(screen.getByRole('dialog', { name: 'New group' })).toBeTruthy();
    expect(screen.queryByRole('dialog', PROMO_DIALOG)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
});

test('USR-038 does not open under the blocking update screen', async () => {
    setSession(true, createUser('update-user', ACTIVE_UNTIL));

    renderAt('/dashboard', { isBlocked: true });
    await settle();
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedPromo('update-user')).toMatchObject({ status: 'pending' });
});

test('USR-038 does not open over another sheet or dialog', async () => {
    setSession(true, createUser('overlay-user', ACTIVE_UNTIL));
    const other = openOtherDialog();

    renderAt('/dashboard');
    await settle();
    expect(screen.queryByRole('dialog', PROMO_DIALOG)).toBeNull();

    act(() => {
        other.remove();
    });

    expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
});

test.each(['offline', 'backend-down'] as const)(
    'USR-038 waits while %s and shows when back online',
    async mode => {
        useConnectivityStore.setState({ mode });
        setSession(true, createUser(`${mode}-user`, ACTIVE_UNTIL));

        renderAt('/dashboard');
        await settle();
        expect(screen.queryByRole('dialog')).toBeNull();

        act(() => {
            useConnectivityStore.setState({ mode: 'online' });
        });

        expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
    },
);

test('USR-038 hides the open promo while the backend unavailable screen is up', async () => {
    setSession(true, createUser('backend-user', ACTIVE_UNTIL));
    renderAt('/dashboard');
    await screen.findByRole('dialog', PROMO_DIALOG);

    act(() => {
        useConnectivityStore.setState({ mode: 'backend-down' });
    });

    expect(screen.queryByRole('dialog')).toBeNull();
});

test('USR-038 drops a pending promo whose Premium has expired', async () => {
    storePromo('expired-user', { status: 'pending', position: 312, limit: 5000 });
    setSession(false, createUser('expired-user', EXPIRED_UNTIL));

    renderAt('/dashboard');
    await settle();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedPromo('expired-user')).toEqual({ status: 'seen' });
});

test('USR-111 the promo waits while a first-run onboarding step is open', async () => {
    setSession(true, createUser('onboarding-user', ACTIVE_UNTIL));
    act(() => {
        useOnboardingStore.getState().setIsOpen(true);
    });

    renderAt('/dashboard');
    await settle();
    await settle();
    expect(screen.queryByRole('dialog', PROMO_DIALOG)).toBeNull();

    act(() => {
        useOnboardingStore.getState().setIsOpen(false);
    });

    expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
});
