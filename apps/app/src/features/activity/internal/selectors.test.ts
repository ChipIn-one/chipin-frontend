import { expect, test } from 'vitest';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ActivityEvent, ActivityPreview } from 'entities/activity';
import { getActivityPreviewEvents } from 'helpers/activityEvent';
import { getActivityDateKey } from 'helpers/time';
import { currencyCode, fromUnits, LEDGER_SCALE, type Money } from 'shared/money';
import { domainPreview } from 'test/activityFixtures';

import { eventRows, previewRows } from './rows';
import { getDailyExpenseSummary as summarizeRows } from './selectors';

// A list of previews (the dashboard and group feeds) or of flat events (the expense history), as
// `ActivityEventsList` turns them into rows.
const isPreview = (item: ActivityEvent | ActivityPreview): item is ActivityPreview =>
    'lastEvent' in item;
const getDailyExpenseSummary = (
    items: readonly ActivityPreview[] | readonly ActivityEvent[],
    userId?: string,
) => {
    const previews = items.filter(isPreview);
    if (previews.length > 0 && previews.length < items.length) {
        throw new Error('A list is previews or flat events, never both.');
    }
    const rows =
        previews.length > 0
            ? previewRows(previews)
            : eventRows(items.filter((item): item is ActivityEvent => !isPreview(item)));

    return summarizeRows(rows, userId);
};

const money = (amount: number, currency: string): Money =>
    fromUnits(BigInt(Math.round(amount * 10 ** LEDGER_SCALE)), currencyCode(currency));

const CURRENT_USER_ID = 'current-user';
const CREATED_AT = 1_785_328_628;

const createExpenseEvent = ({
    id,
    amount,
    payerId,
    shareAmount,
    action = ACTIVITY_ACTIONS.EXPENSE_CREATED,
    currency = 'USD',
    groupId = null,
    createdAt = CREATED_AT,
    seq = 1,
}: {
    id: string;
    amount: number;
    payerId: string;
    shareAmount: number;
    action?:
        | typeof ACTIVITY_ACTIONS.EXPENSE_CREATED
        | typeof ACTIVITY_ACTIONS.EXPENSE_UPDATED
        | typeof ACTIVITY_ACTIONS.EXPENSE_REVERSED;
    currency?: string;
    groupId?: string | null;
    createdAt?: number;
    seq?: number;
}): ActivityEvent => ({
    id,
    seq,
    domain: 'LEDGER',
    action,
    actorUserId: payerId,
    actorSnapshot: {
        displayName: 'Misha',
        picture: null,
    },
    subjectType: 'expense',
    subjectId: id,
    groupId,
    metadata: {
        type: 'expense',
        entryId: id,
        groupId,
        groupName: groupId ? 'Shared group' : null,
        description: null,
        amount: money(amount, currency),
        payerId,
        payerDisplayName: 'Misha',
        shares: [
            {
                userId: CURRENT_USER_ID,
                displayName: 'Misha',
                shareAmount: money(shareAmount, currency),
            },
        ],
    },
    createdAt,
    parentActivityId: null,
});

test('aggregates payer and debtor balance changes by day and currency', () => {
    const events = [
        createExpenseEvent({
            id: 'paid-expense',
            amount: 30,
            payerId: CURRENT_USER_ID,
            shareAmount: 10,
        }),
        createExpenseEvent({
            id: 'owed-expense',
            amount: 15,
            payerId: 'other-user',
            shareAmount: 5,
        }),
    ];

    expect(getDailyExpenseSummary(events, CURRENT_USER_ID)).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(15, 'USD')],
    });
});

test('removes a currency balance when daily changes cancel out', () => {
    const events = [
        createExpenseEvent({
            id: 'paid-expense',
            amount: 30,
            payerId: CURRENT_USER_ID,
            shareAmount: 10,
        }),
        createExpenseEvent({
            id: 'owed-expense',
            amount: 20,
            payerId: 'other-user',
            shareAmount: 20,
        }),
    ];

    expect(getDailyExpenseSummary(events, CURRENT_USER_ID)).toEqual({
        [getActivityDateKey(CREATED_AT)]: [],
    });
});

test('ignores reversed expenses and returns no summaries without a user', () => {
    const events = [
        createExpenseEvent({
            id: 'reversed-expense',
            amount: 30,
            payerId: CURRENT_USER_ID,
            shareAmount: 10,
            action: ACTIVITY_ACTIONS.EXPENSE_REVERSED,
        }),
    ];

    expect(getDailyExpenseSummary(events, CURRENT_USER_ID)).toEqual({});
    expect(getDailyExpenseSummary(events)).toEqual({});
});

const createPreview = (
    parent: ActivityEvent,
    lastEvent: ActivityEvent = parent,
): ActivityPreview => ({
    parent,
    lastEvent,
});

