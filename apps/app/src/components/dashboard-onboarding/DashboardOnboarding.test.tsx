import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { DashboardOnboarding } from './DashboardOnboarding';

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
    CreateUpdateGroupModal: ({ children }: { children: React.ReactNode }) => children,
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
});

test('DSH-008 shows the single welcome with two actions', () => {
    renderOnboarding();
    expect(screen.getByRole('heading', { name: 'onboarding.welcome.title' })).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'common:buttons.createGroup' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'onboarding.actions.inviteFriend' })).toBeTruthy();
});

test('DSH-018 shows the decorative scene, the copy and the English tagline', () => {
    renderOnboarding();
    const root = screen.getByTestId('dashboard-onboarding');
    const scene = screen.getByTestId('empty-dashboard-scene');

    expect(root.contains(scene)).toBe(true);
    expect(scene.getAttribute('aria-hidden')).toBe('true');
    expect(scene.getAttribute('focusable')).toBe('false');
    expect(scene.getAttribute('width')).toBe('280');
    expect(scene.getAttribute('height')).toBe('210');
    // #1059: the shipped illus-cast-dashboard.svg, inline with its art tokens.
    expect(scene.getAttribute('viewBox')).toBe('0 0 240 180');
    expect(scene.innerHTML).toContain('var(--cp-illus-line)');
    // No product preview and no raster art any more.
    expect(root.querySelector('img')).toBeNull();
    expect(screen.getByText('onboarding.welcome.description')).toBeTruthy();
    const tagline = screen.getByText('auth:tagline');
    expect(tagline.getAttribute('lang')).toBe('en');
    // The scene comes first, the actions after the text.
    const order = [
        scene,
        screen.getByRole('heading', { name: 'onboarding.welcome.title' }),
        tagline,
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
