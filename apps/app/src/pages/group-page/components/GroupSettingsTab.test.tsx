import { AlertDialog, Theme } from '@radix-ui/themes';
import { onlineManager } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Group, SelfUser } from 'api/chipin.types';
import { usersKeys } from 'entities/users';
import { toast } from 'helpers/toast';
import { useAuthStore } from 'store/authStore';
import { toTestGroup } from 'test/groupFixtures';
import { setupMswServer } from 'test/mswServer';
import { mountAsUserClient } from 'test/userClient';

import { GroupSettingsTab } from './GroupSettingsTab';

const translations: Record<string, string> = {
    'common:buttons.invitePeople': 'Invite people',
    'common:buttons.kickMember': 'Kick member',
    'common:buttons.leaveGroup': 'Leave group',
    'common:buttons.removeGroup': 'Remove group',
    'common:outbox.onlineRequired': 'An internet connection is required',
    'group:page.membersTab.you': 'You',
    'group:addPeople.row': 'Add people',
    'group:page.settings.kickMemberLabel': 'Kick {{name}}',
    'group:page.settings.membersSection': 'MEMBERS',
    'group:page.settings.settingsSection': 'SETTINGS',
    'group:page.settings.simplifyDebtsOwnerOnly': 'Only the group owner can change this setting.',
    'group:page.settings.simplifyDebtsSubtitle': 'Minimize the number of transactions',
    'group:page.settings.simplifyDebtsTitle': 'Simplify group debts',
    'group:page.settings.simplifyDebtsUnsupported':
        'Debt simplification is unavailable for this group.',
    'group:page.settings.simplifyDebtsUpdating': 'Updating debt simplification...',
    'toasts:common.requestFailed': 'Request failed',
    'toasts:group.updateError': 'Could not update the group.',
    'group:modal.titleEdit': 'Edit group',
};

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { name?: string }) =>
            (translations[key] ?? key).replace('{{name}}', options?.name ?? ''),
    }),
}));

vi.mock('helpers/toast', () => ({
    toast: {
        error: vi.fn(),
    },
}));

vi.mock('hooks/pwaHooks', () => ({
    useGroupInvite: () => ({
        inviteLink: 'https://chipin.example/invite-token',
        isNativeShareSupported: false,
        copyError: null,
        isCopied: false,
        qr: { caption: 'group:inviteSheet.qrCaption' },
        shareContent: { title: 'group:qr.shareTitle', text: 'group:qr.shareText' },
        onShare: () => Promise.resolve(),
        onCopyLink: () => Promise.resolve(),
    }),
}));

vi.mock('components/OfflineQRCode', () => ({
    OfflineQRCode: () => <div data-testid="qr-code" />,
}));

const KICK_DIALOG_DESCRIPTION = 'Kick dialog';
const kickDialogTitle = (name: string) => `Kick confirmation for ${name}`;

// A Radix alert dialog like the real one, so a test proves the kick trigger opens it.
vi.mock('components/modals/kick-group-member-alert-dialog', () => ({
    KickGroupMemberAlertDialog: ({
        children,
        member,
    }: {
        children?: ReactNode;
        member: { displayName: string };
    }) => (
        <AlertDialog.Root>
            <AlertDialog.Trigger>{children}</AlertDialog.Trigger>
            <AlertDialog.Content>
                <AlertDialog.Title>{kickDialogTitle(member.displayName)}</AlertDialog.Title>
                <AlertDialog.Description>{KICK_DIALOG_DESCRIPTION}</AlertDialog.Description>
            </AlertDialog.Content>
        </AlertDialog.Root>
    ),
}));

// GRP-064: the Edit group row opens the existing Edit group dialog (its own tests cover it).
vi.mock('components/modals/create-update-group-modal', () => ({
    CreateUpdateGroupModal: ({ isOpened }: { isOpened?: boolean }) =>
        isOpened ? <div role="dialog" aria-label="edit-group-dialog" /> : null,
}));

vi.mock('components/modals/leave-group-alert-dialog', () => ({
    LeaveGroupAlertDialog: ({ children }: { children?: ReactNode }) => children,
}));

vi.mock('components/modals/remove-group-alert-dialog', () => ({
    RemoveGroupAlertDialog: ({ children }: { children?: ReactNode }) => children,
}));

const owner: SelfUser = {
    id: 'user-1',
    email: 'alice@example.com',
    displayName: 'Alice',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'user-invite-token',
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '12h',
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
};

const ownerSummary = {
    id: owner.id,
    email: owner.email,
    displayName: owner.displayName,
    picture: owner.picture,
    createdAt: owner.createdAt,
    updatedAt: owner.updatedAt,
};