test('ACT-021 includes edited 6000 USD debt and unedited 1000 USD debt, excluding self-only shares', () => {
    const original = createExpenseEvent({
        id: 'edited-parent',
        amount: 6000,
        payerId: 'friend',
        shareAmount: 6000,
    });
    const edited = createExpenseEvent({
        id: 'edited-latest',
        amount: 6000,
        payerId: 'friend',
        shareAmount: 6000,
        action: ACTIVITY_ACTIONS.EXPENSE_UPDATED,
        createdAt: CREATED_AT + 86400,
    });
    const unchanged = createExpenseEvent({
        id: 'unchanged',
        amount: 1000,
        payerId: 'friend',
        shareAmount: 1000,
    });
    const selfOnly = createExpenseEvent({
        id: 'self-only',
        amount: 6000,
        payerId: CURRENT_USER_ID,
        shareAmount: 6000,
    });

    expect(
        getDailyExpenseSummary(
            [createPreview(original, edited), createPreview(unchanged), createPreview(selfOnly)],
            CURRENT_USER_ID,
        ),
    ).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(-7000, 'USD')],
    });
});

test('ACT-021 uses original activity date rather than later edit or expense business date', () => {
    const parent = createExpenseEvent({
        id: 'parent',
        amount: 50,
        payerId: 'friend',
        shareAmount: 50,
    });
    const editDate = CREATED_AT + 3 * 86400;
    const updated = createExpenseEvent({
        id: 'later-edit',
        amount: 75,
        payerId: 'friend',
        shareAmount: 75,
        action: ACTIVITY_ACTIONS.EXPENSE_UPDATED,
        createdAt: editDate,
    });
    if (updated.action !== ACTIVITY_ACTIONS.EXPENSE_UPDATED || !updated.metadata) {
        throw new Error('Test requires current edited expense metadata');
    }

    const withBusinessDate = {
        ...updated,
        metadata: {
            type: 'expense',
            entryId: 'later-edit',
            amount: money(75, 'USD'),
            payerId: 'friend',
            payerDisplayName: 'Friend',
            date: editDate + 86400,
            shares: [{ userId: CURRENT_USER_ID, displayName: 'Me', shareAmount: money(75, 'USD') }],
        },
    } satisfies ActivityEvent;

    expect(
        getDailyExpenseSummary([createPreview(parent, withBusinessDate)], CURRENT_USER_ID),
    ).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(-75, 'USD')],
    });
});

test('ACT-021 includes changed group expense once, including duplicated pagination parents', () => {
    const parent = createExpenseEvent({
        id: 'group-parent',
        amount: 100,
        payerId: 'group-payer',
        shareAmount: 40,
        groupId: 'group-one',
    });
    const current = createExpenseEvent({
        id: 'group-edit',
        amount: 200,
        payerId: 'group-payer',
        shareAmount: 80,
        groupId: 'group-one',
        action: ACTIVITY_ACTIONS.EXPENSE_UPDATED,
    });
    const item = createPreview(parent, current);
    const another = createPreview(
        createExpenseEvent({
            id: 'second-group',
            amount: 30,
            payerId: CURRENT_USER_ID,
            shareAmount: 10,
            groupId: 'group-one',
        }),
    );

    expect(
        getDailyExpenseSummary(getActivityPreviewEvents([item, another, item]), CURRENT_USER_ID),
    ).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(-60, 'USD')],
    });
});

test('nets opposite signs per date and currency without mixing currencies', () => {
    const expenses = [
        createExpenseEvent({
            id: 'owe-usd',
            amount: 300,
            payerId: 'friend',
            shareAmount: 300,
        }),
        createExpenseEvent({
            id: 'lent-usd',
            amount: 150,
            payerId: CURRENT_USER_ID,
            shareAmount: 50,
        }),
        createExpenseEvent({
            id: 'owe-vnd',
            amount: 100000,
            payerId: 'friend',
            shareAmount: 100000,
            currency: 'VND',
        }),
    ].map(event => createPreview(event));

    expect(getDailyExpenseSummary(expenses, CURRENT_USER_ID)).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(-200, 'USD'), money(-100000, 'VND')],
    });
});

test('ACT-022 excludes reversed preview chains and keeps settlements out of expense totals', () => {
    const parent = createExpenseEvent({
        id: 'reversed-parent',
        amount: 40,
        payerId: 'friend',
        shareAmount: 40,
    });
    const reversal = createExpenseEvent({
        id: 'reversed-child',
        amount: 40,
        payerId: 'friend',
        shareAmount: 40,
        action: ACTIVITY_ACTIONS.EXPENSE_REVERSED,
    });
    const settlementWithNoMetadata = {
        ...parent,
        id: 'settlement',
        action: ACTIVITY_ACTIONS.SETTLEMENT_CREATED,
        metadata: null,
    } satisfies ActivityEvent;

    const previews = getActivityPreviewEvents([
        createPreview(parent, reversal),
        createPreview(settlementWithNoMetadata),
    ]);

    expect(getDailyExpenseSummary(previews, CURRENT_USER_ID)).toEqual({});
});

