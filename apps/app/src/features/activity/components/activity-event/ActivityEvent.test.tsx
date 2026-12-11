import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
// The group-updated row is a react-router-dom `Link` (the other cards are mocked here).
import { MemoryRouter as DomMemoryRouter } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';
import type { ActivityAction } from 'constants/activity';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { GroupActivityDetails, GroupActivityEvent } from 'entities/activity';
import { legacyActivityEvent } from 'entities/balance';
import type { SelfUser } from 'entities/users';
import type { Money } from 'shared/money';
import { moneyInputText } from 'shared/money';
import { useAuthStore } from 'store/authStore';
import { seedSelfUser } from 'test/selfUserSeed';

import { ActivityEvent } from './ActivityEvent';

vi.mock('basics', () => ({
    RelativeTime: () => <time />,
    Amount: ({ money }: { money: Money }) => (
        <span>
            {moneyInputText(money)} {money.currency}
        </span>
    ),
    LedgerScopeBadge: ({ groupName }: { groupName: string | null }) => <span>{groupName}</span>,
}));

vi.mock('basics/avatar', () => ({
    Avatar: () => <span />,
}));

// The key itself; the added members' names follow it, so the test sees how they are joined
// (`event.namesAnd` joins the last name with "and").
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { members?: string; rest?: string; last?: string }) => {
            if (options?.rest !== undefined && options.last !== undefined) {
                return `${options.rest} and ${options.last}`;
            }
            return options?.members ? `${key}: ${options.members}` : key;
        },
    }),
}));

// The event cards render the whole card as the link when they get `to` (#1012 Card).
vi.mock('../event-expense', () => ({
    EventExpense: ({ to }: { to?: string }) =>
        to ? <a href={to} data-testid="expense-event" /> : <article data-testid="expense-event" />,
}));

vi.mock('../event-settlement', () => ({
    EventSettlement: ({ to }: { to?: string }) =>
        to ? (
            <a href={to} data-testid="settlement-event" />
        ) : (
            <article data-testid="settlement-event" />
        ),
}));

const baseEvent = {
    id: 'activity-id',
    seq: 748,
    actorUserId: 'actor-id',
    actorSnapshot: {
        displayName: 'Alex',
        picture: null,
    },
    subjectId: 'subject-id',
    groupId: null,
    createdAt: 1785328628,
    parentActivityId: null,
};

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

afterEach(() => {
    useAuthStore.setState({ status: 'unknown' });
});

const transferMetadata = {
    type: 'expense_transfer' as const,
    groupId: 'group-id',
    groupName: 'Trip',
    transferredUserId: 'transferred-user-id',
    actorUserId: 'actor-id',
    reason: 'KICK' as const,
    transfers: [
        {
            debtorId: 'debtor-id',
            creditorId: 'creditor-id',
            amount: 62,
            currency: 'AMD',
            groupSettlementEntryId: 'settlement-entry-id',
            directExpenseEntryId: 'expense-entry-id',
        },
    ],
};

const expenseCreatedEvent = {
    ...baseEvent,
    domain: 'LEDGER',
    action: ACTIVITY_ACTIONS.EXPENSE_CREATED,
    subjectType: 'expense',
    metadata: {
        type: 'expense',
        entryId: 'expense-id',
        groupId: null,
        groupName: null,
        description: 'Dinner',
        amount: 30,
        currency: 'USD',
        payerId: 'payer-id',
        payerDisplayName: 'Alex',
        shares: [],
    },
} satisfies AppEvent;

const expenseUpdatedEvent = {
    ...expenseCreatedEvent,
    id: 'updated-expense-id',
    action: ACTIVITY_ACTIONS.EXPENSE_UPDATED,
    parentActivityId: expenseCreatedEvent.id,
} satisfies AppEvent;

