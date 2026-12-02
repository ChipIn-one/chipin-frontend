import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import type { BalanceEntry } from 'api/chipin.raw.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ActivityEvent, ActivityPreview } from 'entities/activity';
import { getActivityPreviewEvents } from 'helpers/activityEvent';
import { currencyCode, fromUnits } from 'shared/money';
import { getOrThrow } from 'test/getOrThrow';

import { ActivityEventsList } from './ActivityEventsList';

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
    ActivityEvent: ({
        event,
        parentActivityId,
    }: {
        event: ActivityEvent;
        parentActivityId?: string;
    }) => (
        <div data-testid="activity-card" data-parent-id={parentActivityId}>
            {event.id}
        </div>
    ),
}));

vi.mock('../ActivityDateDivider', () => ({
    ActivityDateDivider: ({
        createdAt,
        summary,
    }: {
        createdAt: number;
        summary: BalanceEntry[];
    }) => (
        <div data-testid="activity-divider" data-created-at={createdAt}>
            {JSON.stringify(summary)}
        </div>
    ),
}));

const DAY_A = 1785328628;
const DAY_B = DAY_A + 3 * 86400;

const usd = (whole: number) => fromUnits(BigInt(whole) * 10_000n, currencyCode('USD'));

const expense = (
    id: string,
    amount: number,
    createdAt = DAY_A,
    action:
        | typeof ACTIVITY_ACTIONS.EXPENSE_CREATED
        | typeof ACTIVITY_ACTIONS.EXPENSE_UPDATED = ACTIVITY_ACTIONS.EXPENSE_CREATED,
): ActivityEvent => ({
    id,
    seq: 1,
    domain: 'LEDGER',
    action,
    actorSnapshot: { displayName: 'Friend' },
    subjectType: 'expense',
    subjectId: id,
    groupId: null,
    metadata: {
        type: 'expense',
        entryId: id,
        amount: usd(amount),
        payerId: 'friend',
        payerDisplayName: 'Friend',
        shares: [{ userId: 'me', shareAmount: usd(amount), displayName: 'Me' }],
    },
    createdAt,
    parentActivityId: null,
});

test('ACT-021 groups by parent date and displays latest edited expense with original navigation ID', () => {
    const original = expense('original-parent', 6000);
    const changed = expense('edited-child', 6000, DAY_B, ACTIVITY_ACTIONS.EXPENSE_UPDATED);
    const other = expense('other-parent', 1000);
    const items: ActivityPreview[] = [
        { parent: original, lastEvent: changed },
        { parent: other, lastEvent: other },
    ];

    render(
        <ActivityEventsList previews={getActivityPreviewEvents(items)} isShowSummary isNavigable />,
    );

    expect(screen.getAllByTestId('activity-divider')).toHaveLength(1);
    expect(screen.getByTestId('activity-divider').getAttribute('data-created-at')).toBe(
        String(DAY_A),
    );
    expect(screen.getByTestId('activity-divider').textContent).toContain('"netBalance":-7000');
    expect(screen.getByText('edited-child').getAttribute('data-parent-id')).toBe('original-parent');
});

test('ACT-023 renders each logical preview once across duplicate page entries', () => {
    const one = expense('parent-one', 3);
    const two = expense('parent-two', 2);
    const items = getActivityPreviewEvents([
        { parent: one, lastEvent: one },
        { parent: two, lastEvent: two },
        { parent: two, lastEvent: two },
    ]);
    render(<ActivityEventsList previews={items} isShowSummary />);

    expect(screen.getAllByTestId('activity-card')).toHaveLength(2);
    expect(screen.getByTestId('activity-divider').textContent).toContain('"netBalance":-5');
});

test('ACT-020 still renders individual flat activity events on their own dates', () => {
    const original = expense('flat-original', 10);
    const edit = expense('flat-edit', 20, DAY_B, ACTIVITY_ACTIONS.EXPENSE_UPDATED);

    render(<ActivityEventsList log={[original, edit]} isFullActivityFeed />);

    expect(screen.getAllByTestId('activity-card')).toHaveLength(2);
    expect(screen.getAllByTestId('activity-divider')).toHaveLength(2);
    expect(
        getOrThrow(screen.getAllByTestId('activity-divider'), 1).getAttribute('data-created-at'),
    ).toBe(String(DAY_B));
    expect(screen.getByText('flat-edit').getAttribute('data-parent-id')).toBeNull();
});

test('ACT-022/023 keeps pagination controls mounted after an all-reversed preview page', () => {
    const created = expense('reversed-parent', 50);
    if (created.action !== ACTIVITY_ACTIONS.EXPENSE_CREATED || !created.metadata) {
        throw new Error('Test requires created expense metadata');
    }

    const reversed = {
        ...created,
        id: 'reversed-child',
        action: ACTIVITY_ACTIONS.EXPENSE_REVERSED,
    } satisfies ActivityEvent;
    const items = getActivityPreviewEvents([{ parent: created, lastEvent: reversed }]);

    expect(items).toHaveLength(0);
    render(
        <ActivityEventsList previews={items} emptyState={<div data-testid="empty-preview-state" />}>
            <div data-testid="pagination-sentinel" />
        </ActivityEventsList>,
    );

    expect(screen.getByTestId('empty-preview-state')).not.toBeNull();
    expect(screen.getByTestId('pagination-sentinel')).not.toBeNull();
});
