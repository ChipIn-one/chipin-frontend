import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { onlineManager } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { Group as WireGroup, SelfUser } from 'api/chipin.types';
import type { Group } from 'entities/groups';
import type { KnownUser } from 'entities/users';
import { toast } from 'helpers/toast';
import { useAuthStore } from 'store/authStore';
import { groupUser, toTestGroup, wireGroup } from 'test/groupFixtures';
import { seedGroupsList } from 'test/groupsList';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { setupMswServer } from 'test/mswServer';
import { seedSelfUser } from 'test/selfUserSeed';

import { GroupAddPeopleSheet } from './GroupAddPeopleSheet';

import 'i18n/index';

vi.mock('helpers/toast', () => ({
    toast: { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() },
}));

const selfUser = {
    id: 'self',
    email: 'self@example.com',
    displayName: 'Me',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token-self',
    createdAt: 1,
    updatedAt: 1,
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
} satisfies SelfUser;

const server = setupMswServer();

const friend = (id: string, firstName: string): KnownUser => {
    const known = createKnownUser(id);

    return { ...known, user: { ...known.user, firstName, displayName: `${firstName} Example` } };
};

const sam = friend('sam', 'Sam');
const riley = friend('riley', 'Riley');
const noor = friend('noor', 'Noor');
const jordan = friend('jordan', 'Jordan');

const self = { ...groupUser('self', 'Me') };
const memberOf = (known: KnownUser) => ({ user: known.user, balancesByCurrency: {} });

// The group: the user and Jordan are members; Sam, Riley and Noor are friends who are not.
const wire: WireGroup = wireGroup('trip', {
    name: 'Lisbon trip',
    creator: self,
    members: [{ user: self, balancesByCurrency: {} }, memberOf(jordan)],
});

interface HarnessProps {
    group?: Group;
    onInvite?: () => void;
    onAdded?: (userIds: readonly string[]) => void;
}

const Harness = ({
    group = toTestGroup(wire),
    onInvite = () => undefined,
    onAdded,
}: HarnessProps) => {
    const [open, setOpen] = useState(true);

    return (
        <Theme>
            <GroupAddPeopleSheet
                group={group}
                open={open}
                onOpenChange={setOpen}
                onInvite={onInvite}
                onAdded={onAdded}
            />
            <output data-testid="open">{String(open)}</output>
        </Theme>
    );
};

const sheet = () => screen.getByRole('dialog', { name: 'Add to Lisbon trip' });
const cell = (name: string) => within(sheet()).getByRole('button', { name });
const primary = (name: string | RegExp) => within(sheet()).getByRole('button', { name });

interface ToastAction {
    label: unknown;
    onClick: () => void;
}

const isToastAction = (value: unknown): value is ToastAction =>
    typeof value === 'object' &&
    value !== null &&
    'label' in value &&
    'onClick' in value &&
    typeof value.onClick === 'function';

// The friends as `GET /users/known-users` gives them (a reload after a refusal reads them).
const wireFriends = (friends: readonly KnownUser[]) => ({
    friends: friends.map(({ user }) => ({
        user,
        balances: [],
        lastUsedCurrency: null,
        lastSelectedCurrency: null,
    })),
});

/**
 * The add request bodies and the group reads; the add answers with `respond`, a group read with
 * `after`, a friends reload with `reloaded`.
 */
const serveAdd = (
    respond: () => Response | Promise<Response>,
    after: WireGroup = wire,
    reloaded: readonly KnownUser[] = [],
) => {
    const bodies: unknown[] = [];
    const reads: string[] = [];

    server.use(
        http.post('*/groups/:groupId/members', async ({ request }) => {
            bodies.push(await request.json());
            return respond();
        }),
        http.get('*/groups/:groupId/activity-previews', () =>
            HttpResponse.json({ items: [], nextCursor: null }),
        ),
        http.get('*/groups/:groupId', ({ params }) => {
            reads.push(String(params.groupId));
            return HttpResponse.json(after);
        }),
        http.get('*/groups', () => HttpResponse.json({ items: [after], nextCursor: null })),
        http.get('*/users/known-users', () => HttpResponse.json(wireFriends(reloaded))),
    );
    return { bodies, reads };
};

beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    seedSelfUser(selfUser);
    seedGroupsList([]);
});

afterEach(() => {
    onlineManager.setOnline(true);
});