const settlementMetadata = {
    type: 'settlement' as const,
    entryId: 'settlement-id',
    groupId: null,
    groupName: null,
    amount: 30,
    currency: 'USD',
    actorUserId: 'actor-id',
    payerId: 'payer-id',
    fromDisplayName: 'Ilya Govor',
    toDisplayName: 'Huek',
    fieldDiffs: [],
};

test('makes supported events navigable by default', () => {
    render(
        <MemoryRouter>
            <ActivityEvent event={legacyActivityEvent(expenseCreatedEvent)} />
        </MemoryRouter>,
    );

    expect(screen.getByRole('link').getAttribute('href')).toBe('/activity/activity-id');
});

test('renders supported events without a link when navigation is disabled', () => {
    render(
        <MemoryRouter>
            <ActivityEvent event={legacyActivityEvent(expenseCreatedEvent)} isNavigable={false} />
        </MemoryRouter>,
    );

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByTestId('expense-event')).toBeTruthy();
});

test('ACT-005 renders an updated expense and links it to its parent activity', () => {
    render(
        <MemoryRouter>
            <ActivityEvent event={legacyActivityEvent(expenseUpdatedEvent)} />
        </MemoryRouter>,
    );

    expect(screen.getByRole('link').getAttribute('href')).toBe(
        `/activity/${expenseCreatedEvent.id}`,
    );
    expect(screen.getByTestId('expense-event')).toBeTruthy();
});

test.each([
    {
        action: ACTIVITY_ACTIONS.SETTLEMENT_CREATED,
        isNavigable: true,
    },
    {
        action: ACTIVITY_ACTIONS.SETTLEMENT_REVERSED,
        isNavigable: false,
    },
])('renders $action with expected navigation', ({ action, isNavigable }) => {
    const event = {
        ...baseEvent,
        domain: 'LEDGER',
        action,
        subjectType: 'settlement',
        metadata: settlementMetadata,
    } satisfies AppEvent;

    render(
        <MemoryRouter>
            <ActivityEvent event={legacyActivityEvent(event)} />
        </MemoryRouter>,
    );

    expect(Boolean(screen.queryByRole('link'))).toBe(isNavigable);
    expect(screen.getByTestId('settlement-event')).toBeTruthy();
});

test.each([
    {
        action: ACTIVITY_ACTIONS.EXPENSE_TRANSFERRED_FROM,
        expectedTitle: 'event.expenseTransferredFromTitle',
    },
    {
        action: ACTIVITY_ACTIONS.EXPENSE_TRANSFERRED_TO,
        expectedTitle: 'event.expenseTransferredToTitle',
    },
])('renders $action activity', ({ action, expectedTitle }) => {
    const event = {
        ...baseEvent,
        domain: 'LEDGER',
        action,
        subjectType: 'group_debt_transfer',
        metadata: transferMetadata,
    } satisfies AppEvent;

    render(<ActivityEvent event={legacyActivityEvent(event)} />);

    expect(screen.getByText(expectedTitle)).toBeTruthy();
    expect(screen.getByText('event.expenseTransferKickDescription')).toBeTruthy();
    expect(screen.getByText('event.expenseTransferCount')).toBeTruthy();
});

test('explains that balances moved because a member left the group', () => {
    const event = {
        ...baseEvent,
        domain: 'LEDGER',
        action: ACTIVITY_ACTIONS.EXPENSE_TRANSFERRED_FROM,
        subjectType: 'group_debt_transfer',
        metadata: {
            ...transferMetadata,
            reason: 'LEAVE',
        },
    } satisfies AppEvent;

    render(<ActivityEvent event={legacyActivityEvent(event)} />);

    expect(screen.getByText('event.expenseTransferLeaveDescription')).toBeTruthy();
});

