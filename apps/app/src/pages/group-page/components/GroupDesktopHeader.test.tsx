// #1015 Flow-Group-Desktop: the group page header from `sm`; #1098: its desktop (`lg`) form.
import { Theme } from '@radix-ui/themes';
import { onlineManager } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { toTestGroup } from 'test/groupFixtures';

import { GroupDesktopHeader } from './GroupDesktopHeader';

const invite = vi.hoisted(() => ({ onShare: vi.fn(() => Promise.resolve()) }));
const INVITE_SHEET = 'invite sheet';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('hooks/pwaHooks', () => ({
    useGroupInvite: () => ({
        isNativeShareSupported: true,
        onShare: invite.onShare,
        onCopyLink: vi.fn(() => Promise.resolve()),
    }),
}));

// DSH-025: every invite entry opens the one InviteSheet (its own tests cover the content).
vi.mock('./GroupInviteSheet', () => ({
    GroupInviteSheet: ({ open }: { open: boolean }) =>
        open ? <div role="dialog" aria-label={INVITE_SHEET} /> : null,
}));

vi.mock('components/modals/settle-up-modal', () => ({
    SettleUpModal: () => <button type="button">{SETTLE_UP}</button>,
}));

vi.mock('components/AddExpenseButton', () => ({
    AddExpenseButton: ({ type }: { type: string }) => (
        <button type="button" data-type={type}>
            {ADD_EXPENSE}
        </button>
    ),
}));

// The dialogs the menu opens, controlled: each shows a named dialog while open.
interface ControlledDialogProps {
    isOpened?: boolean;
}

vi.mock('components/modals/create-update-group-modal', () => ({
    CreateUpdateGroupModal: ({
        isOpened,
        children,
    }: ControlledDialogProps & { children?: unknown }) =>
        isOpened ? <div role="dialog" aria-label="edit dialog" /> : (children ?? null),
}));

vi.mock('components/modals/leave-group-alert-dialog', () => ({
    LeaveGroupAlertDialog: ({ isOpened }: ControlledDialogProps) =>
        isOpened ? <div role="alertdialog" aria-label="leave dialog" /> : null,
}));

vi.mock('components/modals/remove-group-alert-dialog', () => ({
    RemoveGroupAlertDialog: ({ isOpened }: ControlledDialogProps) =>
        isOpened ? <div role="alertdialog" aria-label="delete dialog" /> : null,
}));

const SETTLE_UP = vi.hoisted(() => 'Settle up');
const ADD_EXPENSE = vi.hoisted(() => 'Add expense');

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
    members: [
        { user: creator, balancesByCurrency: {} },
        { user: { ...creator, id: 'user-2', displayName: 'Sam' }, balancesByCurrency: {} },
    ],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

test('DSH-025 back, the title-1 heading with members, Settle up, Add expense primary, invite (opens the InviteSheet) and edit', async () => {
    const { container } = render(
        <MemoryRouter>
            <GroupDesktopHeader group={toTestGroup(group)} />
        </MemoryRouter>,
    );

    // A plain block, not a `<header>`: outside `<main>` that would become a page banner landmark.
    expect(screen.queryByRole('banner')).toBeNull();
    const header = container;
    const back = within(header).getByRole('link', { name: 'buttons.back' });

    expect(back.getAttribute('href')).toBe('/dashboard');
    expect(within(header).getByRole('heading', { level: 1, name: 'Lisbon trip' })).toBeTruthy();
    expect(within(header).getByText('dashboard:groupsCard.members')).toBeTruthy();
    expect(within(header).getByRole('button', { name: SETTLE_UP })).toBeTruthy();
    expect(
        within(header).getByRole('button', { name: ADD_EXPENSE }).getAttribute('data-type'),
    ).toBe('desktop');
    expect(within(header).getByRole('button', { name: 'modal.titleEdit' })).toBeTruthy();

    await userEvent.click(
        within(header).getByRole('button', { name: 'common:buttons.invitePeople' }),
    );
    expect(screen.getByRole('dialog', { name: INVITE_SHEET })).toBeTruthy();
    expect(invite.onShare).not.toHaveBeenCalled();
});

test('DSH-017 a one-member group has no Settle up in the header; invite and edit stay', () => {
    render(
        <MemoryRouter>
            <GroupDesktopHeader
                group={toTestGroup({
                    ...group,
                    members: [{ user: creator, balancesByCurrency: {} }],
                })}
                isOneMember
            />
        </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: SETTLE_UP })).toBeNull();
    expect(screen.getByRole('button', { name: 'common:buttons.invitePeople' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'modal.titleEdit' })).toBeTruthy();
});

