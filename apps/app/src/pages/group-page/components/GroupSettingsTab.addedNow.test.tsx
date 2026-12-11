import { Theme } from '@radix-ui/themes';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Group, SelfUser } from 'api/chipin.types';
import { usersKeys } from 'entities/users';
import { useAuthStore } from 'store/authStore';
import { toTestGroup } from 'test/groupFixtures';
import { mountAsUserClient } from 'test/userClient';

import { GroupSettingsTab } from './GroupSettingsTab';

// #1101 board 4 c: the Add people sheet reports whom it added; the sheet itself has its own tests.
const sheetProps = vi.hoisted(() => ({
    onAdded: undefined as ((ids: readonly string[]) => void) | undefined,
}));

vi.mock('./GroupAddPeopleSheet', () => ({
    GroupAddPeopleSheet: ({ onAdded }: { onAdded?: (ids: readonly string[]) => void }) => {
        sheetProps.onAdded = onAdded;
        return null;
    },
}));

vi.mock('./GroupInviteSheet', () => ({ GroupInviteSheet: () => null }));
vi.mock('components/modals/leave-group-alert-dialog', () => ({
    LeaveGroupAlertDialog: () => null,
}));
vi.mock('components/modals/remove-group-alert-dialog', () => ({
    RemoveGroupAlertDialog: () => null,
}));
vi.mock('components/modals/kick-group-member-alert-dialog', () => ({
    KickGroupMemberAlertDialog: () => null,
}));
vi.mock('./GroupSimplifyDebtsRow', () => ({ GroupSimplifyDebtsRow: () => null }));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { count?: number }) =>
            options?.count === undefined ? key : `${key}:${String(options.count)}`,
    }),
}));

const summary = (id: string, displayName: string) => ({
    id,
    email: `${id}@example.com`,
    displayName,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
});

const alice = summary('user-1', 'Alice');
const bob = summary('user-2', 'Bob');
const kim = summary('user-3', 'Kim');

const self: SelfUser = {
    ...alice,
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
};

const group: Group = {
    id: 'group-1',
    name: 'Lisbon trip',
    inviteToken: 'group-invite-token',
    description: null,
    creator: alice,
    members: [alice, bob, kim].map(user => ({ user, balancesByCurrency: {} })),
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
};

beforeEach(() => {
    sheetProps.onAdded = undefined;
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    mountAsUserClient().setQueryData(usersKeys.self(), self);
});

afterEach(() => {
    useAuthStore.setState({ status: 'unknown' });
});

test('GRP-063 the people Add people just added read "Added just now"; the others and "You" do not', () => {
    render(<GroupSettingsTab group={toTestGroup(group)} />, { wrapper: Theme });

    expect(screen.getByText('group:page.settings.membersCount:3')).toBeTruthy();
    expect(screen.getByText('group:page.membersTab.you')).toBeTruthy();
    expect(screen.queryByText('group:page.settings.addedNow')).toBeNull();

    act(() => {
        sheetProps.onAdded?.(['user-3']);
    });

    const added = screen.getAllByText('group:page.settings.addedNow');

    expect(added).toHaveLength(1);
    // Kim is the last row: the line follows her name, so it is hers, not Bob's.
    const line = added[0];

    expect(line).toBeTruthy();
    if (line) {
        expect(
            screen.getByText('Kim').compareDocumentPosition(line) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).not.toBe(0);
    }
});

test('GRP-063 "Added just now" goes after 5 minutes; the timer is cleared on unmount', () => {
    vi.useFakeTimers();
    try {
        const { unmount } = render(<GroupSettingsTab group={toTestGroup(group)} />, {
            wrapper: Theme,
        });

        act(() => {
            sheetProps.onAdded?.(['user-2', 'user-3']);
        });
        expect(screen.getAllByText('group:page.settings.addedNow')).toHaveLength(2);

        act(() => {
            vi.advanceTimersByTime(5 * 60 * 1000 - 1);
        });
        expect(screen.getAllByText('group:page.settings.addedNow')).toHaveLength(2);

        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(screen.queryByText('group:page.settings.addedNow')).toBeNull();

        act(() => {
            sheetProps.onAdded?.(['user-2']);
        });
        expect(vi.getTimerCount()).toBeGreaterThan(0);
        unmount();
        expect(vi.getTimerCount()).toBe(0);
    } finally {
        vi.useRealTimers();
    }
});

test('GRP-063 adding someone again restarts their 5 minutes; the others keep theirs', () => {
    vi.useFakeTimers();
    try {
        render(<GroupSettingsTab group={toTestGroup(group)} />, { wrapper: Theme });

        act(() => {
            sheetProps.onAdded?.(['user-2', 'user-3']);
        });
        act(() => {
            vi.advanceTimersByTime(4 * 60 * 1000);
        });
        // Kim is added again: still one timer each, hers starts over.
        const timers = vi.getTimerCount();

        act(() => {
            sheetProps.onAdded?.(['user-3']);
        });
        expect(vi.getTimerCount()).toBe(timers);

        act(() => {
            vi.advanceTimersByTime(60 * 1000);
        });
        const left = screen.getAllByText('group:page.settings.addedNow');

        expect(left).toHaveLength(1);
        const line = left[0];

        if (line) {
            expect(
                screen.getByText('Kim').compareDocumentPosition(line) &
                    Node.DOCUMENT_POSITION_FOLLOWING,
            ).not.toBe(0);
        }

        act(() => {
            vi.advanceTimersByTime(4 * 60 * 1000);
        });
        expect(screen.queryByText('group:page.settings.addedNow')).toBeNull();
    } finally {
        vi.useRealTimers();
    }
});
