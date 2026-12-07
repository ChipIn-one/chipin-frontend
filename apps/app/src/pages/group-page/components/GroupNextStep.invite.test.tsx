// DSH-026 (#1213): the waiting state with the real group invite hook (`useGroupInvite`) and the
// InviteSheet; only the clipboard is mocked. Step 2 says the link waits for someone to join only
// after this group's link was really copied, not after Skip for now or a plain close.
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { useInviteSharedStore } from 'store/inviteSharedStore';
import { toTestGroup } from 'test/groupFixtures';

import { GroupInviteSheet } from './GroupInviteSheet';
import { GroupNextStep } from './GroupNextStep';

const clipboard = vi.hoisted(() => ({
    copyTextToClipboard: vi.fn((): Promise<'copied' | 'unsupported'> => Promise.resolve('copied')),
}));

vi.mock('helpers/clipboard', () => ({
    copyTextToClipboard: clipboard.copyTextToClipboard,
}));

vi.mock('helpers/toast', () => ({
    toast: { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('components/OfflineQRCode', () => ({
    OfflineQRCode: () => <div data-testid="qr-code" />,
}));

vi.mock('./GroupSettingsTab', () => ({
    GroupSettingsTab: () => <div data-testid="group-settings" />,
}));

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

const group = toTestGroup({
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
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group);

const INVITE_SHEET = 'inviteSheet.title';

/** The group page of a new group: the waiting state and the InviteSheet it opens with. */
const NewGroupPage = () => {
    const [isInviteOpen, setIsInviteOpen] = useState(true);

    return (
        <>
            <GroupNextStep
                group={group}
                onRefresh={() => Promise.resolve()}
                onInvite={() => setIsInviteOpen(true)}
            />
            <GroupInviteSheet
                group={group}
                open={isInviteOpen}
                onOpenChange={setIsInviteOpen}
                onSkip={() => setIsInviteOpen(false)}
            />
        </>
    );
};

// `hidden`: while the InviteSheet is open, Radix hides the rest of the page from assistive tech.
const guide = () => screen.getByRole('region', { name: 'getStarted.title', hidden: true });

beforeEach(() => {
    vi.clearAllMocks();
    clipboard.copyTextToClipboard.mockResolvedValue('copied');
    useInviteSharedStore.getState().reset();
});

test('DSH-026 Skip for now or closing the InviteSheet leaves step 2 without the waiting line', async () => {
    const user = userEvent.setup();
    render(<NewGroupPage />);

    await user.click(
        within(screen.getByRole('dialog', { name: INVITE_SHEET })).getByRole('button', {
            name: 'inviteSheet.skip',
        }),
    );
    expect(screen.queryByRole('dialog', { name: INVITE_SHEET })).toBeNull();
    expect(within(guide()).queryByText('getStarted.waiting')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'inviteSheet.shareLink' }));
    expect(screen.getByRole('dialog', { name: INVITE_SHEET })).toBeTruthy();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: INVITE_SHEET })).toBeNull();
    expect(within(guide()).queryByText('getStarted.waiting')).toBeNull();
    expect(clipboard.copyTextToClipboard).not.toHaveBeenCalled();
});

test('DSH-026 Copy in the InviteSheet makes step 2 say the link waits for someone to join', async () => {
    const user = userEvent.setup();
    render(<NewGroupPage />);

    expect(within(guide()).queryByText('getStarted.waiting')).toBeNull();

    await user.click(
        within(screen.getByRole('dialog', { name: INVITE_SHEET })).getByRole('button', {
            name: 'inviteSheet.copy',
        }),
    );

    expect(clipboard.copyTextToClipboard).toHaveBeenCalledOnce();
    expect(await within(guide()).findByText('getStarted.waiting')).toBeTruthy();
});

test('DSH-026 a failed copy leaves step 2 without the waiting line', async () => {
    clipboard.copyTextToClipboard.mockResolvedValue('unsupported');
    const user = userEvent.setup();
    render(<NewGroupPage />);

    await user.click(
        within(screen.getByRole('dialog', { name: INVITE_SHEET })).getByRole('button', {
            name: 'inviteSheet.copy',
        }),
    );

    expect(clipboard.copyTextToClipboard).toHaveBeenCalledOnce();
    expect(within(guide()).queryByText('getStarted.waiting')).toBeNull();
});