test('ACT-007 handles missing metadata and missing shares without inventing debt', () => {
    const expense = createExpenseEvent({
        id: 'missing',
        amount: 100,
        payerId: 'friend',
        shareAmount: 100,
    });
    const missingMetadata = {
        ...expense,
        metadata: null,
    } satisfies ActivityEvent;
    if (expense.action !== ACTIVITY_ACTIONS.EXPENSE_CREATED || !expense.metadata) {
        throw new Error('Test requires a created expense with metadata');
    }

    const noShares = {
        ...expense,
        id: 'no-shares',
        metadata: {
            type: 'expense',
            entryId: 'no-shares',
            amount: money(100, 'USD'),
            payerId: 'friend',
            payerDisplayName: 'Friend',
            shares: undefined,
        },
    } satisfies ActivityEvent;

    expect(
        getDailyExpenseSummary(
            [createPreview(expense, missingMetadata), createPreview(noShares)],
            CURRENT_USER_ID,
        ),
    ).toEqual({});
});

test('ACT-023 recomputes deterministic daily totals when another preview page arrives', () => {
    const first = createPreview(
        createExpenseEvent({
            id: 'first-page',
            amount: 10,
            payerId: 'friend',
            shareAmount: 10,
        }),
    );
    const second = createPreview(
        createExpenseEvent({
            id: 'second-page',
            amount: 5,
            payerId: 'friend',
            shareAmount: 5,
        }),
    );
    const day = getActivityDateKey(CREATED_AT);

    expect(getDailyExpenseSummary([first], CURRENT_USER_ID)).toEqual({
        [day]: [money(-10, 'USD')],
    });
    expect(
        getDailyExpenseSummary(getActivityPreviewEvents([first, second, second]), CURRENT_USER_ID),
    ).toEqual({
        [day]: [money(-15, 'USD')],
    });
});

test('ACT-021 normalizes fractional preview totals only after aggregating', () => {
    const paid = createExpenseEvent({
        id: 'fractional-parent',
        amount: 0.3,
        payerId: CURRENT_USER_ID,
        shareAmount: 0.1,
    });
    const edited = createExpenseEvent({
        id: 'fractional-edit',
        amount: 0.3,
        payerId: CURRENT_USER_ID,
        shareAmount: 0.1,
        action: ACTIVITY_ACTIONS.EXPENSE_UPDATED,
    });
    const borrowed = createExpenseEvent({
        id: 'fractional-borrowed',
        amount: 0.2,
        payerId: 'friend',
        shareAmount: 0.2,
    });
    const dateKey = getActivityDateKey(CREATED_AT);

    expect(getDailyExpenseSummary([createPreview(paid, edited)], CURRENT_USER_ID)).toEqual({
        [dateKey]: [money(0.2, 'USD')],
    });
    expect(
        getDailyExpenseSummary(
            [createPreview(paid, edited), createPreview(borrowed)],
            CURRENT_USER_ID,
        ),
    ).toEqual({ [dateKey]: [] });
});

test('ACT-021 preserves supported 4-decimal micro amounts after final normalization', () => {
    const small = createExpenseEvent({
        id: 'fractional-micro',
        amount: 0.0001,
        payerId: 'friend',
        shareAmount: 0.0001,
    });
    expect(getDailyExpenseSummary([createPreview(small)], CURRENT_USER_ID)).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(-0.0001, 'USD')],
    });
});

test('ACT-020 leaves flat history event semantics intact', () => {
    const original = createExpenseEvent({
        id: 'created',
        amount: 10,
        payerId: 'friend',
        shareAmount: 10,
    });
    const edited = createExpenseEvent({
        id: 'updated',
        amount: 50,
        payerId: 'friend',
        shareAmount: 50,
        action: ACTIVITY_ACTIONS.EXPENSE_UPDATED,
    });

    expect(getDailyExpenseSummary([original, edited], CURRENT_USER_ID)).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(-10, 'USD')],
    });
});

