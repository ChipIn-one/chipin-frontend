import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import { type Money, moneyInputText } from 'shared/money';
import { domainExpenseEvent } from 'test/activityFixtures';

import { EventExpense } from './EventExpense';

import styles from './EventExpense.module.css';

vi.mock('basics', importOriginal =>
    importOriginal<typeof import('basics')>().then(basics => ({
        ...basics,
        Amount: ({
            className,
            precision,
            tokenCode,
            type,
            value,
            money,
        }: {
            className?: string;
            precision?: number;
            tokenCode?: string;
            type?: string;
            value?: number;
            money?: Money;
        }) => (
            <span
                data-testid="expense-amount"
                data-precision={precision}
                data-type={type}
                className={className}
            >
                {money ? moneyInputText(money) : value} {tokenCode}
            </span>
        ),
        RelativeTime: () => <time data-testid="relative-time" />,
    })),
);

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { payer?: string }) => {
            if (key === 'event.paidAmount') {
                return `${options?.payer} paid`;
            }

            if (key === 'event.you') {
                return 'You';
            }

            if (key === 'event.youLent') {
                return 'You lent';
            }

            if (key === 'event.youBorrowed') {
                return 'You borrowed';
            }

            return key;
        },
    }),
}));

vi.mock('hooks/useSelfUser', () => ({
    useSelfUser: () => ({ id: 'current-user' }),
}));

const createExpenseEvent = (
    group: Pick<
        Extract<AppEvent, { action: 'EXPENSE_CREATED' }>['metadata'],
        'groupId' | 'groupName'
    >,
    description: string | null = 'Dinner',
    action:
        | typeof ACTIVITY_ACTIONS.EXPENSE_CREATED
        | typeof ACTIVITY_ACTIONS.EXPENSE_REVERSED = ACTIVITY_ACTIONS.EXPENSE_CREATED,
): Extract<
    AppEvent,
    {
        action: typeof ACTIVITY_ACTIONS.EXPENSE_CREATED | typeof ACTIVITY_ACTIONS.EXPENSE_REVERSED;
    }
> => ({
    id: 'activity-1',
    seq: 1,
    domain: 'LEDGER',
    action,
    actorUserId: 'payer-1',
    actorSnapshot: {
        displayName: 'Misha',
        picture: null,
    },
    subjectType: 'expense',
    subjectId: 'expense-1',
    groupId: group.groupId ?? null,
    metadata: {
        type: 'expense',
        entryId: 'expense-1',
        description,
        amount: 30,
        currency: 'USD',
        payerId: 'payer-1',
        payerDisplayName: 'Misha',
        shares: [
            {
                userId: 'current-user',
                displayName: 'Current user',
                shareAmount: 10,
                currency: 'USD',
            },
        ],
        ...group,
    },
    createdAt: 1_785_328_628,
    parentActivityId: null,
});

test('shows the group name for a group expense', () => {
    render(
        <EventExpense
            event={domainExpenseEvent(
                createExpenseEvent({
                    groupId: 'group-1',
                    groupName: 'Vietnam',
                }),
            )}
        />,
    );

    expect(screen.getByText('Dinner')).toBeTruthy();
    expect(screen.queryByText('event.expenseCreatedDescription')).toBeNull();
    expect(screen.getByText('Misha paid')).toBeTruthy();
    expect(screen.getByText('30 USD')).toBeTruthy();
    expect(screen.getByText('You borrowed')).toBeTruthy();
    expect(screen.getByText('10 USD')).toBeTruthy();
    expect(screen.getByText('Vietnam')).toBeTruthy();
    expect(screen.queryByTestId('relative-time')).toBeNull();
    for (const amount of screen.getAllByTestId('expense-amount')) {
        expect(amount.dataset.type).toBe('summary');
    }
});

