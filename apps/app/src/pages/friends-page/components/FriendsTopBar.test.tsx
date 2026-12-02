import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { FriendsTopBar } from './FriendsTopBar';

const mocks = vi.hoisted(() => ({
    isNativeShareSupported: true,
    onCopyLink: vi.fn(() => Promise.resolve()),
    onShare: vi.fn(() => Promise.resolve()),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

vi.mock('components/AddExpenseButton', () => ({
    AddExpenseButton: () => null,
}));

vi.mock('hooks/useSelfUser', () => ({
    useSelfUser: () => ({ inviteToken: 'friend-token' }),
}));

vi.mock('hooks/pwaHooks', () => ({
    useFriendInvite: () => ({
        inviteLink: 'https://chipin.one/friends/join/friend-token',
        isNativeShareSupported: mocks.isNativeShareSupported,
        copyError: null,
        isCopied: false,
        qr: { caption: 'friends:invite.qrCaption' },
        shareContent: { title: 'friends:invite.shareTitle', text: 'friends:invite.shareText' },
        onShare: mocks.onShare,
        onCopyLink: mocks.onCopyLink,
    }),
}));

beforeEach(() => {
    vi.clearAllMocks();
    mocks.isNativeShareSupported = true;
});

test('shares the personal invite from Add friend on supported mobile devices', () => {
    const user = userEvent.setup();

    render(
        <Theme>
            <FriendsTopBar />
        </Theme>,
    );

    return user.click(screen.getByRole('button', { name: /common:buttons.addFriend/ })).then(() => {
        expect(mocks.onShare).toHaveBeenCalledOnce();
        expect(mocks.onCopyLink).not.toHaveBeenCalled();
    });
});

test('gives the Add friend action an accessible name', () => {
    render(
        <Theme>
            <FriendsTopBar />
        </Theme>,
    );

    expect(screen.getByRole('button', { name: 'common:buttons.addFriend' })).toBeTruthy();
});

test('copies the personal invite from Add friend when native share is unavailable', () => {
    const user = userEvent.setup();
    mocks.isNativeShareSupported = false;

    render(
        <Theme>
            <FriendsTopBar />
        </Theme>,
    );

    return user.click(screen.getByRole('button', { name: /common:buttons.addFriend/ })).then(() => {
        expect(mocks.onCopyLink).toHaveBeenCalledOnce();
        expect(mocks.onShare).not.toHaveBeenCalled();
    });
});

test('#1015 the title is the large TopBar heading', () => {
    render(
        <Theme>
            <FriendsTopBar />
        </Theme>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'friends:title' })).toBeTruthy();
});

test('DSH-025 while the friends list is empty there is no Add friend: the invite card is the one entry', () => {
    render(
        <Theme>
            <FriendsTopBar isFriendsEmpty />
        </Theme>,
    );

    expect(screen.queryByRole('button', { name: 'common:buttons.addFriend' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'friends:title' })).toBeTruthy();
});