test('renders member kicked activity', () => {
    const event = {
        ...baseEvent,
        domain: 'GROUP',
        action: ACTIVITY_ACTIONS.MEMBER_KICKED,
        subjectType: 'group',
        groupId: 'group-id',
        metadata: {
            type: 'group',
            groupId: 'group-id',
            groupName: 'Trip',
            targetUserDisplayName: 'Denis',
        },
    } satisfies AppEvent;

    render(<ActivityEvent event={legacyActivityEvent(event)} />);

    expect(screen.getByText('event.memberKickedDescription')).toBeTruthy();
});

type GroupAction = Extract<AppEvent, { domain: 'GROUP' }>['action'];
type SettlementAction = Extract<AppEvent, { subjectType: 'settlement' }>['action'];

const settlementEvent = (action: SettlementAction) =>
    ({
        ...baseEvent,
        domain: 'LEDGER',
        action,
        subjectType: 'settlement',
        metadata: settlementMetadata,
    }) satisfies AppEvent;

const groupEvent = (
    action: GroupAction,
    targetUsers: { userId: string; displayName: string }[] = [],
) =>
    ({
        ...baseEvent,
        domain: 'GROUP',
        action,
        subjectType: 'group',
        groupId: 'group-id',
        metadata: { type: 'group', groupId: 'group-id', groupName: 'Trip', targetUsers },
    }) satisfies AppEvent;

const recurringEvent = (
    action:
        | typeof ACTIVITY_ACTIONS.RECURRING_EXPENSE_CREATED
        | typeof ACTIVITY_ACTIONS.RECURRING_EXPENSE_UPDATED
        | typeof ACTIVITY_ACTIONS.RECURRING_EXPENSE_STOPPED,
    description: string | null = 'Netflix',
) =>
    ({
        ...baseEvent,
        domain: 'LEDGER',
        action,
        subjectType: 'recurring_expense',
        groupId: 'group-id',
        metadata: {
            type: 'recurring_expense',
            recurringExpenseId: 'recurring-id',
            groupId: 'group-id',
            groupName: 'Trip',
            description,
            amount: 15,
            currency: 'EUR',
            frequency: 'MONTHLY',
            payerId: 'payer-id',
            payerDisplayName: 'Alex',
        },
    }) satisfies AppEvent;

test.each([
    [ACTIVITY_ACTIONS.GROUP_DEACTIVATED, 'event.groupDeactivatedDescription'],
    [ACTIVITY_ACTIONS.OWNERSHIP_TRANSFERRED, 'event.ownershipTransferredDescription'],
    [ACTIVITY_ACTIONS.MEMBERS_ADDED, 'event.membersAddedUnnamedDescription'],
] as const)('ACT-040 renders %s as a readable row', (action, text) => {
    render(<ActivityEvent event={legacyActivityEvent(groupEvent(action))} />);

    expect(screen.getByText(text)).toBeTruthy();
});

test('ACT-040 renders MEMBERS_ADDED with the added members joined with "and", the group on the meta line', () => {
    const event = groupEvent(ACTIVITY_ACTIONS.MEMBERS_ADDED, [
        { userId: 'u2', displayName: 'Bob' },
        { userId: 'u3', displayName: 'Cid' },
        { userId: 'u4', displayName: 'Dan' },
    ]);

    render(<ActivityEvent event={legacyActivityEvent(event)} />);

    expect(screen.getByText('event.membersAddedDescription: Bob, Cid and Dan')).toBeTruthy();
    // #1101 board 4 b: "Trip · <time>" under the sentence.
    expect(screen.getByText(/^Trip ·/)).toBeTruthy();
});

test('ACT-040 MEMBERS_ADDED by the signed-in user reads "You added …"', () => {
    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    seedSelfUser({ ...selfUser, id: baseEvent.actorUserId });
    const event = groupEvent(ACTIVITY_ACTIONS.MEMBERS_ADDED, [
        { userId: 'u2', displayName: 'Jordan' },
        { userId: 'u3', displayName: 'Sam' },
    ]);

    render(<ActivityEvent event={legacyActivityEvent(event)} />);

    expect(screen.getByText('event.membersAddedByYouDescription: Jordan and Sam')).toBeTruthy();
    expect(screen.queryByText(/event\.membersAddedDescription/)).toBeNull();
});

