import tokensCss from '@chipin/tokens/tokens.css?raw';
import { Theme } from '@radix-ui/themes';
import radixBreakpointsCss from '@radix-ui/themes/src/styles/breakpoints.css?raw';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import { PROJECT_NAME } from 'constants/chipin';
import { LS_KEY_SIDEBAR_COLLAPSED } from 'constants/localstorage';
import { getSidebarCollapsed, LocalStorage } from 'helpers/localStorage';
import { useAuthStore } from 'store/authStore';
import { APP_MODES, resetSidebarStore, useUiPrefsStore } from 'store/ui-prefs';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { seedSelfUser } from 'test/selfUserSeed';

import sidebarStyles from 'basics/sidebar/Sidebar.module.css';

import { AppSidebar } from './AppSidebar';
import tabBarCss from './AppTabBar.module.css?raw';
import {
    DESKTOP_RAIL_SHELL_MAX_WIDTH,
    DESKTOP_RAIL_WIDTH,
    DESKTOP_SHELL_MAX_WIDTH,
    DESKTOP_SIDEBAR_WIDTH,
} from './constants';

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
    LocalStorage.remove(LS_KEY_SIDEBAR_COLLAPSED);
    resetSidebarStore();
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

const sidebarWrapper = () => screen.getByRole('navigation', { name: 'Main' }).parentElement;

test('DSH-033 expanded (280) with "Collapse sidebar" when nothing is stored', () => {
    renderSidebar();

    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' });

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(sidebarWrapper()?.getAttribute('style')).toContain(DESKTOP_SIDEBAR_WIDTH);
    expect(screen.getByRole('link', { name: 'Home' }).textContent).toBe('Home');
});

test('DSH-033 the button collapses to the rail and expands back; focus and aria-expanded follow; stored', async () => {
    const userEvents = userEvent.setup();
    renderSidebar();

    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' });
    await userEvents.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBe(toggle);
    expect(document.activeElement).toBe(toggle);
    expect(sidebarWrapper()?.getAttribute('style')).toContain(DESKTOP_RAIL_WIDTH);
    expect(getSidebarCollapsed()).toBe(true);

    await userEvents.keyboard('{Enter}');

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Collapse sidebar');
    expect(document.activeElement).toBe(toggle);
    expect(getSidebarCollapsed()).toBe(false);
});

test('DSH-033 a stored rail is the first render (no expanded frame)', () => {
    LocalStorage.set(LS_KEY_SIDEBAR_COLLAPSED, true);
    resetSidebarStore();
    renderSidebar('/friends');

    expect(
        screen.getByRole('button', { name: 'Expand sidebar' }).getAttribute('aria-expanded'),
    ).toBe('false');
    expect(sidebarWrapper()?.getAttribute('style')).toContain(DESKTOP_RAIL_WIDTH);
});

test('DSH-033 DSH-024 the rail keeps the landmark, every destination, aria-current, profile and developer menu', async () => {
    const userEvents = userEvent.setup();
    LocalStorage.set(LS_KEY_SIDEBAR_COLLAPSED, true);
    resetSidebarStore();
    seedSelfUser({ ...user, role: 'ADMIN' });
    renderSidebar('/friends');

    const nav = screen.getByRole('navigation', { name: 'Main' });

    expect(within(nav).getByRole('link', { name: PROJECT_NAME }).getAttribute('href')).toBe(
        '/dashboard',
    );
    for (const name of ['Home', 'Activity', 'Friends', 'Settings']) {
        expect(within(nav).getByRole('link', { name })).toBeTruthy();
    }
    expect(within(nav).getByRole('link', { name: 'Friends' }).getAttribute('aria-current')).toBe(
        'page',
    );
    expect(within(nav).getByRole('link', { name: 'Alex, Account' }).getAttribute('href')).toBe(
        '/settings',
    );

    const devMenu = within(nav).getByRole('button', { name: 'Developer menu' });
    // An icon button in the rail, its name shown as a tooltip on keyboard focus.
    expect(devMenu.textContent).toBe('');
    // Logo, Expand, the four sections, then the developer menu: the same order as expanded.
    for (let step = 0; step < 7; step += 1) {
        await userEvents.tab();
    }
    expect(document.activeElement).toBe(devMenu);
    expect(screen.getByRole('tooltip', { hidden: true }).textContent).toBe('Developer menu');
});

// jsdom has no layout: the widths are computed from the token values the CSS uses.
const tokenPx = (name: string): number => {
    const match = new RegExp(`${name}: (\\d+)px;`).exec(tokensCss);

    if (!match?.[1]) {
        throw new Error(`No token ${name}`);
    }
    return Number(match[1]);
};

const evalWidth = (expression: string): number =>
    Number(
        expression
            .replace(/var\((--cp-[\w-]+)\)/g, (_, name: string) => String(tokenPx(name)))
            .replace(/(\d+)px/g, '$1')
            .replace(/calc/g, '')
            .split(/\s*\+\s*/)
            .reduce((sum, term) => {
                const [factor, value] = term.replace(/[()]/g, '').split(/\s*\*\s*/);
                return sum + Number(factor) * (value === undefined ? 1 : Number(value));
            }, 0),
    );

test('DSH-033 the rail is 68: the touch target plus space-3 each side', () => {
    expect(evalWidth(DESKTOP_RAIL_WIDTH)).toBe(68);
    expect(evalWidth(DESKTOP_SIDEBAR_WIDTH)).toBe(280);
});

test.each([1280, 1440, 1920])(
    'DSH-029 DSH-033 with the rail the content pane is 640 at %i px, centred with the 360 pane',
    viewport => {
        const gap = tokenPx('--cp-space-6');
        const contentMax = tokenPx('--cp-width-content') + 2 * tokenPx('--cp-space-7');
        const pane = tokenPx('--cp-width-narrow');
        const shell = Math.min(viewport, evalWidth(DESKTOP_RAIL_SHELL_MAX_WIDTH));
        const room = shell - evalWidth(DESKTOP_RAIL_WIDTH) - gap;
        // SupportingPaneLayout: the content grows to its maximum, never wider (rows not stretched).
        const content = Math.min(contentMax, room - gap - pane);

        expect(content).toBe(640);
        // The navigation gives back its width: the page keeps the room it has when expanded.
        expect(evalWidth(DESKTOP_RAIL_SHELL_MAX_WIDTH) - evalWidth(DESKTOP_RAIL_WIDTH)).toBe(
            evalWidth(DESKTOP_SHELL_MAX_WIDTH) - evalWidth(DESKTOP_SIDEBAR_WIDTH),
        );
    },
);

test('DSH-033 below 1024 px the rail is hidden like the full navigation (the tab bar is unchanged)', () => {
    LocalStorage.set(LS_KEY_SIDEBAR_COLLAPSED, true);
    resetSidebarStore();
    renderSidebar();

    const className = sidebarWrapper()?.className ?? '';

    expect(className).toContain('rt-r-display-none');
    expect(sidebarShowsFrom(className)).toBe(1024);
    expect(tabBarHiddenFrom()).toBe(1024);
});
