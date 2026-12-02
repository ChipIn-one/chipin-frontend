import { Theme } from '@radix-ui/themes';
import radixBreakpointsCss from '@radix-ui/themes/src/styles/breakpoints.css?raw';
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
import tabBarCss from './AppTabBar.module.css?raw';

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

// jsdom does not evaluate media queries, so the boundaries are read from the sources that set them:
// the Radix breakpoint the sidebar class names, Radix's own breakpoint table and the tab bar CSS.
const radixMinWidth = (breakpoint: string): number => {
    const match = new RegExp(`--${breakpoint} \\(min-width: (\\d+)px\\)`).exec(radixBreakpointsCss);

    if (!match?.[1]) {
        throw new Error(`No Radix breakpoint ${breakpoint}`);
    }

    return Number(match[1]);
};

const sidebarShowsFrom = (className: string): number => {
    const match = /(?:^|\s)(\w+):rt-r-display-block/.exec(className);

    if (!match?.[1]) {
        throw new Error('The sidebar has no responsive display class');
    }

    return radixMinWidth(match[1]);
};

const tabBarHiddenFrom = (): number => {
    const match = /@media \(min-width: (\d+)px\)\s*\{\s*\.root\s*\{\s*display: none;/.exec(
        tabBarCss,
    );

    if (!match?.[1]) {
        throw new Error('No tab bar hide rule');
    }

    return Number(match[1]);
};

const renderSidebarWrapperClass = () => {
    renderSidebar();

    return screen.getByRole('navigation', { name: 'Main' }).parentElement?.className ?? '';
};

test('DSH-024 #1145 the sidebar shows from md (1024 px), not from lg', () => {
    const className = renderSidebarWrapperClass();

    expect(className).toContain('rt-r-display-none');
    expect(className).toContain('md:rt-r-display-block');
    expect(className).not.toContain('lg:rt-r-display-block');
    expect(sidebarShowsFrom(className)).toBe(1024);
});

test('DSH-024 #1145 the tab bar hides exactly where the sidebar shows', () => {
    expect(tabBarHiddenFrom()).toBe(sidebarShowsFrom(renderSidebarWrapperClass()));
});

test.each([
    [1023, 'tab bar'],
    [1024, 'sidebar'],
    [1180, 'sidebar'],
    [1279, 'sidebar'],
    [1280, 'sidebar'],
])('DSH-024 #1145 at %i px exactly one primary navigation shows: the %s', (width, expected) => {
    const className = renderSidebarWrapperClass();
    const sidebarFrom = sidebarShowsFrom(className);
    const hiddenFrom = tabBarHiddenFrom();
    const visible = [
        ...(width < hiddenFrom ? ['tab bar'] : []),
        ...(width >= sidebarFrom ? ['sidebar'] : []),
    ];

    expect(visible).toEqual([expected]);
    // No wider breakpoint (lg 1280, xl) overrides the sidebar display: 1279 and 1280 stay the same.
    expect(className).not.toMatch(/(?:lg|xl):rt-r-display-/);
});
