import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import enDashboard from 'i18n/locales/en/dashboard.json';
import ruDashboard from 'i18n/locales/ru/dashboard.json';

import { DashboardOnboarding } from './DashboardOnboarding';

const layoutMocks = vi.hoisted(() => ({ isDesktop: false }));

const connectorMocks = vi.hoisted(() => ({
    inviteToken: 'friend-token',
}));

const inviteMocks = vi.hoisted(() => ({
    isNativeShareSupported: false,
    onShare: vi.fn(() => Promise.resolve()),
    onCopyLink: vi.fn(() => Promise.resolve()),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

vi.mock('components/modals/create-update-group-modal', () => ({
    CreateUpdateGroupModal: ({ isOpened }: { isOpened?: boolean }) =>
        isOpened ? <div role="dialog" aria-label="create-group-task" /> : null,
}));

vi.mock('hooks/common', () => ({
    useIsDesktop: () => layoutMocks.isDesktop,
}));

vi.mock('hooks/pwaHooks', () => ({
    useFriendInvite: () => ({
        inviteLink: 'https://chipin.one/friends/join/friend-token',
        isNativeShareSupported: inviteMocks.isNativeShareSupported,
        copyError: null,
        isCopied: false,
        qr: { caption: 'friends:invite.qrCaption' },
        shareContent: { title: 'friends:invite.shareTitle', text: 'friends:invite.shareText' },
        onShare: inviteMocks.onShare,
        onCopyLink: inviteMocks.onCopyLink,
    }),
}));

vi.mock('hooks/useSelfUser', () => ({
    useSelfUser: () => connectorMocks,
}));

const renderOnboarding = () =>
    render(
        <Theme>
            <DashboardOnboarding />
        </Theme>,
    );

beforeEach(() => {
    vi.clearAllMocks();
    connectorMocks.inviteToken = 'friend-token';
    inviteMocks.isNativeShareSupported = false;
    layoutMocks.isDesktop = false;
});

test('DSH-008 #1180 the Home welcome: title, Get started at 0 of 3, one primary Create group, the lines and Invite a friend', () => {
    renderOnboarding();

    expect(
        screen.getByRole('heading', { level: 1, name: 'onboarding.welcome.title' }),
    ).toBeTruthy();
    const guide = screen.getByRole('region', { name: 'getStarted.title' });
    const steps = within(guide).getAllByRole('listitem');
    expect(steps.map(step => step.dataset.state)).toEqual(['current', 'upcoming', 'upcoming']);
    expect(
        screen.getAllByRole('button').filter(button => button.dataset.variant === 'primary'),
    ).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'common:buttons.createGroup' }).dataset.variant).toBe(
        'primary',
    );
    expect(
        screen.getByRole('button', { name: 'onboarding.actions.inviteFriend' }).dataset.variant,
    ).toBe('tertiary');
    expect(screen.getByText('onboarding.explain.group')).toBeTruthy();
    expect(screen.getByText('onboarding.explain.friend')).toBeTruthy();
    // No English tagline any more (it showed on the Russian screen), and no focus on mount.
    expect(screen.queryByText('auth:tagline')).toBeNull();
    expect(document.activeElement).toBe(document.body);
});

test('DSH-018 #1180 the decorative scene comes first, then the title, the guide and the actions', () => {
    renderOnboarding();
    const root = screen.getByTestId('dashboard-onboarding');
    const scene = screen.getByTestId('empty-dashboard-scene');

    expect(root.contains(scene)).toBe(true);
    expect(scene.getAttribute('aria-hidden')).toBe('true');
    expect(scene.getAttribute('focusable')).toBe('false');
    // #1059: the shipped illus-cast-dashboard.svg, inline with its art tokens.
    expect(scene.getAttribute('viewBox')).toBe('0 0 240 180');
    expect(scene.innerHTML).toContain('var(--cp-illus-line)');
    expect(root.querySelector('img')).toBeNull();
    const order = [
        scene,
        screen.getByRole('heading', { name: 'onboarding.welcome.title' }),
        screen.getByRole('region', { name: 'getStarted.title' }),
        screen.getByRole('button', { name: 'common:buttons.createGroup' }),
        screen.getByRole('button', { name: 'onboarding.actions.inviteFriend' }),
    ];
    order.reduce((previous, node) => {
        expect(
            previous.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        return node;
    });
});

test('DSH-008 #1180 the title is localized: the Russian welcome has no English text', () => {
    expect(enDashboard.onboarding.welcome.title).toBe('Split costs with friends');
    expect(ruDashboard.onboarding.welcome.title).toBe('Делите расходы с друзьями');
    expect(ruDashboard.getStarted.title).toBe('С чего начать');
    expect(ruDashboard.onboarding.explain.friend).toBe('Друг: только вы и ещё один человек.');
});

test('#1180 step 1 and Create group both open the Create group task', async () => {
    const interaction = userEvent.setup();
    renderOnboarding();

    expect(screen.queryByRole('dialog')).toBeNull();
    await interaction.click(
        screen.getByRole('button', { name: /getStarted\.steps\.createGroup\.title/ }),
    );
    expect(screen.getByRole('dialog', { name: 'create-group-task' })).toBeTruthy();
});

test('#1180 desktop: Invite a friend is the guide footer row with Just you and one friend?', () => {
    layoutMocks.isDesktop = true;
    renderOnboarding();

    const guide = screen.getByRole('region', { name: 'getStarted.title' });
    expect(within(guide).getByText('onboarding.explain.friendQuestion')).toBeTruthy();
    expect(
        within(guide).getByRole('button', { name: 'onboarding.actions.inviteFriend' }),
    ).toBeTruthy();
    expect(screen.queryByText('onboarding.explain.friend')).toBeNull();
    expect(screen.getByText('onboarding.explain.group')).toBeTruthy();
});

test('DSH-018 Invite a friend is disabled without an invite token', () => {
    connectorMocks.inviteToken = '';
    renderOnboarding();

    expect(screen.getByRole('button', { name: 'onboarding.actions.inviteFriend' })).toHaveProperty(
        'disabled',
        true,
    );
});

test('DSH-008 uses copy-link fallback when native share is unavailable', async () => {
    const interaction = userEvent.setup();

    renderOnboarding();

    await interaction.click(
        screen.getByRole('button', {
            name: 'onboarding.actions.inviteFriend',
        }),
    );

    expect(inviteMocks.onCopyLink).toHaveBeenCalledOnce();
    expect(inviteMocks.onShare).not.toHaveBeenCalled();
});

test('DSH-008 uses native share when it is available', async () => {
    const interaction = userEvent.setup();
    inviteMocks.isNativeShareSupported = true;

    renderOnboarding();

    await interaction.click(
        screen.getByRole('button', {
            name: 'onboarding.actions.inviteFriend',
        }),
    );

    expect(inviteMocks.onShare).toHaveBeenCalledOnce();
    expect(inviteMocks.onCopyLink).not.toHaveBeenCalled();
});
