import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, expect, test } from 'vitest';

import type { SelfUser, UserSettings } from 'api/chipin.types';
import { i18n } from 'i18n';
import { useAuthStore } from 'store/authStore';
import { APP_MODES, useUiPrefsStore } from 'store/ui-prefs';
import { seedGroupsList } from 'test/groupsList';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { seedSelfUser } from 'test/selfUserSeed';

import tabBarStyles from 'basics/tab-bar/TabBar.module.css';

import { AppTabBar } from './AppTabBar';
import tabBarCss from './AppTabBar.module.css?raw';

import styles from './AppTabBar.module.css';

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

const renderTabBar = (path: string) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <Theme>
                <AppTabBar />
                <LocationPath />
            </Theme>
        </MemoryRouter>,
    );

beforeEach(() => {
    useAuthStore.setState({ status: 'authenticated' });
    useUiPrefsStore.setState({ appMode: APP_MODES.GROUP });

    return i18n.changeLanguage('en');
});

test('#1015 four labelled links in the tab bar order: Home, Friends, Activity, Settings', () => {
    seedGroupsList([]);
    renderTabBar('/dashboard');

    const nav = screen.getByRole('navigation', { name: 'Main' });

    expect(
        within(nav)
            .getAllByRole('link')
            .map(link => link.textContent),
    ).toEqual(['Home', 'Friends', 'Activity', 'Settings']);
    // No solid tile and no cutout: the active tab is the nav pill behind its icon (#1146).
    expect(document.querySelector('[data-cutout]')).toBeNull();
});

test('#1015 the first tab is «Главная» in Russian', async () => {
    seedGroupsList([]);
    await i18n.changeLanguage('ru');
    renderTabBar('/dashboard');

    expect(screen.getByRole('link', { name: 'Главная' }).getAttribute('aria-current')).toBe('page');
});

test.each([APP_MODES.SOLO, APP_MODES.GROUP])(
    'opens /dashboard from the Home link in %s mode',
    async appMode => {
        const interaction = userEvent.setup();
        useUiPrefsStore.setState({ appMode });
        renderTabBar('/settings');

        await interaction.click(screen.getByRole('link', { name: 'Home' }));

        expect(screen.getByLabelText('Current route').textContent).toBe('/dashboard');
    },
);

test('marks the active item with aria-current, not by color alone', () => {
    seedGroupsList([]);
    renderTabBar('/activity/activity-1');

    expect(screen.getByRole('link', { name: 'Activity' }).getAttribute('aria-current')).toBe(
        'page',
    );
    expect(screen.getByRole('link', { name: 'Home' }).hasAttribute('aria-current')).toBe(false);
    // #1146: the selected styling hook (the nav pill) is on the active tab only.
    expect(screen.getByRole('link', { name: 'Activity' }).className).toContain(
        tabBarStyles.itemActive,
    );
    expect(screen.getByRole('link', { name: 'Home' }).className).not.toContain(
        tabBarStyles.itemActive,
    );
});

test('EXP-062 no Add expense FAB without a target; still four links', () => {
    seedGroupsList([]);
    renderTabBar('/dashboard');

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(4);
});

test('EXP-062 shows the Add Expense FAB beside the tab bar for a valid target (#1035)', () => {
    seedGroupsList([]);
    seedSelfUser(currentUser);
    seedKnownUsers([friend]);
    renderTabBar('/dashboard');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const fab = screen.getByRole('button', { name: 'Add expense' });
    const fabSlot = fab.parentElement as HTMLElement;

    // Its own slot after the items, not a lifted centre slot among them.
    expect(fabSlot.contains(screen.getByRole('link', { name: 'Home' }))).toBe(false);
    expect(
        fabSlot.previousElementSibling?.contains(screen.getByRole('link', { name: 'Home' })),
    ).toBe(true);
    expect(nav.hasAttribute('data-toast-anchor')).toBe(true);
});

test('DSH-024 #1015 #1145 the tab bar is the navigation below 1024 px: only its CSS rule hides it', () => {
    seedGroupsList([]);
    renderTabBar('/dashboard');

    const nav = screen.getByRole('navigation', { name: 'Main' });

    // AppTabBar.module.css hides `.root` only from 1024px; no Radix breakpoint class hides it.
    expect(nav.className).toContain(styles.root);
    expect(nav.className).not.toMatch(/rt-r-display-none/);
});

test('DSH-024 #1145 the tab bar hides from 1024 px (the sidebar breakpoint), shown at 1023 px', () => {
    const hideRules = [
        ...tabBarCss.matchAll(/@media \(min-width: (\d+)px\)\s*\{\s*\.root\s*\{\s*display: none;/g),
    ];

    expect(hideRules.map(rule => rule[1])).toEqual(['1024']);
});
