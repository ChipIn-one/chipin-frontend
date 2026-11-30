import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, expect, test } from 'vitest';

import type { Group, SelfUser, UserSettings } from 'api/chipin.types';
import { useAuthStore } from 'store/authStore';
import { APP_MODES, useUiPrefsStore } from 'store/ui-prefs';
import { seedGroupsList } from 'test/groupsList';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { seedSelfUser } from 'test/selfUserSeed';

import { MobileNavBar } from './MobileNavBar';

import 'i18n/index';

const LocationPath = () => {
    const location = useLocation();

    return <output aria-label="Current route">{location.pathname}</output>;
};

const settings = {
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
} satisfies UserSettings;

const currentUser = {
    id: 'current-user',
    email: 'current@example.com',
    displayName: 'Current user',
    picture: null,
    role: 'ADMIN',
    subscriptionUntil: null,
    inviteToken: 'invite-token',
    settings,
    createdAt: 1,
    updatedAt: 1,
} satisfies SelfUser;

const friend = createKnownUser('friend-1');

const soloGroup = {
    id: 'group-1',
    name: 'Solo group',
    inviteToken: 'invite-token',
    description: null,
    creator: friend.user,
    members: [{ user: friend.user, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

// The groups list has loaded without a group.
const resolveGlobalTargets = () => {
    seedGroupsList([]);
};

beforeEach(() => {
    useAuthStore.setState({ status: 'authenticated' });
    useUiPrefsStore.setState({ appMode: APP_MODES.GROUP });
});

test.each([
    {
        appMode: APP_MODES.SOLO,
        expectedRoute: '/dashboard',
    },
    {
        appMode: APP_MODES.GROUP,
        expectedRoute: '/dashboard',
    },
])('opens $expectedRoute from the home link in $appMode mode', ({ appMode, expectedRoute }) => {
    const interaction = userEvent.setup();
    useUiPrefsStore.setState({ appMode });

    render(
        <MemoryRouter initialEntries={['/settings']}>
            <Theme>
                <MobileNavBar />
                <LocationPath />
            </Theme>
        </MemoryRouter>,
    );

    return interaction
        .click(
            screen.getByRole('link', {
                name: 'Dashboard',
            }),
        )
        .then(() => {
            expect(screen.getByLabelText('Current route').textContent).toBe(expectedRoute);
        });
});

test('EXP-062 removes the center slot and leaves four navigation items', () => {
    resolveGlobalTargets();

    render(
        <MemoryRouter initialEntries={['/dashboard']}>
            <Theme>
                <MobileNavBar />
            </Theme>
        </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(4);
    // The surface never has a cutout (#1035: the FAB sits beside the bar, not in it).
    expect(document.querySelector('[data-cutout]')).toBeNull();
});

test('EXP-062 keeps four mobile items with only a one-member group', () => {
    resolveGlobalTargets();
    seedSelfUser(currentUser);
    seedGroupsList([soloGroup]);

    render(
        <MemoryRouter initialEntries={['/dashboard']}>
            <Theme>
                <MobileNavBar />
            </Theme>
        </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(4);
});

test('EXP-062 keeps the Add Expense FAB during a confirmed friend refresh', () => {
    seedSelfUser(currentUser);
    // Cached friends stay a resolved target while the query refetches.
    seedKnownUsers([friend]);

    render(
        <MemoryRouter initialEntries={['/dashboard']}>
            <Theme>
                <MobileNavBar />
            </Theme>
        </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(4);
});

test('EXP-062 shows the Add Expense FAB beside the tab bar for a valid target (#1035)', () => {
    resolveGlobalTargets();
    seedSelfUser(currentUser);
    seedKnownUsers([friend]);

    render(
        <MemoryRouter initialEntries={['/dashboard']}>
            <Theme>
                <MobileNavBar />
            </Theme>
        </MemoryRouter>,
    );

    const fab = screen.getByRole('button', { name: 'Add expense' });
    const dashboardLink = screen.getByRole('link', { name: 'Dashboard' });
    const fabSlot = fab.parentElement as HTMLElement;

    // Not a lifted centre slot among the items: its own slot after the bar content, no cutout.
    expect(fabSlot.contains(dashboardLink)).toBe(false);
    expect(fabSlot.previousElementSibling?.contains(dashboardLink)).toBe(true);
    expect(document.querySelector('[data-cutout]')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(4);
});

test('marks the active item with aria-current, not by color alone', () => {
    resolveGlobalTargets();

    render(
        <MemoryRouter initialEntries={['/activity']}>
            <Theme>
                <MobileNavBar />
            </Theme>
        </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Activity' }).getAttribute('aria-current')).toBe(
        'page',
    );
    expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBeNull();
});