test('ACT-040 renders SETTLEMENT_UPDATED as a settlement linked to its creation activity', () => {
    const event = {
        ...baseEvent,
        id: 'updated-settlement-id',
        domain: 'LEDGER',
        action: ACTIVITY_ACTIONS.SETTLEMENT_UPDATED,
        subjectType: 'settlement',
        parentActivityId: 'settlement-activity-id',
        metadata: settlementMetadata,
    } satisfies AppEvent;

    render(
        <MemoryRouter>
            <ActivityEvent event={legacyActivityEvent(event)} />
        </MemoryRouter>,
    );

    expect(screen.getByTestId('settlement-event').getAttribute('href')).toBe(
        '/activity/settlement-activity-id',
    );
});

test.each([
    [ACTIVITY_ACTIONS.RECURRING_EXPENSE_CREATED, 'event.recurringExpenseCreatedDescription'],
    [ACTIVITY_ACTIONS.RECURRING_EXPENSE_UPDATED, 'event.recurringExpenseUpdatedDescription'],
    [ACTIVITY_ACTIONS.RECURRING_EXPENSE_STOPPED, 'event.recurringExpenseStoppedDescription'],
] as const)(
    'ACT-040 renders %s with its title, amount and action, not as a link',
    (action, text) => {
        render(
            <MemoryRouter>
                <ActivityEvent event={legacyActivityEvent(recurringEvent(action))} />
            </MemoryRouter>,
        );

        expect(screen.getByText('Netflix')).toBeTruthy();
        expect(screen.getByText('15 EUR')).toBeTruthy();
        expect(screen.getByText(text)).toBeTruthy();
        expect(screen.queryByRole('link')).toBeNull();
    },
);

test('ACT-040 a recurring expense without a description gets the generic title', () => {
    const event = recurringEvent(ACTIVITY_ACTIONS.RECURRING_EXPENSE_CREATED, null);

    render(
        <MemoryRouter>
            <ActivityEvent event={legacyActivityEvent(event)} />
        </MemoryRouter>,
    );

    expect(screen.getByText('event.recurringExpenseTitle')).toBeTruthy();
});

// One event with valid details for every action the app knows.
const EVENT_BY_ACTION = {
    EXPENSE_CREATED: expenseCreatedEvent,
    EXPENSE_UPDATED: expenseUpdatedEvent,
    EXPENSE_REVERSED: { ...expenseCreatedEvent, action: ACTIVITY_ACTIONS.EXPENSE_REVERSED },
    EXPENSE_TRANSFERRED_FROM: {
        ...baseEvent,
        domain: 'LEDGER',
        action: ACTIVITY_ACTIONS.EXPENSE_TRANSFERRED_FROM,
        subjectType: 'group_debt_transfer',
        metadata: transferMetadata,
    },
    EXPENSE_TRANSFERRED_TO: {
        ...baseEvent,
        domain: 'LEDGER',
        action: ACTIVITY_ACTIONS.EXPENSE_TRANSFERRED_TO,
        subjectType: 'group_debt_transfer',
        metadata: transferMetadata,
    },
    SETTLEMENT_CREATED: settlementEvent(ACTIVITY_ACTIONS.SETTLEMENT_CREATED),
    SETTLEMENT_UPDATED: settlementEvent(ACTIVITY_ACTIONS.SETTLEMENT_UPDATED),
    SETTLEMENT_REVERSED: settlementEvent(ACTIVITY_ACTIONS.SETTLEMENT_REVERSED),
    GROUP_CREATED: groupEvent(ACTIVITY_ACTIONS.GROUP_CREATED),
    GROUP_UPDATED: groupEvent(ACTIVITY_ACTIONS.GROUP_UPDATED),
    GROUP_DELETED: groupEvent(ACTIVITY_ACTIONS.GROUP_DELETED),
    GROUP_DEACTIVATED: groupEvent(ACTIVITY_ACTIONS.GROUP_DEACTIVATED),
    OWNERSHIP_TRANSFERRED: groupEvent(ACTIVITY_ACTIONS.OWNERSHIP_TRANSFERRED),
    MEMBER_JOINED: groupEvent(ACTIVITY_ACTIONS.MEMBER_JOINED),
    MEMBER_KICKED: groupEvent(ACTIVITY_ACTIONS.MEMBER_KICKED),
    MEMBER_LEFT: groupEvent(ACTIVITY_ACTIONS.MEMBER_LEFT),
    MEMBERS_ADDED: groupEvent(ACTIVITY_ACTIONS.MEMBERS_ADDED),
    RECURRING_EXPENSE_CREATED: recurringEvent(ACTIVITY_ACTIONS.RECURRING_EXPENSE_CREATED),
    RECURRING_EXPENSE_UPDATED: recurringEvent(ACTIVITY_ACTIONS.RECURRING_EXPENSE_UPDATED),
    RECURRING_EXPENSE_STOPPED: recurringEvent(ACTIVITY_ACTIONS.RECURRING_EXPENSE_STOPPED),
} satisfies Record<ActivityAction, AppEvent>;