test('ACT-007 does not count a missing edited payer share snapshot as full money lent', () => {
    const parent = createExpenseEvent({
        id: 'original-payer',
        amount: 6000,
        payerId: CURRENT_USER_ID,
        shareAmount: 2000,
    });
    const updated = createExpenseEvent({
        id: 'edited-payer',
        amount: 6000,
        payerId: CURRENT_USER_ID,
        shareAmount: 2000,
        action: ACTIVITY_ACTIONS.EXPENSE_UPDATED,
    });
    if (updated.action !== ACTIVITY_ACTIONS.EXPENSE_UPDATED || !updated.metadata) {
        throw new Error('Test requires edited expense metadata');
    }

    const missingShares = {
        ...updated,
        metadata: { ...updated.metadata, shares: undefined },
    } satisfies ActivityEvent;
    const unchangedDebt = createExpenseEvent({
        id: 'unchanged-debt',
        amount: 1000,
        payerId: 'friend',
        shareAmount: 1000,
    });

    expect(
        getDailyExpenseSummary(
            [createPreview(parent, missingShares), createPreview(unchangedDebt)],
            CURRENT_USER_ID,
        ),
    ).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(-1000, 'USD')],
    });
});

test('ACT-022 removes a previously loaded debt when an overlapping page returns its reversal', () => {
    const parent = createExpenseEvent({
        id: 'stale-active-parent',
        amount: 6000,
        payerId: 'friend',
        shareAmount: 6000,
    });
    const reversal = createExpenseEvent({
        id: 'reversal-child',
        amount: 6000,
        payerId: 'friend',
        shareAmount: 6000,
        action: ACTIVITY_ACTIONS.EXPENSE_REVERSED,
        seq: parent.seq + 1,
    });
    const unaffected = createExpenseEvent({
        id: 'unaffected-debt',
        amount: 1000,
        payerId: 'friend',
        shareAmount: 1000,
    });
    const loaded = [
        createPreview(parent),
        createPreview(unaffected),
        createPreview(parent, reversal),
    ];
    const currentPreviews = getActivityPreviewEvents(loaded);

    expect(currentPreviews).toEqual([createPreview(unaffected)]);
    expect(getDailyExpenseSummary(currentPreviews, CURRENT_USER_ID)).toEqual({
        [getActivityDateKey(CREATED_AT)]: [money(-1000, 'USD')],
    });
});

test('summarizes the domain previews of the group feed by their parent day', () => {
    const preview = domainPreview('p1');

    // user-2 owes the 6 USD share of the 10 USD that user-1 paid.
    expect(summarizeRows(previewRows([preview]), 'user-2')).toEqual({
        [getActivityDateKey(preview.parent.createdAt)]: [money(-6, 'USD')],
    });
    expect(summarizeRows(previewRows([preview]), 'user-1')).toEqual({
        [getActivityDateKey(preview.parent.createdAt)]: [money(6, 'USD')],
    });
});

test('ACT-020 the domain events of the flat log are rows of their own, summarized by their own day', () => {
    const { parent, lastEvent } = domainPreview('p1', { seq: 2 });
    const rows = eventRows([lastEvent, parent]);

    expect(rows).toEqual([
        { original: lastEvent, event: lastEvent, isPreview: false },
        { original: parent, event: parent, isPreview: false },
    ]);
    // Flat history counts the creation only (the edit is not a new debt): user-2 owes 6 USD.
    expect(summarizeRows(rows, 'user-2')).toEqual({
        [getActivityDateKey(parent.createdAt)]: [money(-6, 'USD')],
    });
});

test('ACT-026 a settlement on the same day as an expense is not counted in that day summary', () => {
    // A friend paid 30 USD, the viewer's share is 10: the viewer borrowed 10 USD.
    const expense = createExpenseEvent({
        id: 'dinner',
        amount: 30,
        payerId: 'friend',
        shareAmount: 10,
    });
    // The same day the viewer pays those 10 USD back to the friend.
    const settlement = {
        id: 'settle-up',
        seq: 2,
        domain: 'LEDGER',
        action: ACTIVITY_ACTIONS.SETTLEMENT_CREATED,
        actorUserId: CURRENT_USER_ID,
        actorSnapshot: { displayName: 'Misha', picture: null },
        subjectType: 'settlement',
        subjectId: 'settle-up',
        groupId: null,
        metadata: {
            type: 'settlement',
            entryId: 'settle-up',
            groupId: null,
            groupName: null,
            amount: money(10, 'USD'),
            actorUserId: CURRENT_USER_ID,
            payerId: CURRENT_USER_ID,
            fromDisplayName: 'Misha',
            toDisplayName: 'Friend',
        },
        createdAt: CREATED_AT,
        parentActivityId: null,
    } satisfies ActivityEvent;
    const expected = { [getActivityDateKey(CREATED_AT)]: [money(-10, 'USD')] };

    expect(
        getDailyExpenseSummary(
            [createPreview(expense), createPreview(settlement)],
            CURRENT_USER_ID,
        ),
    ).toEqual(expected);
    expect(getDailyExpenseSummary([settlement, expense], CURRENT_USER_ID)).toEqual(expected);
});
