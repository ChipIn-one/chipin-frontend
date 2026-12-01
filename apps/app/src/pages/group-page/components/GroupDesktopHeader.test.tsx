// #1015 Flow-Group-Desktop: the group page header from `sm`.
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { toTestGroup } from 'test/groupFixtures';

import { GroupDesktopHeader } from './GroupDesktopHeader';

const invite = vi.hoisted(() => ({ onShare: vi.fn(() => Promise.resolve()) }));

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

test('back, the title-1 heading with members, Settle up, Add expense primary, invite and edit', async () => {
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

    within(header).getByRole('button', { name: 'common:buttons.invitePeople' }).click();
    expect(invite.onShare).toHaveBeenCalledOnce();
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