test('#1211 leaves the debt precision to Amount: the currency minor units, not 2', () => {
    const event = createExpenseEvent({
        groupId: 'group-1',
        groupName: 'Vietnam',
    });

    event.metadata.amount = 3;
    event.metadata.shares = [
        {
            userId: 'current-user',
            displayName: 'Current user',
            shareAmount: 1.5,
            currency: 'USD',
        },
    ];

    render(<EventExpense event={domainExpenseEvent(event)} />);

    expect(screen.getByText('You borrowed')).toBeTruthy();

    const debtAmount = screen.getByText('1.5 USD');

    expect(debtAmount.dataset.precision).toBeUndefined();
});

test('uses You when the current user paid the expense', () => {
    const event = createExpenseEvent({
        groupId: 'group-1',
        groupName: 'Vietnam',
    });
    event.metadata.payerId = 'current-user';

    render(<EventExpense event={domainExpenseEvent(event)} />);

    expect(screen.getByText('You paid')).toBeTruthy();
    expect(screen.getByText('You lent')).toBeTruthy();
    expect(screen.getByText('20 USD')).toBeTruthy();
    expect(screen.getAllByText('30 USD')).toHaveLength(1);
});

test('shows between friends for a direct expense', () => {
    render(
        <EventExpense
            event={domainExpenseEvent(
                createExpenseEvent({
                    groupId: null,
                    groupName: null,
                }),
            )}
        />,
    );

    expect(screen.getByText('event.betweenFriends')).toBeTruthy();
});

test('renders only the payment summary without an expense description', () => {
    render(
        <EventExpense
            event={domainExpenseEvent(
                createExpenseEvent(
                    {
                        groupId: 'group-1',
                        groupName: 'Vietnam',
                    },
                    null,
                ),
            )}
        />,
    );

    expect(screen.getByText('Misha paid')).toBeTruthy();
    expect(screen.queryByText('event.expenseCreatedDescription')).toBeNull();
    expect(screen.queryByText('Dinner')).toBeNull();
});

test('shows reversed expense context and strikes through monetary values', () => {
    render(
        <EventExpense
            event={domainExpenseEvent(
                createExpenseEvent(
                    {
                        groupId: null,
                        groupName: null,
                    },
                    'Dinner',
                    ACTIVITY_ACTIONS.EXPENSE_REVERSED,
                ),
            )}
        />,
    );

    // The line-through itself lives in EventExpense.module.css (jsdom applies no CSS Modules).
    expect(screen.getByText('Dinner').className).toContain(styles.reversed);
    expect(screen.getByText('event.expenseReversedDescription')).toBeTruthy();
    expect(screen.getByText('30 USD').className).toContain(styles.reversed);
    expect(screen.getByText('You borrowed').className).toContain(styles.reversed);
    expect(screen.getByText('10 USD').className).toContain(styles.reversed);
});

test("hides the group badge on the expense's own group page", () => {
    const element = (
        <EventExpense
            event={domainExpenseEvent(
                createExpenseEvent({ groupId: 'group-1', groupName: 'Vietnam' }),
            )}
        />
    );
    const { unmount } = render(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <Routes>
                <Route path="/group/:groupId" element={element} />
            </Routes>
        </MemoryRouter>,
    );

    expect(screen.queryByText('Vietnam')).toBeNull();
    unmount();

    render(
        <MemoryRouter initialEntries={['/group/group-2']}>
            <Routes>
                <Route path="/group/:groupId" element={element} />
            </Routes>
        </MemoryRouter>,
    );

    expect(screen.getByText('Vietnam')).toBeTruthy();
});

test('#1012 the whole card is one link to the activity page when it gets `to`', () => {
    const event = domainExpenseEvent(createExpenseEvent({ groupId: 'group-1', groupName: 'Trip' }));
    const { unmount } = render(
        <MemoryRouter>
            <EventExpense event={event} to="/activity/activity-1" />
        </MemoryRouter>,
    );

    const links = screen.getAllByRole('link');

    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/activity/activity-1');
    expect(links[0]?.textContent).toContain('Dinner');

    unmount();
    render(
        <MemoryRouter>
            <EventExpense event={event} />
        </MemoryRouter>,
    );

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Dinner')).toBeTruthy();
});
