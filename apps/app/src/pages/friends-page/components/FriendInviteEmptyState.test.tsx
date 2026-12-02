import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { FriendInviteEmptyState } from './FriendInviteEmptyState';

interface SelfUserMock {
    inviteToken: string;
}

const selfMock = vi.hoisted((): { user: SelfUserMock | null } => ({
    user: { inviteToken: 'friend-token' },
}));

const mocks = vi.hoisted(() => ({
    isSelfLoading: false,
    refetchSelf: vi.fn(() => Promise.resolve()),
    isNativeShareSupported: false,
    onCopyLink: vi.fn(() => Promise.resolve()),
    onShare: vi.fn(() => Promise.resolve()),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

vi.mock('components/OfflineQRCode', () => ({
    OfflineQRCode: () => <div data-testid="qr-code" />,
}));

vi.mock('hooks/useSelfUser', () => ({
    useSelfUserState: () => ({
        user: selfMock.user,
        isLoading: mocks.isSelfLoading,
        refetch: mocks.refetchSelf,
    }),
}));

vi.mock('hooks/pwaHooks', () => ({
    useFriendInvite: () => ({
        inviteLink: 'https://chipin.one/friends/join/friend-token',
        isNativeShareSupported: mocks.isNativeShareSupported,
        isShareDone: false,
        isCopied: false,
        qr: { caption: 'friends:invite.qrCaption' },
        shareContent: { title: 'friends:invite.shareTitle', text: 'friends:invite.shareText' },
        onShare: mocks.onShare,
        onCopyLink: mocks.onCopyLink,
    }),
}));

beforeEach(() => {
    vi.clearAllMocks();
    mocks.isNativeShareSupported = false;
    selfMock.user = { inviteToken: 'friend-token' };
    mocks.isSelfLoading = false;
});

test('DSH-025 the Friends card opens the InviteSheet "Invite a friend"; Share copies without the system share sheet', async () => {
    const user = userEvent.setup();

    const { container } = render(
        <Theme>
            <FriendInviteEmptyState />
        </Theme>,
    );

    // #1059: the inline illus-cast-invite.svg art replaces the raster webp; it is decorative.
    const scene = screen.getByTestId('invite-onboarding-scene');
    expect(scene.tagName.toLowerCase()).toBe('svg');
    expect(scene.getAttribute('aria-hidden')).toBe('true');
    expect(scene.getAttribute('focusable')).toBe('false');
    expect(scene.getAttribute('viewBox')).toBe('0 0 240 180');
    expect(scene.innerHTML).toContain('var(--cp-illus-line)');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('page.expenses.inviteTitle')).toBeTruthy();
    expect(screen.getByText('page.expenses.inviteDescription')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'page.expenses.inviteAction' }));

    expect(mocks.onCopyLink).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'friends:invite.sheetTitle' });
    expect(document.activeElement?.tagName).not.toBe('INPUT');

    await user.click(within(dialog).getByRole('button', { name: 'inviteSheet.copy' }));
    expect(mocks.onCopyLink).toHaveBeenCalledOnce();
});

test('USR-013 without an invite token it shows the load error, and Retry reloads the self user', async () => {
    const user = userEvent.setup();
    selfMock.user = null;

    render(
        <Theme>
            <FriendInviteEmptyState />
        </Theme>,
    );

    expect(screen.getByText('inviteLoadErrorTitle')).toBeTruthy();
    expect(screen.getByText('inviteLoadErrorDescription')).toBeTruthy();
    expect(screen.queryByText('page.expenses.inviteTitle')).toBeNull();

    await user.click(screen.getByRole('button', { name: /retryAction$/ }));

    expect(mocks.refetchSelf).toHaveBeenCalledOnce();
});

test('USR-013 while the self user loads it shows the skeleton, no error and no onboarding', () => {
    selfMock.user = null;
    mocks.isSelfLoading = true;

    render(
        <Theme>
            <FriendInviteEmptyState />
        </Theme>,
    );

    // DSH-023: the FriendsPageSkeleton container is busy and labelled (the mocked `t` returns the key).
    expect(screen.getByRole('status', { name: 'loading.friends' }).getAttribute('aria-busy')).toBe(
        'true',
    );
    expect(screen.queryByText('inviteLoadErrorTitle')).toBeNull();
    expect(screen.queryByRole('button', { name: /retryAction$/ })).toBeNull();
    expect(screen.queryByText('page.expenses.inviteTitle')).toBeNull();
});
