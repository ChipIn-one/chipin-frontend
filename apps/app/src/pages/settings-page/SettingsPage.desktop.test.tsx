// #1235: from `lg` Settings is a desktop form of section cards in the content pane and the
// profile, Premium and sign out in the supporting pane; below `lg` the page does not change.
import { Theme } from '@radix-ui/themes';
import { onlineManager } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { currencyRatesKeys, EMPTY_CURRENCY_RATES } from 'entities/currency-rates';
import type { SelfUser } from 'entities/users';
import { toast } from 'helpers/toast';
import { useAuthStore } from 'store/authStore';
import { usePwaStore } from 'store/pwaStore';
import { signInWithSelf } from 'test/selfUser';

import { DesktopSettingsForm } from './components/DesktopSettingsForm';
import { DesktopSettingsPane } from './components/DesktopSettingsPane';
import { SettingsPage } from './SettingsPage';

import 'i18n/index';

// The viewport: the `lg` query (1280, MEDIA_QUERIES.fromLg) matches only while `isDesktop`.
const layout = vi.hoisted(() => {
    const state = { isDesktop: true };

    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
            matches: state.isDesktop && query === '(min-width: 1280px)',
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        }),
    });
    return state;
});

const signOut = vi.hoisted(() => ({ requestSignOut: vi.fn() }));

vi.mock('components/sign-out-confirm', () => ({
    useSignOutConfirm: () => ({ requestSignOut: signOut.requestSignOut, dialog: null }),
}));

vi.mock('constants/version', () => ({ APP_VERSION: '1.42.0' }));

vi.mock('helpers/pwa', () => ({
    checkIsPwaInstalled: () => false,
}));

const NOW_SEC = Math.floor(Date.now() / 1000);
const ACTIVE_UNTIL = NOW_SEC + 365 * 24 * 60 * 60;

const createUser = (overrides: {
    subscriptionUntil?: number | null;
    skipCategory?: boolean;
}): SelfUser => ({
    id: 'user-1',
    email: 'alex@example.com',
    displayName: 'Alex',
    picture: null,
    role: 'USER',
    subscriptionUntil: overrides.subscriptionUntil ?? null,
    inviteToken: 'invite-token-user',
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: overrides.skipCategory ?? false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: true,
        sex: 'male',
    },
    createdAt: 1,
    updatedAt: 1,
});

const signIn = (user: SelfUser) => {
    const client = signInWithSelf(user);

    // Rates already loaded: the currency select does not request them.
    client.setQueryData(currencyRatesKeys.all, EMPTY_CURRENCY_RATES);
};

const renderInRouter = (ui: ReactNode) =>
    render(
        <Theme>
            <MemoryRouter>{ui}</MemoryRouter>
        </Theme>,
    );

beforeEach(() => {
    localStorage.clear();
    layout.isDesktop = true;
    usePwaStore.setState({ isSwUpdateAvailable: false });
});

afterEach(() => {
    usePwaStore.setState({ isSwUpdateAvailable: false });
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
    signOut.requestSignOut.mockClear();
});

test('USR-105 shows the settings cards in the content pane and the profile in the pane', () => {
    signIn(createUser({}));
    renderInRouter(<SettingsPage />);

    const pane = screen.getByRole('complementary', { name: 'Profile, Premium and sign out' });

    expect(within(pane).getByRole('heading', { name: 'Profile' })).toBeTruthy();
    expect(within(pane).getByRole('button', { name: 'Sign out' })).toBeTruthy();
    expect(within(pane).getByRole('button', { name: /Sign out on other devices/ })).toBeTruthy();
    expect(
        within(pane).getByText('Ends all other sessions. You stay signed in here.'),
    ).toBeTruthy();
    for (const title of [
        'Regional Preferences',
        'Expense Preferences',
        'App Settings',
        'Privacy & Security',
    ]) {
        const heading = screen.getByRole('heading', { name: title });

        expect(pane.contains(heading)).toBe(false);
    }
    expect(screen.getByText('Changes save automatically')).toBeTruthy();
    expect(screen.queryByText('Notifications')).toBeNull();
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open privacy policy' })).toBeTruthy();
    // No field takes the focus on open.
    expect(document.activeElement?.tagName).not.toBe('INPUT');
});

test('USR-105 keeps the phone Settings below lg', () => {
    layout.isDesktop = false;
    signIn(createUser({}));
    renderInRouter(<SettingsPage />);

    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByText('Changes save automatically')).toBeNull();
});

