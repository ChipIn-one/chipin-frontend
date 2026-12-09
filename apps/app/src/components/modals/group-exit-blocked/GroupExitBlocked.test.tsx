import { Theme } from '@radix-ui/themes';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import type { Group } from 'entities/groups';
import { usersKeys } from 'entities/users';
import { toast } from 'helpers/toast';
import { useAuthStore } from 'store/authStore';
import { groupMember, groupUser, testGroup } from 'test/groupFixtures';
import { createKnownUser } from 'test/knownUsers';
import { setupMswServer } from 'test/mswServer';
import { mountAsUserClient } from 'test/userClient';

import { KickGroupMemberAlertDialog } from '../kick-group-member-alert-dialog';
import { LeaveGroupAlertDialog } from '../leave-group-alert-dialog';
import { RemoveGroupAlertDialog } from '../remove-group-alert-dialog';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { count?: number }) =>
            options?.count === undefined ? key : `${key}:${String(options.count)}`,
    }),
}));

vi.mock('helpers/toast', () => ({
    toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const UNSETTLED = 'GROUP.UNSETTLED_DEBTS_WITH_NON_KNOWN_USERS';

const self = groupUser('user-1', 'Alex');
const sam = groupUser('sam', 'Sam');
const jordan = groupUser('jordan', 'Jordan');
const riley = groupUser('riley', 'Riley');

const selfUser = {
    ...self,
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token-user',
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
} satisfies SelfUser;

// A member, not the owner: leaving needs no new owner.
const groupWith = (members: Group['members']): Group => ({
    ...testGroup('group-1', { creator: riley, role: 'MEMBER' }),
    members,
});

const server = setupMswServer();

const renderOpen = (ui: ReactElement) =>
    render(
        <Theme>
            <MemoryRouter>{ui}</MemoryRouter>
        </Theme>,
    );

const dialog = () => screen.getByRole('alertdialog');
const actionButton = (name: string) => within(dialog()).getByRole('button', { name });

beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    const client = mountAsUserClient();

    client.setQueryData(usersKeys.self(), selfUser);
    // Jordan is a known user; Sam and Riley are not.
    client.setQueryData(usersKeys.known(), [createKnownUser('jordan')]);
    server.use(
        http.get('*/groups', () => HttpResponse.json({ items: [], nextCursor: null })),
        http.get('*/groups/:groupId', () => new HttpResponse(null, { status: 503 })),
        http.get('*/users/known-users', () => new HttpResponse(null, { status: 503 })),
    );
});

afterEach(() => {
    useAuthStore.setState({ status: 'unknown' });
});

describe('Leave', () => {
    const blockedGroup = groupWith([
        groupMember(self),
        groupMember(sam, { EUR: -25 }),
        groupMember(jordan, { USD: 10 }),
        groupMember(riley, { USD: 40 }),
    ]);

    test('BAL-036 blocked: lists the members who are not known users and disables Leave', () => {
        renderOpen(<LeaveGroupAlertDialog group={blockedGroup} isOpened onOpenChange={vi.fn()} />);

        expect(within(dialog()).getByText('group:exitBlocked.leaveTitle')).toBeTruthy();
        expect(actionButton('common:buttons.leaveGroup')).toHaveProperty('disabled', true);
        expect(within(dialog()).getByText('Sam')).toBeTruthy();
        expect(within(dialog()).getByText('Riley')).toBeTruthy();
        // A known user does not block (their debt moves to the friends balance).
        expect(within(dialog()).queryByText('Jordan')).toBeNull();
        expect(within(dialog()).getAllByRole('button', { name: /buttons\.settleUp/ })).toHaveLength(
            2,
        );
        expect(within(dialog()).getByText('exitBlocked.left:2')).toBeTruthy();
        expect(actionButton('common:buttons.close')).toBeTruthy();
    });

    test('BAL-036 partly settled, then not blocked: Leave turns on without reopening', async () => {
        const { rerender } = renderOpen(
            <LeaveGroupAlertDialog group={blockedGroup} isOpened onOpenChange={vi.fn()} />,
        );
        const rerenderWith = (group: Group) =>
            rerender(
                <Theme>
                    <MemoryRouter>
                        <LeaveGroupAlertDialog group={group} isOpened onOpenChange={vi.fn()} />
                    </MemoryRouter>
                </Theme>,
            );

        // Settled with Sam: the row stays, marked settled; Riley still blocks.
        rerenderWith(
            groupWith([
                groupMember(self),
                groupMember(sam),
                groupMember(jordan, { USD: 10 }),
                groupMember(riley, { USD: 40 }),
            ]),
        );
        expect(within(dialog()).getByText('Sam')).toBeTruthy();
        expect(within(dialog()).getByText('group:page.balances.settledBadge')).toBeTruthy();
        expect(within(dialog()).getByText('exitBlocked.left:1')).toBeTruthy();
        expect(actionButton('common:buttons.leaveGroup')).toHaveProperty('disabled', true);

        rerenderWith(
            groupWith([
                groupMember(self),
                groupMember(sam),
                groupMember(jordan, { USD: 10 }),
                groupMember(riley),
            ]),
        );
        await waitFor(() =>
            expect(actionButton('common:buttons.leaveGroup')).toHaveProperty('disabled', false),
        );
        expect(within(dialog()).getByText('exitBlocked.allSettled.leave')).toBeTruthy();
    });

    test('BAL-036 not blocked: debts only with known users keep Leave as before', () => {
        renderOpen(
            <LeaveGroupAlertDialog
                group={groupWith([groupMember(self), groupMember(jordan, { USD: 10 })])}
                isOpened
                onOpenChange={vi.fn()}
            />,
        );

        expect(within(dialog()).getByText('group:leaveModal.confirm')).toBeTruthy();
        expect(actionButton('common:buttons.leaveGroup')).toHaveProperty('disabled', false);
    });

    test('BAL-037 a 409 shows the same blocked list from the error, without a toast', async () => {
        const user = userEvent.setup();

        server.use(
            http.post('*/groups/:groupId/leave', () =>
                HttpResponse.json(
                    {
                        code: UNSETTLED,
                        blockingDebts: [
                            { debtorId: 'user-1', creditorId: 'sam', amount: 15, currency: 'USD' },
                        ],
                    },
                    { status: 409 },
                ),
            ),
        );
        // The shown balances are older than the server's: nothing blocks up front.
        renderOpen(
            <LeaveGroupAlertDialog
                group={groupWith([groupMember(self), groupMember(sam)])}
                isOpened
                onOpenChange={vi.fn()}
            />,
        );

        await user.click(actionButton('common:buttons.leaveGroup'));

        expect(await within(dialog()).findByText('exitBlocked.changed')).toBeTruthy();
        expect(within(dialog()).getByText('Sam')).toBeTruthy();
        expect(within(dialog()).getByText('exitBlocked.left:1')).toBeTruthy();
        expect(actionButton('common:buttons.leaveGroup')).toHaveProperty('disabled', true);
        expect(toast.error).not.toHaveBeenCalled();
    });

    test('BAL-037 an unreadable 409 falls back to the generic error toast', async () => {
        const user = userEvent.setup();

        server.use(
            http.post('*/groups/:groupId/leave', () =>
                HttpResponse.json({ code: UNSETTLED }, { status: 409 }),
            ),
        );
        renderOpen(
            <LeaveGroupAlertDialog
                group={groupWith([groupMember(self), groupMember(sam)])}
                isOpened
                onOpenChange={vi.fn()}
            />,
        );

        await user.click(actionButton('common:buttons.leaveGroup'));

        await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
        expect(within(dialog()).queryByText('exitBlocked.changed')).toBeNull();
    });
});

describe('Kick', () => {
    test("BAL-036 blocked by the kicked member's debt with the owner who is not their known user", () => {
        const group = groupWith([groupMember(self), groupMember(sam, { USD: 40 })]);

        renderOpen(
            <KickGroupMemberAlertDialog
                group={group}
                member={sam}
                isOpened
                onOpenChange={vi.fn()}
            />,
        );

        expect(within(dialog()).getByText('group:exitBlocked.kickTitle')).toBeTruthy();
        expect(actionButton('common:buttons.kickMember')).toHaveProperty('disabled', true);
        expect(within(dialog()).getByText('exitBlocked.left:1')).toBeTruthy();
    });

    test("BAL-036 not blocked by the owner's debts with other members", () => {
        const group = groupWith([
            groupMember(self),
            groupMember(sam),
            groupMember(riley, { USD: 40 }),
        ]);

        renderOpen(
            <KickGroupMemberAlertDialog
                group={group}
                member={sam}
                isOpened
                onOpenChange={vi.fn()}
            />,
        );

        expect(actionButton('common:buttons.kickMember')).toHaveProperty('disabled', false);
    });
});

describe('Delete group', () => {
    test('BAL-037 a 409 lists a pair of two other members read-only', async () => {
        const user = userEvent.setup();

        server.use(
            http.delete('*/groups/:groupId', () =>
                HttpResponse.json(
                    {
                        code: UNSETTLED,
                        blockingDebts: [
                            { debtorId: 'sam', creditorId: 'riley', amount: 15, currency: 'EUR' },
                        ],
                    },
                    { status: 409 },
                ),
            ),
        );
        renderOpen(
            <RemoveGroupAlertDialog
                group={groupWith([groupMember(self), groupMember(sam), groupMember(riley)])}
                isOpened
                onOpenChange={vi.fn()}
            />,
        );

        await user.click(actionButton('common:buttons.delete'));

        expect(await within(dialog()).findByText('exitBlocked.pair')).toBeTruthy();
        expect(within(dialog()).getByText('exitBlocked.onlyThey')).toBeTruthy();
        expect(within(dialog()).queryByRole('button', { name: /buttons\.settleUp/ })).toBeNull();
        expect(actionButton('common:buttons.delete')).toHaveProperty('disabled', true);
        expect(toast.error).not.toHaveBeenCalled();
    });

    test("BAL-036 blocked up front by the owner's own debt with a member who is not a known user", () => {
        renderOpen(
            <RemoveGroupAlertDialog
                group={groupWith([groupMember(self), groupMember(sam, { USD: -3 })])}
                isOpened
                onOpenChange={vi.fn()}
            />,
        );

        expect(within(dialog()).getByText('group:exitBlocked.deleteTitle')).toBeTruthy();
        expect(actionButton('common:buttons.delete')).toHaveProperty('disabled', true);
    });
});
