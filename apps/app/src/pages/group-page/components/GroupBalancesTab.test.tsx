import { render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import type { Group } from 'entities/groups';
import { getOrThrow } from 'test/getOrThrow';
import { groupBalances } from 'test/groupFixtures';
import { seedSelfUser } from 'test/selfUserSeed';

import { GroupBalancesTab } from './GroupBalancesTab';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const currentUser = {
    id: 'user-1',
    email: 'alice@example.com',
    displayName: 'Alice',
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
    createdAt: 1,
    updatedAt: 1,
} satisfies SelfUser;

const groupUser = {
    id: currentUser.id,
    email: currentUser.email,
    displayName: currentUser.displayName,
    picture: currentUser.picture,
    createdAt: currentUser.createdAt,
    updatedAt: currentUser.updatedAt,
};

const group: Group = {
    id: 'group-1',
    name: 'Weekend Trip',
    inviteToken: 'invite-token',
    description: null,
    creator: groupUser,
    members: [
        { user: groupUser, balancesByCurrency: {} },
        {
            user: {
                ...groupUser,
                id: 'user-2',
                displayName: 'Alex',
                firstName: 'Alex',
            },
            balancesByCurrency: groupBalances({ USD: -20, EUR: 15, BZD: 0 }),
        },
        {
            user: {
                ...groupUser,
                id: 'user-3',
                displayName: 'Bob',
                firstName: 'Bob',
            },
            balancesByCurrency: {},
        },
    ],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: 'https://cdn.example.com/group.webp',
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: {
        items: [],
        nextCursor: null,
    },
};

beforeEach(() => {
    seedSelfUser(currentUser);
});

test('DSH-019 DSH-022 a one-member group with a history keeps the inline no-members line', () => {
    render(
        <GroupBalancesTab
            group={{
                ...group,
                members: [getOrThrow(group.members, 0)],
                lastUsedCurrency: 'USD',
            }}
        />,
    );

    expect(screen.getByText('group:page.balances.empty')).toBeTruthy();
});

test('BAL-023: shows member debts by direction and a Settled badge when there are none', () => {
    render(<GroupBalancesTab group={group} />);

    expect(screen.getByText('balances.youOwe')).toBeTruthy();
    expect(screen.getByText('balances.youAreOwed')).toBeTruthy();
    expect(screen.getByText('balances.settledUp')).toBeTruthy();
    expect(
        screen.getAllByText((_, element) => element?.textContent === '20 USD').length,
    ).toBeGreaterThan(0);
    expect(
        screen.getAllByText((_, element) => element?.textContent === '15 EUR').length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('BZD')).toBeNull();
    expect(screen.getByRole('button', { name: 'common:buttons.settleUp' })).toHaveProperty(
        'disabled',
        false,
    );
    expect(screen.getAllByRole('button', { name: 'common:buttons.settleUp' })).toHaveLength(1);
    expect(screen.getByText('group:page.balances.settledBadge')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /settled/i })).toBeNull();
});