test('USR-107 the App version shows only the version pill without an update', () => {
    signIn(createUser({}));
    renderInRouter(<DesktopSettingsForm isLoading={false} />);

    const version = screen.getByText('1.42.0');
    const pill = version.closest('[role="status"]');

    expect(pill?.textContent).toBe('1.42.0');
    expect(screen.queryByText('Update available')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
});

test('USR-107 the App version pill adds Update available and the Update button follows it', () => {
    usePwaStore.setState({ isSwUpdateAvailable: true });
    signIn(createUser({}));
    renderInRouter(<DesktopSettingsForm isLoading={false} />);

    const pill = screen.getByText('1.42.0').closest('[role="status"]');

    expect(pill).not.toBeNull();
    expect(pill?.textContent).toContain('Update available');
    const update = screen.getByRole('button', { name: 'Update' });

    // One element: the button sits right after the pill in the same version row.
    expect(update.parentElement).toBe(pill?.parentElement);
});

test('USR-106 Skip category and Simplify group debts are switches with their hints', () => {
    signIn(createUser({}));
    renderInRouter(<DesktopSettingsForm isLoading={false} />);

    const skip = screen.getByRole('switch', { name: 'Skip category' });
    const simplify = screen.getByRole('switch', { name: 'Simplify group debts' });

    expect(skip.getAttribute('aria-checked')).toBe('false');
    expect(simplify.getAttribute('aria-checked')).toBe('true');
    const skipHint = document.getElementById(skip.getAttribute('aria-describedby') ?? '');
    const simplifyHint = document.getElementById(simplify.getAttribute('aria-describedby') ?? '');

    expect(skipHint?.children).toHaveLength(2);
    expect(skipHint?.textContent).toContain('New expenses are saved as Other without asking.');
    expect(simplifyHint?.children).toHaveLength(3);
    expect(simplifyHint?.textContent).toContain('Ann pays Cat 10 directly.');
    // The whole row is the switch's label.
    expect(skip.closest('label')?.textContent).toContain('Skip category');
});

test('USR-106 Default category shows the saved category while Skip category is off', () => {
    signIn(createUser({ skipCategory: false }));
    renderInRouter(<DesktopSettingsForm isLoading={false} />);

    const category = screen.getByRole('combobox', { name: 'Default category' });

    expect(category.hasAttribute('disabled')).toBe(false);
    expect(category.textContent).toContain('Food');
});

test('USR-106 Default category is disabled and shows Other while Skip category is on', () => {
    signIn(createUser({ skipCategory: true }));
    renderInRouter(<DesktopSettingsForm isLoading={false} />);

    const category = screen.getByRole('combobox', { name: 'Default category' });

    expect(category.hasAttribute('disabled')).toBe(true);
    expect(category.textContent).toContain('Other');
    expect(screen.getByText('Other while Skip category is on')).toBeTruthy();
});

test('USR-108 hides the Premium card while Premium is not active', () => {
    signIn(createUser({ subscriptionUntil: null }));
    renderInRouter(<DesktopSettingsPane isLoading={false} />);

    expect(screen.queryByRole('heading', { name: 'Premium' })).toBeNull();
    expect(screen.queryByText('Early supporter')).toBeNull();
});

test('USR-108 shows the Premium detail inline while Premium is active', () => {
    signIn(createUser({ subscriptionUntil: ACTIVE_UNTIL }));
    renderInRouter(<DesktopSettingsPane isLoading={false} />);

    const card = screen.getByRole('region', { name: 'Premium' });

    expect(within(card).getByText('Early supporter')).toBeTruthy();
    expect(within(card).getByText('Active')).toBeTruthy();
    expect(within(card).getByText('Free until')).toBeTruthy();
    // Inline: no row that opens a sheet.
    expect(within(card).queryByRole('button')).toBeNull();
});

test('USR-108 the Profile card has the photo, the name field and gender with its hint', () => {
    signIn(createUser({}));
    renderInRouter(<DesktopSettingsPane isLoading={false} />);

    expect(screen.getByRole('button', { name: 'Change photo' })).toBeTruthy();
    expect(screen.getByText('alex@example.com')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /Display name/ })).toBeTruthy();
    const gender = screen.getByRole('radiogroup', { name: 'Gender' });
    const hint = document.getElementById(gender.getAttribute('aria-describedby') ?? '');

    expect(hint?.children).toHaveLength(2);
    expect(hint?.textContent).toContain('Only for grammar');
});

test('USR-105 offline: the settings and the profile are disabled; Sign out still works', async () => {
    const user = userEvent.setup();
    const logoutOtherDevices = vi.fn(() => Promise.resolve());
    const success = vi.spyOn(toast, 'success').mockImplementation(() => '');

    signIn(createUser({}));
    useAuthStore.setState({ logoutOtherDevices });
    onlineManager.setOnline(false);
    renderInRouter(<SettingsPage />);

    const pane = screen.getByRole('complementary', { name: 'Profile, Premium and sign out' });

    // The profile card: its field and its gender radios are disabled (the online-only fieldset).
    expect(
        within(pane)
            .getByRole('textbox', { name: /Display name/ })
            .matches(':disabled'),
    ).toBe(true);
    const radios = within(pane).getAllByRole('radio');

    expect(radios.length).toBeGreaterThan(0);
    for (const radio of radios) {
        expect(radio.matches(':disabled')).toBe(true);
    }
    // A Radix select ignores the fieldset: each select is disabled itself and cannot open.
    for (const name of ['Interface language', 'Default currency', 'Default category']) {
        expect(screen.getByRole('combobox', { name }).hasAttribute('disabled')).toBe(true);
    }

    const otherDevices = within(pane).getByRole('button', { name: /Sign out on other devices/ });
    const hint = document.getElementById(otherDevices.getAttribute('aria-describedby') ?? '');

    expect(otherDevices.hasAttribute('disabled')).toBe(true);
    expect(hint?.textContent).toBe('An internet connection is required');
    await user.click(otherDevices);
    expect(logoutOtherDevices).not.toHaveBeenCalled();

    await user.click(within(pane).getByRole('button', { name: 'Sign out' }));
    expect(signOut.requestSignOut).toHaveBeenCalledOnce();

    // Back online: Sign out on other devices runs once and confirms.
    act(() => {
        onlineManager.setOnline(true);
    });
    await user.click(within(pane).getByRole('button', { name: /Sign out on other devices/ }));
    await waitFor(() => {
        expect(success).toHaveBeenCalledOnce();
    });
    expect(logoutOtherDevices).toHaveBeenCalledOnce();
});
