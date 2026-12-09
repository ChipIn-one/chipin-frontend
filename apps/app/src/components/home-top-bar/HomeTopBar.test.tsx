import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import { useAuthStore } from 'store/authStore';
import { APP_MODES, useUiPrefsStore } from 'store/ui-prefs';
import { seedSelfUser } from 'test/selfUserSeed';

import { HomeTopBar } from './HomeTopBar';

import 'i18n/index';

const admin = {
    id: 'admin-1',
    email: 'admin@example.com',
    displayName: 'Alex',
    picture: null,
    role: 'ADMIN',
    subscriptionUntil: null,
    inviteToken: 'invite-token-admin',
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

beforeEach(() => {
    useAuthStore.setState({ status: 'authenticated' });
    useUiPrefsStore.setState({ appMode: APP_MODES.GROUP });
    seedSelfUser(admin);
});

test('DSH-024 #1145 the developer menu hides from md (1024 px), where the sidebar shows it', () => {
    render(
        <MemoryRouter initialEntries={['/dashboard']}>
            <Theme>
                <HomeTopBar />
            </Theme>
        </MemoryRouter>,
    );

    const wrapper = screen.getByRole('button', { name: 'Developer menu' }).closest('.rt-Box');
    const className = wrapper?.className ?? '';

    // The same Radix breakpoint as the sidebar's `md:rt-r-display-block` (AppSidebar DSH-024 test).
    expect(className).toContain('rt-r-display-block');
    expect(className).toContain('md:rt-r-display-none');
    expect(className).not.toMatch(/(?:lg|xl):rt-r-display-/);
});

const renderHomeTopBar = (focusTitleOnOpen?: boolean) =>
    render(
        <MemoryRouter initialEntries={['/dashboard']}>
            <Theme>
                <HomeTopBar focusTitleOnOpen={focusTitleOnOpen} />
            </Theme>
        </MemoryRouter>,
    );

test('DSH-029 from lg the focus goes to the Home title when Home opens, never a field', () => {
    renderHomeTopBar(true);

    const heading = screen.getByRole('heading', { level: 1, name: 'Home' });

    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
});

test('DSH-029 below lg the Home title takes no focus on open', () => {
    renderHomeTopBar();

    const heading = screen.getByRole('heading', { level: 1, name: 'Home' });

    expect(heading.hasAttribute('tabindex')).toBe(false);
    expect(document.activeElement).not.toBe(heading);
});