// `ACTIVITY_ACTIONS` equals the contract enum: checked with the mapper (toActivityItem.test.ts).
test.each(Object.values(ACTIVITY_ACTIONS))(
    'ACT-040 renders %s with valid details as its own row, not the fallback',
    action => {
        const event = legacyActivityEvent(EVENT_BY_ACTION[action]);

        render(
            <MemoryRouter>
                <ActivityEvent event={event} />
            </MemoryRouter>,
        );

        expect(event.metadata).not.toBeNull();
        expect(screen.queryByText('event.unknownEventDescription')).toBeNull();
        expect(screen.queryByText('event.unknownGroupEventDescription')).toBeNull();
    },
);

const groupUpdatedEvent = (changes?: GroupActivityDetails['changes']): GroupActivityEvent => ({
    id: 'group-updated-id',
    seq: 900,
    domain: 'GROUP',
    action: 'GROUP_UPDATED',
    actorUserId: 'actor-id',
    actorSnapshot: { displayName: 'Maria', picture: null },
    subjectType: 'group',
    subjectId: 'group-id',
    groupId: 'group-id',
    createdAt: 1_700_000_000,
    parentActivityId: null,
    metadata: {
        type: 'group',
        groupId: 'group-id',
        groupName: 'Lisbon 2027',
        ...(changes && { changes }),
    },
});

test('ACT-042 links GROUP_UPDATED with a shown change to its own event screen', () => {
    render(
        <DomMemoryRouter>
            <ActivityEvent
                event={groupUpdatedEvent([
                    { field: 'name', oldValue: 'Lisbon trip', newValue: 'Lisbon 2027' },
                ])}
            />
        </DomMemoryRouter>,
    );

    expect(screen.getByRole('link').getAttribute('href')).toBe('/activity/group-updated-id');
});

test('ACT-042 renders GROUP_UPDATED without changes, or not navigable, as a plain row', () => {
    const { unmount } = render(
        <DomMemoryRouter>
            <ActivityEvent event={groupUpdatedEvent()} />
        </DomMemoryRouter>,
    );

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('event.groupUpdatedMiddleText')).toBeTruthy();
    unmount();

    render(
        <DomMemoryRouter>
            <ActivityEvent
                event={groupUpdatedEvent([
                    { field: 'cover', change: 'added', newUrl: 'https://cdn.test/a.jpg' },
                ])}
                isNavigable={false}
            />
        </DomMemoryRouter>,
    );

    expect(screen.queryByRole('link')).toBeNull();
});
