import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import { PROJECT_NAME } from 'constants/chipin';
import { useAuthStore } from 'store/authStore';
import { APP_MODES, useUiPrefsStore } from 'store/ui-prefs';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { seedSelfUser } from 'test/selfUserSeed';

import sidebarStyles from 'basics/sidebar/Sidebar.module.css';

import { AppSidebar } from './AppSidebar';

import 'i18n/index';

const user = {
    id: 'user-1',
    email: 'user@example.com',
    displayName: 'Alex',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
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
} satisfies SelfUser;

const renderSidebar = (path = '/dashboard') =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <Theme>
                <AppSidebar />
            </Theme>
        </MemoryRouter>,
    );

beforeEach(() => {
    useAuthStore.setState({ status: 'authenticated' });
    useUiPrefsStore.setState({ appMode: APP_MODES.GROUP });
    seedSelfUser(user);
});

test('#1015 the logo, the sections in the production order and the profile row', () => {
    renderSidebar();

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const sections = within(nav)
        .getAllByRole('link')
        .filter(link =>
            ['Home', 'Activity', 'Friends', 'Settings'].includes(link.textContent ?? ''),
        );

    expect(sections.map(link => link.textContent)).toEqual([
        'Home',
        'Activity',
        'Friends',
        'Settings',
    ]);
    expect(within(nav).getByRole('link', { name: PROJECT_NAME }).getAttribute('href')).toBe(
        '/dashboard',
    );

    const profile = within(nav).getByRole('link', { name: 'Alex, Account' });

    expect(profile.getAttribute('href')).toBe('/settings');
});

test('marks the active section with aria-current', () => {
    renderSidebar('/friends');

    expect(screen.getByRole('link', { name: 'Friends' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Home' }).hasAttribute('aria-current')).toBe(false);
    expect(screen.getByRole('link', { name: 'Alex, Account' }).hasAttribute('aria-current')).toBe(
        false,
    );
    // #1146: the selected styling hook (the nav pill) is on the active section only.
    expect(screen.getByRole('link', { name: 'Friends' }).className).toContain(
        sidebarStyles.rowActive,
    );
    expect(screen.getByRole('link', { name: 'Home' }).className).not.toContain(
        sidebarStyles.rowActive,
    );
});

test('#1015 has no Add expense button even with a valid target (the page header has it)', () => {
    seedKnownUsers([createKnownUser('friend-1')]);
    renderSidebar('/settings');

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test.each([APP_MODES.GROUP, APP_MODES.SOLO])(
    '#1015 one look in %s mode: no mode switch or badge',
    appMode => {
        useUiPrefsStore.setState({ appMode });
        seedSelfUser({ ...user, role: 'ADMIN' });
        renderSidebar();

        expect(screen.queryByRole('switch')).toBeNull();
        expect(screen.queryByText('Solo')).toBeNull();
        expect(screen.queryByText('Group')).toBeNull();
    },
);

test('shows the developer menu for an admin', () => {
    seedSelfUser({ ...user, role: 'ADMIN' });
    renderSidebar();

    expect(screen.getByRole('button', { name: 'Developer menu' }).textContent).toContain(
        'Developer menu',
    );
});

test('#1015 the sidebar shows only from lg (below it the tab bar is the navigation)', () => {
    renderSidebar();

    const wrapper = screen.getByRole('navigation', { name: 'Main' }).parentElement;

    expect(wrapper?.className).toContain('rt-r-display-none');
    expect(wrapper?.className).toContain('lg:rt-r-display-block');
});
