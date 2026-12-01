// USR-038 with the real Create group task: the sign-in intent `next=create-group` opens it on Home
// (as `DashboardPage` does, AUTH-080), and the promo waits until it is closed.
import { useEffect, useState } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
    createMemoryRouter,
    Outlet,
    RouterProvider,
    useLocation,
    useSearchParams,
} from 'react-router-dom';
import { beforeEach, expect, test } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import { usersKeys } from 'entities/users';
import { resolveSignInIntent, SIGN_IN_NEXT_PARAM } from 'helpers/url';
import { useAuthStore } from 'store/authStore';
import { useConnectivityStore } from 'store/connectivityStore';
import { setupMswServer } from 'test/mswServer';
import { mountAsUserClient } from 'test/userClient';

import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';

import { EarlySupporterPromoModal } from './EarlySupporterPromoModal';

import 'i18n/index';

setupMswServer();

const ACTIVE_UNTIL = Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60;
const PROMO_DIALOG = { name: 'A year of Premium, free' };

const user: SelfUser = {
    id: 'intent-user',
    email: 'intent@example.com',
    displayName: 'User',
    picture: null,
    role: 'USER',
    subscriptionUntil: ACTIVE_UNTIL,
    inviteToken: 'invite-token-user',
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
};

/** The intent handling of `DashboardPage`: Create group opens once per arrival, the intent goes. */
const HomeWithIntent = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const isIntent = resolveSignInIntent(searchParams.get(SIGN_IN_NEXT_PARAM)) === 'create-group';
    const { key } = useLocation();
    const [intentKey, setIntentKey] = useState<string | null>(null);

    if (isIntent && intentKey !== key) {
        setIntentKey(key);
    }
    useEffect(() => {
        if (isIntent) {
            setSearchParams(new URLSearchParams(), { replace: true });
        }
    }, [isIntent, setSearchParams]);

    return intentKey === null ? null : (
        <CreateUpdateGroupModal key={intentKey} type="create" defaultOpen />
    );
};

beforeEach(() => {
    localStorage.clear();
    useConnectivityStore.setState({ mode: 'online' });
});

test('USR-038 the promo waits for Create group from next=create-group, then shows', async () => {
    const interaction = userEvent.setup();
    const client = mountAsUserClient(user.id);
    client.setQueryData(usersKeys.premiumPromo(), { remaining: 4688, limit: 5000 });
    act(() => {
        useAuthStore.setState({ isNewUser: true, status: 'authenticated' });
        client.setQueryData(usersKeys.self(), user);
    });
    const router = createMemoryRouter(
        [
            {
                path: '/',
                element: (
                    <>
                        <Outlet />
                        <EarlySupporterPromoModal />
                    </>
                ),
                children: [{ path: 'dashboard', element: <HomeWithIntent /> }],
            },
        ],
        { initialEntries: ['/dashboard?next=create-group'] },
    );

    render(<RouterProvider router={router} />);

    const createGroup = await screen.findByRole('dialog', { name: 'New group' });
    await act(() => new Promise(resolve => setTimeout(resolve, 50)));
    expect(router.state.location.search).toBe('');
    expect(screen.queryByRole('dialog', PROMO_DIALOG)).toBeNull();

    await interaction.click(within(createGroup).getByRole('button', { name: 'Close' }));

    expect(await screen.findByRole('dialog', PROMO_DIALOG)).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'New group' })).toBeNull();
});