const MORE = 'group:page.moreActions';

const renderDesktop = (target: Group = group) =>
    render(
        <MemoryRouter>
            <GroupDesktopHeader group={toTestGroup(target)} isDesktop />
        </MemoryRouter>,
        { wrapper: Theme },
    );

// Opens the menu from the keyboard: focus the trigger, then Enter.
const openMenuByKeyboard = async (user: ReturnType<typeof userEvent.setup>) => {
    act(() => {
        screen.getByRole('button', { name: MORE }).focus();
    });
    await user.keyboard('{Enter}');

    return screen.findByRole('menu');
};

const menuItemNames = (menu: HTMLElement): string[] =>
    within(menu)
        .getAllByRole('menuitem')
        .map(item => item.textContent ?? '');

beforeEach(() => {
    invite.onShare.mockClear();
});

afterEach(() => {
    act(() => {
        onlineManager.setOnline(true);
    });
});

test('DSH-021 from lg: no back link; the avatar leads and the title stays the level-1 heading', () => {
    renderDesktop();

    expect(screen.queryByRole('link', { name: 'buttons.back' })).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Lisbon trip' })).toBeTruthy();
});

test('DSH-021 from lg: Settle up, Add expense and one More group actions button; no invite or edit buttons', () => {
    renderDesktop();

    expect(screen.getByRole('button', { name: SETTLE_UP })).toBeTruthy();
    expect(screen.getByRole('button', { name: ADD_EXPENSE }).getAttribute('data-type')).toBe(
        'desktop',
    );
    expect(screen.getByRole('button', { name: MORE })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'common:buttons.invitePeople' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'modal.titleEdit' })).toBeNull();
});

test('DSH-021 the menu opens by keyboard: Invite, Edit, Leave and, for the owner, Delete', async () => {
    const user = userEvent.setup();
    renderDesktop();

    const menu = await openMenuByKeyboard(user);

    expect(menuItemNames(menu)).toEqual([
        'common:buttons.invitePeople',
        'group:modal.titleEdit',
        'common:buttons.leaveGroup',
        'group:removeModal.title',
    ]);
});

test('DSH-021 a member who is not the owner has no Delete group', async () => {
    const user = userEvent.setup();
    renderDesktop({ ...group, role: 'MEMBER' });

    const menu = await openMenuByKeyboard(user);

    expect(menuItemNames(menu)).toEqual([
        'common:buttons.invitePeople',
        'group:modal.titleEdit',
        'common:buttons.leaveGroup',
    ]);
});

test('DSH-021 choosing Leave group opens the leave dialog', async () => {
    const user = userEvent.setup();
    renderDesktop();

    const menu = await openMenuByKeyboard(user);
    await user.click(within(menu).getByRole('menuitem', { name: 'common:buttons.leaveGroup' }));

    expect(await screen.findByRole('alertdialog', { name: 'leave dialog' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog', { name: 'delete dialog' })).toBeNull();
});

test('DSH-021 DSH-025 Edit and Delete open their dialogs; Invite people opens the InviteSheet', async () => {
    const user = userEvent.setup();
    renderDesktop();

    await user.click(
        within(await openMenuByKeyboard(user)).getByRole('menuitem', {
            name: 'group:modal.titleEdit',
        }),
    );
    expect(await screen.findByRole('dialog', { name: 'edit dialog' })).toBeTruthy();

    await user.click(
        within(await openMenuByKeyboard(user)).getByRole('menuitem', {
            name: 'group:removeModal.title',
        }),
    );
    expect(await screen.findByRole('alertdialog', { name: 'delete dialog' })).toBeTruthy();

    await user.click(
        within(await openMenuByKeyboard(user)).getByRole('menuitem', {
            name: 'common:buttons.invitePeople',
        }),
    );
    expect(await screen.findByRole('dialog', { name: INVITE_SHEET })).toBeTruthy();
    expect(invite.onShare).not.toHaveBeenCalled();
});

test('DSH-021 NET-006 offline: Edit, Leave and Delete are disabled and say why; Invite stays', async () => {
    const user = userEvent.setup();
    act(() => {
        onlineManager.setOnline(false);
    });
    renderDesktop();

    const menu = await openMenuByKeyboard(user);
    const item = (name: RegExp) => within(menu).getByRole('menuitem', { name });

    expect(item(/invitePeople/).getAttribute('aria-disabled')).toBeNull();
    for (const name of [/modal\.titleEdit/, /leaveGroup/, /removeModal\.title/]) {
        expect(item(name).getAttribute('aria-disabled')).toBe('true');
        expect(item(name).textContent).toContain('common:outbox.onlineRequired');
    }
});