describe('GRP-063 Add people to an existing group', () => {
    test('GRP-063 offers the friends who are not members, says how many are hidden, focuses nothing', () => {
        seedKnownUsers([sam, riley, noor, jordan]);
        render(<Harness />);

        const grid = within(sheet()).getByRole('group', { name: 'Frequent' });

        expect(
            within(grid)
                .getAllByRole('button')
                .map(button => button.getAttribute('aria-label')),
        ).toEqual(['Noor Example', 'Riley Example', 'Sam Example']);
        // Jordan is a member: not offered, counted in the caption.
        expect(within(sheet()).queryByRole('button', { name: 'Jordan Example' })).toBeNull();
        expect(
            within(sheet()).getByText('1 friend already in this group is not shown'),
        ).toBeTruthy();
        expect(primary('Add people')).toHaveProperty('disabled', true);
        expect(within(sheet()).getByRole('button', { name: /Invite with a link/ })).toBeTruthy();
        expect(document.activeElement?.tagName).not.toBe('INPUT');
    });

    test('GRP-063 picks are sent in one request, then the group is read again and the sheet closes', async () => {
        const user = userEvent.setup();
        const after: WireGroup = {
            ...wire,
            members: [...wire.members, memberOf(sam), memberOf(riley)],
        };
        const { bodies, reads } = serveAdd(async () => {
            await delay(50);
            return HttpResponse.json(after);
        }, after);

        const onAdded = vi.fn();

        seedKnownUsers([sam, riley, noor, jordan]);
        render(<Harness onAdded={onAdded} />);

        await user.click(cell('Sam Example'));
        await user.click(cell('Riley Example'));
        expect(cell('Sam Example').getAttribute('aria-pressed')).toBe('true');
        expect(within(sheet()).getByText('2 selected')).toBeTruthy();

        await user.click(primary('Add 2 people'));

        // Submitting: the button says so and the grid is disabled until the answer.
        expect(await within(sheet()).findByRole('button', { name: 'Adding…' })).toBeTruthy();
        expect(cell('Noor Example')).toHaveProperty('disabled', true);

        await waitFor(() => {
            expect(screen.getByTestId('open').textContent).toBe('false');
        });
        expect(bodies).toEqual([{ userIds: ['sam', 'riley'] }]);
        // The canonical group (its members) is read again, not patched from the answer.
        expect(reads).toContain('trip');
        expect(toast.success).toHaveBeenCalledWith('Added Sam Example and Riley Example');
        expect(toast.error).not.toHaveBeenCalled();
        // #1101 board 4 c: the member list marks them "Added just now".
        expect(onAdded).toHaveBeenCalledExactlyOnceWith(['sam', 'riley']);
    });

    test('GRP-063 #1307 the grid cell and the Added toast name a friend by the display name, not the OAuth first name', async () => {
        const user = userEvent.setup();
        const misha: KnownUser = {
            ...sam,
            user: { ...sam.user, displayName: 'Миша', firstName: 'Syllik' },
        };
        const after: WireGroup = { ...wire, members: [...wire.members, memberOf(misha)] };

        serveAdd(() => HttpResponse.json(after), after);
        seedKnownUsers([misha]);
        render(<Harness />);

        expect(within(cell('Миша')).getByText('Миша')).toBeTruthy();
        expect(within(sheet()).queryByText('Syllik')).toBeNull();

        await user.click(cell('Миша'));
        await user.click(primary('Add 1 person'));

        await waitFor(() => {
            expect(toast.success).toHaveBeenCalledWith('Added Миша');
        });
    });

    test('GRP-063 GRP-061 a refused friend leaves the list and is named; the rest stays picked', async () => {
        const user = userEvent.setup();
        // The refusal reloads the friends: Noor is no longer one.
        const { bodies } = serveAdd(
            () =>
                HttpResponse.json(
                    { code: 'GROUP.USER_NOT_CONNECTED', details: { userIds: ['noor'] } },
                    { status: 400 },
                ),
            wire,
            [sam, riley, jordan],
        );

        seedKnownUsers([sam, riley, noor, jordan]);
        render(<Harness />);

        await user.click(cell('Sam Example'));
        await user.click(cell('Noor Example'));
        await user.click(primary('Add 2 people'));

        const banner = await within(sheet()).findByRole('alert');

        expect(banner.textContent).toContain("Noor Example can't be added");
        expect(banner.textContent).toContain('No longer connected — removed from the list.');
        expect(within(sheet()).queryByRole('button', { name: 'Noor Example' })).toBeNull();
        expect(cell('Sam Example').getAttribute('aria-pressed')).toBe('true');
        expect(primary('Add 1 person')).toHaveProperty('disabled', false);
        expect(screen.getByTestId('open').textContent).toBe('true');
        expect(bodies).toEqual([{ userIds: ['sam', 'noor'] }]);
        expect(toast.error).not.toHaveBeenCalled();
    });

    test('GRP-063 a former member is named with the invite link as the way back', async () => {
        const user = userEvent.setup();

        serveAdd(() =>
            HttpResponse.json(
                { code: 'GROUP.FORMER_MEMBER', details: { userIds: 'riley' } },
                { status: 400 },
            ),
        );
        seedKnownUsers([sam, riley]);
        render(<Harness />);

        await user.click(cell('Riley Example'));
        await user.click(primary('Add 1 person'));

        const banner = await within(sheet()).findByRole('alert');

        expect(banner.textContent).toContain("Riley Example can't be added");
        expect(banner.textContent).toContain('they can rejoin with the invite link');
        expect(within(sheet()).queryByRole('button', { name: 'Riley Example' })).toBeNull();
        expect(primary('Add people')).toHaveProperty('disabled', true);
    });

    test.each([
        [
            'another backend refusal',
            () => HttpResponse.json({ code: 'GROUP.NOT_FOUND' }, { status: 404 }),
        ],
        ['a codeless 500', () => HttpResponse.json({}, { status: 500 })],
        ['an unreadable 502', () => new HttpResponse('<html>Bad gateway</html>', { status: 502 })],
    ])(
        'GRP-063 %s shows an error in the sheet, no Retry, and keeps the picks',
        async (_, respond) => {
            const user = userEvent.setup();

            serveAdd(respond);
            seedKnownUsers([sam, riley]);
            render(<Harness />);

            await user.click(cell('Sam Example'));
            await user.click(primary('Add 1 person'));

            expect((await within(sheet()).findByRole('alert')).textContent).toBe(
                "Couldn't add people to this group.",
            );
            expect(cell('Sam Example').getAttribute('aria-pressed')).toBe('true');
            expect(toast.error).not.toHaveBeenCalled();
        },
    );

    test('GRP-063 a network failure keeps the sheet and the picks; Retry sends them again', async () => {
        const user = userEvent.setup();
        let isDown = true;
        const { bodies } = serveAdd(() =>
            isDown ? HttpResponse.error() : HttpResponse.json(wire),
        );

        seedKnownUsers([sam, riley]);
        render(<Harness />);

        await user.click(cell('Riley Example'));
        await user.click(primary('Add 1 person'));

        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledOnce();
        });
        const [message, options] = vi.mocked(toast.error).mock.calls[0] ?? [];

        expect(message).toBe("Couldn't add people. Check the connection.");
        expect(screen.getByTestId('open').textContent).toBe('true');
        expect(cell('Riley Example').getAttribute('aria-pressed')).toBe('true');

        const action = options?.action;

        if (!isToastAction(action)) {
            throw new Error('The network error toast has no Retry');
        }
        expect(action.label).toBe('Retry');
        isDown = false;
        action.onClick();

        await waitFor(() => {
            expect(screen.getByTestId('open').textContent).toBe('false');
        });
        expect(bodies).toEqual([{ userIds: ['riley'] }, { userIds: ['riley'] }]);
    });

    test('GRP-063 the only friend left refused as a former member: no more friends to add, not "no friends"', async () => {
        const user = userEvent.setup();

        serveAdd(
            () =>
                HttpResponse.json(
                    { code: 'GROUP.FORMER_MEMBER', details: { userIds: ['riley'] } },
                    { status: 400 },
                ),
            wire,
            [riley],
        );
        // Riley is the only friend: no friend is a member, so nothing counts as hidden.
        seedKnownUsers([riley]);
        render(<Harness />);

        await user.click(cell('Riley Example'));
        await user.click(primary('Add 1 person'));

        expect(await within(sheet()).findByText('No more friends to add')).toBeTruthy();
        expect(within(sheet()).getByText('Invite others with a link.')).toBeTruthy();
        expect(within(sheet()).queryByText('No friends on ChipIn yet')).toBeNull();
        expect(within(sheet()).getByRole('alert').textContent).toContain(
            "Riley Example can't be added",
        );
        expect(primary('Invite with a link')).toBeTruthy();
    });

    test('NET-006 GRP-063 offline: the add action is disabled with the hint; back online it is enabled', async () => {
        const user = userEvent.setup();

        seedKnownUsers([sam, riley]);
        render(<Harness />);
        await user.click(cell('Sam Example'));

        act(() => {
            onlineManager.setOnline(false);
        });
        const blocked = primary('Add 1 person');
        const wrapper = blocked.closest('[data-online-only="group.addMembers"]');

        expect(blocked).toHaveProperty('disabled', true);
        expect(blocked.getAttribute('aria-disabled')).toBe('true');
        expect(wrapper).not.toBeNull();
        expect(
            document.getElementById(wrapper?.getAttribute('aria-describedby') ?? '')?.textContent,
        ).toBe('An internet connection is required');

        act(() => {
            onlineManager.setOnline(true);
        });
        expect(primary('Add 1 person')).toHaveProperty('disabled', false);
        expect(primary('Add 1 person').closest('[data-online-only]')).toBeNull();
        expect(within(sheet()).queryByText('An internet connection is required')).toBeNull();
    });

    test('GRP-063 the Retry toast is dismissed on the next send and on close; one send at a time', async () => {
        const user = userEvent.setup();
        const { bodies } = serveAdd(async () => {
            await delay(50);
            return HttpResponse.error();
        });

        vi.mocked(toast.error).mockReturnValue('retry-toast');
        seedKnownUsers([sam, riley]);
        render(<Harness />);

        await user.click(cell('Riley Example'));
        await user.click(primary('Add 1 person'));
        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledOnce();
        });
        const action = vi.mocked(toast.error).mock.calls[0]?.[1]?.action;

        if (!isToastAction(action)) {
            throw new Error('The network error toast has no Retry');
        }
        // A second Retry while the first is pending sends nothing; the old toast is dismissed.
        act(() => {
            action.onClick();
            action.onClick();
        });
        expect(toast.dismiss).toHaveBeenCalledWith('retry-toast');
        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledTimes(2);
        });
        expect(bodies).toEqual([{ userIds: ['riley'] }, { userIds: ['riley'] }]);

        vi.mocked(toast.dismiss).mockClear();
        await user.keyboard('{Escape}');
        expect(screen.getByTestId('open').textContent).toBe('false');
        expect(toast.dismiss).toHaveBeenCalledWith('retry-toast');
    });

    test('GRP-063 with every friend a member the invite link is the action', async () => {
        const user = userEvent.setup();
        const onInvite = vi.fn();
        const everyone = toTestGroup({
            ...wire,
            members: [...wire.members, memberOf(sam)],
        });

        seedKnownUsers([sam, jordan]);
        render(<Harness group={everyone} onInvite={onInvite} />);

        expect(within(sheet()).getByText('All your friends are here')).toBeTruthy();
        expect(within(sheet()).getByText('Invite others with a link.')).toBeTruthy();
        expect(within(sheet()).queryByRole('group', { name: 'Frequent' })).toBeNull();

        await user.click(primary('Invite with a link'));

        await waitFor(() => {
            expect(onInvite).toHaveBeenCalledOnce();
        });
        expect(screen.getByTestId('open').textContent).toBe('false');
    });

    test('GRP-063 Invite with a link closes the sheet, then opens the invite', async () => {
        const user = userEvent.setup();
        const onInvite = vi.fn();

        seedKnownUsers([sam]);
        render(<Harness onInvite={onInvite} />);

        await user.click(within(sheet()).getByRole('button', { name: /Invite with a link/ }));

        await waitFor(() => {
            expect(onInvite).toHaveBeenCalledOnce();
        });
        expect(screen.queryByRole('dialog', { name: 'Add to Lisbon trip' })).toBeNull();
    });

    test('GRP-063 while the friends load: a skeleton grid and no add', () => {
        server.use(
            http.get('*/users/known-users', async () => {
                await delay('infinite');
                return HttpResponse.json({ friends: [] });
            }),
        );
        render(<Harness />);

        expect(within(sheet()).getByLabelText('Loading friends')).toBeTruthy();
        expect(primary('Add people')).toHaveProperty('disabled', true);
    });
});