const group: Group = {
    id: 'group-1',
    name: 'Weekend Trip',
    inviteToken: 'group-invite-token',
    description: 'Trip expenses',
    creator: ownerSummary,
    members: [{ user: ownerSummary, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
};

const server = setupMswServer();

// The server's `PATCH /groups/{id}`, as the test answers it (a rejection fails the request).
const updateGroup = vi.fn<(groupId: string, body: unknown) => Promise<Group>>();

beforeEach(() => {
    vi.clearAllMocks();
    updateGroup.mockReset();
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    mountAsUserClient();
    server.use(
        http.patch('*/groups/:groupId', ({ params, request }) =>
            request
                .json()
                .then(body => updateGroup(String(params.groupId), body))
                .then(
                    updated => HttpResponse.json(updated),
                    () => HttpResponse.json({ code: 'SYSTEM.INTERNAL' }, { status: 500 }),
                ),
        ),
        http.get('*/groups', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
});

afterEach(() => {
    act(() => {
        onlineManager.setOnline(true);
    });
    useAuthStore.setState({ status: 'unknown' });
});

test('NET-006: flag off, offline: the simplify-debts switch is disabled with the hint; back online: enabled', () => {
    act(() => {
        onlineManager.setOnline(false);
    });
    // The app root's `Theme` provides the tooltips of the wrapped danger actions.
    render(<GroupSettingsTab group={toTestGroup(group)} />, { wrapper: Theme });
    const simplifyDebts = () => screen.getByRole('switch', { name: 'Simplify group debts' });

    expect(simplifyDebts()).toHaveProperty('disabled', true);
    expect(screen.getByText('An internet connection is required')).toBeTruthy();

    act(() => {
        onlineManager.setOnline(true);
    });
    expect(simplifyDebts()).toHaveProperty('disabled', false);
    expect(screen.queryByText('An internet connection is required')).toBeNull();
});

test('lets the owner toggle simplify debts through the group update', () => {
    const user = userEvent.setup();
    updateGroup.mockResolvedValue({ ...group, simplifyDebts: false });

    render(<GroupSettingsTab group={toTestGroup(group)} />);

    return user.click(screen.getByRole('switch', { name: 'Simplify group debts' })).then(() =>
        waitFor(() => {
            expect(updateGroup).toHaveBeenCalledWith('group-1', { simplifyDebts: false });
        }),
    );
});

test('shows the setting as disabled for a group member', () => {
    const memberGroup = { ...group, role: 'MEMBER' as const };

    render(<GroupSettingsTab group={toTestGroup(memberGroup)} />);

    expect(screen.getByRole('switch', { name: 'Simplify group debts' })).toHaveProperty(
        'disabled',
        true,
    );
    expect(screen.getByText('Only the group owner can change this setting.')).toBeTruthy();
});

test('disables the setting and exposes loading feedback while the update is pending', async () => {
    const user = userEvent.setup();
    updateGroup.mockReturnValue(new Promise(() => undefined));

    render(<GroupSettingsTab group={toTestGroup(group)} />);
    await user.click(screen.getByRole('switch', { name: 'Simplify group debts' }));

    await waitFor(() => {
        expect(screen.getByRole('switch', { name: 'Simplify group debts' })).toHaveProperty(
            'disabled',
            true,
        );
    });
    expect(screen.getByText('Updating debt simplification...')).toBeTruthy();
});

test('disables the setting and explains an unsupported runtime response', () => {
    const unsupportedGroup = {
        ...group,
        simplifyDebts: undefined,
    } as unknown as Group;

    render(<GroupSettingsTab group={toTestGroup(unsupportedGroup)} />);

    expect(screen.getByRole('switch', { name: 'Simplify group debts' })).toHaveProperty(
        'disabled',
        true,
    );
    expect(screen.getByText('Debt simplification is unavailable for this group.')).toBeTruthy();
});

test('shows one localized toast and keeps the confirmed value after update failure', () => {
    const user = userEvent.setup();
    updateGroup.mockRejectedValue(new Error('Update failed'));

    render(<GroupSettingsTab group={toTestGroup(group)} />);

    return user.click(screen.getByRole('switch', { name: 'Simplify group debts' })).then(() =>
        waitFor(() => {
            expect(updateGroup).toHaveBeenCalledOnce();
            expect(toast.error).toHaveBeenCalledOnce();
            // The backend code's own message (`errors:apiErrors.SYSTEM.INTERNAL`): i18next is
            // initialized in every test now (spec 04 §2.10, test/setup.ts).
            expect(toast.error).toHaveBeenCalledWith(
                'Something went wrong. Please try again later.',
            );
            expect(
                screen
                    .getByRole('switch', { name: 'Simplify group debts' })
                    .getAttribute('aria-checked'),
            ).toBe('true');
        }),
    );
});

test('GRP-063 DSH-025 one Add people row opens the Add people sheet; its Invite with a link opens the InviteSheet', async () => {
    const user = userEvent.setup();
    render(<GroupSettingsTab group={toTestGroup(group)} />, { wrapper: Theme });

    expect(screen.queryByRole('button', { name: /Copy invite link/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Show QR code/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Invite people' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Add people' }));

    const addPeople = screen.getByRole('dialog', { name: 'addPeople.title' });
    expect(document.activeElement?.tagName).not.toBe('INPUT');

    await user.click(within(addPeople).getByRole('button', { name: /addPeople\.inviteLink/ }));

    const dialog = await screen.findByRole('dialog', { name: 'inviteSheet.title' });
    expect(within(dialog).getByRole('button', { name: 'inviteSheet.copy' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'addPeople.title' })).toBeNull();
    expect(document.activeElement?.tagName).not.toBe('INPUT');
});

test('GRP-050 shows the delete group action for the owner', () => {
    render(<GroupSettingsTab group={toTestGroup(group)} />);

    expect(screen.getByRole('button', { name: 'Remove group' })).toBeTruthy();
});

test('GRP-050 hides the delete group action for a non-owner member', () => {
    const memberGroup = { ...group, role: 'MEMBER' as const };

    render(<GroupSettingsTab group={toTestGroup(memberGroup)} />);

    expect(screen.queryByRole('button', { name: 'Remove group' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave group' })).toBeTruthy();
});

const bobSummary = {
    id: 'user-2',
    email: 'bob@example.com',
    displayName: 'Bob',
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const groupWithBob: Group = {
    ...group,
    members: [
        { user: ownerSummary, balancesByCurrency: {} },
        { user: bobSummary, balancesByCurrency: {} },
    ],
};

const kickBob = () => screen.getByRole('button', { name: 'Kick Bob' });

// The owner is the signed-in user: `isUserOwner` compares the self user with the group creator.
const signInAsOwner = () => {
    mountAsUserClient().setQueryData(usersKeys.self(), owner);
};

test('GRP-044 the owner kicks another member with a DS icon button that opens the confirmation', async () => {
    const user = userEvent.setup();
    signInAsOwner();
    render(<GroupSettingsTab group={toTestGroup(groupWithBob)} />, { wrapper: Theme });

    // DS IconButton (#1035): a native button, ghost, icon-only with the member's name as its name.
    expect(kickBob().tagName).toBe('BUTTON');
    expect(kickBob().getAttribute('type')).toBe('button');
    expect(kickBob().getAttribute('data-variant')).toBe('ghost');
    expect(kickBob().textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Kick Alice' })).toBeNull();

    await user.click(kickBob());

    expect(
        (await screen.findByRole('alertdialog')).textContent?.includes('Kick confirmation for Bob'),
    ).toBe(true);
});

test('GRP-044 NET-006: offline, the kick button is disabled and opens nothing', async () => {
    // The blocked button has `pointer-events: none`; click it anyway to prove it opens nothing.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    signInAsOwner();
    act(() => {
        onlineManager.setOnline(false);
    });
    render(<GroupSettingsTab group={toTestGroup(groupWithBob)} />, { wrapper: Theme });

    expect(kickBob()).toHaveProperty('disabled', true);
    await user.click(kickBob());

    expect(screen.queryByRole('alertdialog')).toBeNull();
});

test('GRP-044 a member who is not the owner sees no kick buttons', () => {
    signInAsOwner();
    const memberGroup: Group = {
        ...groupWithBob,
        creator: bobSummary,
        role: 'MEMBER',
    };
    render(<GroupSettingsTab group={toTestGroup(memberGroup)} />, { wrapper: Theme });

    // The member list renders (Bob's row), so the missing button is the owner rule, not a gap.
    expect(screen.getByText('Bob')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Kick / })).toBeNull();
});

test('GRP-064 from lg an Edit group row comes first and opens the Edit group dialog', async () => {
    const user = userEvent.setup();

    signInAsOwner();
    render(<GroupSettingsTab group={toTestGroup(groupWithBob)} hasEditGroup />, {
        wrapper: Theme,
    });

    const edit = screen.getByRole('button', { name: 'Edit group' });

    expect(edit.getAttribute('aria-haspopup')).toBe('dialog');
    // The rest of the Settings tab stays: Add people, the members, Leave and Delete.
    expect(screen.getByRole('button', { name: 'Add people' })).toBeTruthy();
    expect(kickBob()).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Leave group' })).toBeTruthy();

    await user.click(edit);

    expect(screen.getByRole('dialog', { name: 'edit-group-dialog' })).toBeTruthy();
});

test('GRP-064 below lg there is no Edit group row', () => {
    signInAsOwner();
    render(<GroupSettingsTab group={toTestGroup(groupWithBob)} />, { wrapper: Theme });

    expect(screen.queryByRole('button', { name: 'Edit group' })).toBeNull();
});
