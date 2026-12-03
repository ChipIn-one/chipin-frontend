// #1098 Flow-Group-Desktop: the desktop `More group actions` menu with the real Leave dialog.
import { Theme } from '@radix-ui/themes';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { useAuthStore } from 'store/authStore';
import { toTestGroup } from 'test/groupFixtures';
import { setupMswServer } from 'test/mswServer';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';

import { GroupActionsMenu } from './GroupActionsMenu';

setupMswServer();

const invite = vi.hoisted(() => ({
    inviteLink: 'https://chipin.one/join/group/invite-token',
    isNativeShareSupported: true,
    copyError: null,
    isCopied: false,
    qr: { caption: 'group:inviteSheet.qrCaption' },
    shareContent: { title: 'group:qr.shareTitle', text: 'group:qr.shareText' },
    onShare: vi.fn(() => Promise.resolve()),
    onCopyLink: vi.fn(() => Promise.resolve()),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('helpers/toast', () => ({
    toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock('hooks/pwaHooks', () => ({
    useGroupInvite: () => invite,
}));

vi.mock('components/OfflineQRCode', () => ({
    OfflineQRCode: () => <div data-testid="qr-code" />,
}));

const MORE = 'group:page.moreActions';

const creator = {
    id: 'user-1',
    email: 'alice@example.com',
    displayName: 'Alice',
    firstName: 'Alice',
    lastName: null,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const group = {
    id: 'group-1',
    name: 'Lisbon trip',
    inviteToken: 'invite-token',
    description: null,
    creator,
    members: [{ user: creator, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    role: 'MEMBER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

const renderMenu = (hasInvite?: boolean) =>
    renderWithQueryClient(
        <Theme>
            <MemoryRouter>
                <GroupActionsMenu group={toTestGroup(group)} hasInvite={hasInvite} />
            </MemoryRouter>
        </Theme>,
        createTestQueryClient(),
    );

const openMenuByKeyboard = async (user: ReturnType<typeof userEvent.setup>) => {
    act(() => {
        screen.getByRole('button', { name: MORE }).focus();
    });
    await user.keyboard('{Enter}');

    return screen.findByRole('menu');
};

beforeEach(() => {
    vi.clearAllMocks();
    invite.isNativeShareSupported = true;
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
});

afterEach(() => {
    useAuthStore.setState({ status: 'unknown' });
});

test('DSH-021 Leave from the menu by keyboard, then Cancel: the focus returns to the More button', async () => {
    const user = userEvent.setup();
    renderMenu();

    const menu = await openMenuByKeyboard(user);
    act(() => {
        within(menu).getByRole('menuitem', { name: 'common:buttons.leaveGroup' }).focus();
    });
    await user.keyboard('{Enter}');

    const dialog = await screen.findByRole('alertdialog');

    await user.click(within(dialog).getByRole('button', { name: 'buttons.cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: MORE }));
});

test('DSH-021 DSH-025 Invite people opens the InviteSheet instead of sharing at once', async () => {
    const user = userEvent.setup();
    renderMenu();

    const menu = await openMenuByKeyboard(user);
    await user.click(within(menu).getByRole('menuitem', { name: 'common:buttons.invitePeople' }));

    const dialog = await screen.findByRole('dialog', { name: 'inviteSheet.title' });
    expect(within(dialog).getByRole('button', { name: 'inviteSheet.copy' })).toBeTruthy();
    expect(document.activeElement?.tagName).not.toBe('INPUT');
    expect(invite.onShare).not.toHaveBeenCalled();
    expect(invite.onCopyLink).not.toHaveBeenCalled();
});

test('GRP-018 next to an Invite button the menu has no Invite people item', async () => {
    const user = userEvent.setup();
    renderMenu(false);

    const menu = await openMenuByKeyboard(user);

    expect(
        within(menu).queryByRole('menuitem', { name: 'common:buttons.invitePeople' }),
    ).toBeNull();
    expect(within(menu).getByRole('menuitem', { name: 'group:modal.titleEdit' })).toBeTruthy();
});
