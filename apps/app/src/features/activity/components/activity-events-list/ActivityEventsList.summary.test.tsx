import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ActivityEvent, ActivityPreview } from 'entities/activity';
import { getActivityPreviewEvents } from 'helpers/activityEvent';
import { currencyCode, fromUnits } from 'shared/money';

import { ActivityEventsList } from './ActivityEventsList';

import 'i18n/index';

// The real `ActivityDateDivider` renders the day header; only the rows and the viewer are stubbed.
vi.mock('hooks/useSelfUser', () => ({
    useSelfUser: () => ({ id: 'me' }),
}));

vi.mock('components/empty-state-preset', () => ({
    EmptyStatePreset: () => null,
}));

vi.mock('../activity-event', () => ({
    FullActivityFeedContext: {
        Provider: ({ children }: { children: ReactNode }) => <>{children}</>,
    },
    ActivityEvent: ({ event }: { event: ActivityEvent }) => (
        <div data-testid="activity-card">{event.id}</div>
    ),
}));

const DAY = 1_785_328_628;

const usd = (whole: number) => fromUnits(BigInt(whole) * 10_000n, currencyCode('USD'));

test('ACT-026 after a full settle the day header reads the day expense total, not a balance', () => {
    // A friend paid 30 USD for dinner; the viewer's share is 10 USD.
    const dinner: ActivityEvent = {
        id: 'dinner',
        seq: 1,
        domain: 'LEDGER',
        action: ACTIVITY_ACTIONS.EXPENSE_CREATED,
        actorUserId: 'friend',
        actorSnapshot: { displayName: 'Friend' },
        subjectType: 'expense',
        subjectId: 'dinner',
        groupId: null,
        metadata: {
            type: 'expense',
            entryId: 'dinner',
            amount: usd(30),
            payerId: 'friend',
            payerDisplayName: 'Friend',
            shares: [{ userId: 'me', shareAmount: usd(10), displayName: 'Me' }],
        },
        createdAt: DAY,
        parentActivityId: null,
    };
    // The same day the viewer pays the friend back the 10 USD: nothing is owed any more.
    const settleUp: ActivityEvent = {
        id: 'settle-up',
        seq: 2,
        domain: 'LEDGER',
        action: ACTIVITY_ACTIONS.SETTLEMENT_CREATED,
        actorUserId: 'me',
        actorSnapshot: { displayName: 'Me' },
        subjectType: 'settlement',
        subjectId: 'settle-up',
        groupId: null,
        metadata: {
            type: 'settlement',
            entryId: 'settle-up',
            groupId: null,
            amount: usd(10),
            actorUserId: 'me',
            payerId: 'me',
            fromDisplayName: 'Me',
            toDisplayName: 'Friend',
        },
        createdAt: DAY,
        parentActivityId: null,
    };
    const previews: ActivityPreview[] = [
        { parent: settleUp, lastEvent: settleUp },
        { parent: dinner, lastEvent: dinner },
    ];

    const { container } = render(
        <ActivityEventsList previews={getActivityPreviewEvents(previews)} isShowSummary />,
    );

    expect(screen.getAllByTestId('activity-card')).toHaveLength(2);
    expect(screen.getByText(/^You borrowed/).textContent).toBe('You borrowed 10 USD');
    expect(container.textContent).not.toMatch(/You are owed|You owe|Settled up/);
});
