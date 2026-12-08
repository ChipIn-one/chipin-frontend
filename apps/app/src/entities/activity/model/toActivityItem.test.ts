import * as Sentry from '@sentry/react';
import { beforeEach, expect, expectTypeOf, test, vi } from 'vitest';

import type { ActivityAction } from 'constants/activity';
import type { components } from 'shared/api/generated/schema';
import type { WireDecimal } from 'shared/money';
import { createWireAmount, currencyCode, fromUnits } from 'shared/money';

import { expenseBalanceChange } from './expenseBalanceChange';
import { toActivityEventWith, toActivityItem, toActivityItems } from './toActivityItem';
import type { ActivityEvent, OtherActivityEvent } from './types';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

type WireEvent = components['schemas']['ActivityEventResponse'];
type WireMetadata = NonNullable<WireEvent['metadata']>;
type WireSharingMode = components['schemas']['SharingMode'];
type WireGroupMetadata = components['schemas']['GroupActivityMetadata'];

beforeEach(() => {
    vi.mocked(Sentry.captureMessage).mockClear();
});

const money = (minor: bigint, currency = 'USD') => fromUnits(minor, currencyCode(currency));

const wireEvent = (
    id: string,
    action: WireEvent['action'],
    metadata: WireMetadata | null,
): WireEvent => ({
    id,
    seq: 2,
    domain: 'LEDGER',
    action,
    actorUserId: 'u1',
    actorSnapshot: { displayName: 'Ann', picture: null },
    subjectType: 'expense',
    subjectId: 'entry-1',
    groupId: 'g1',
    createdAt: 1_700_000_000,
    parentActivityId: null,
    metadata,
});

const expense = (amount: string, currency = 'EUR', shares: [string, string][] = []) =>
    ({
        type: 'expense',
        entryId: 'entry-1',
        groupId: 'g1',
        groupName: 'Trip',
        description: 'Dinner',
        amount: createWireAmount(amount),
        currency,
        payerId: 'u1',
        payerDisplayName: 'Ann',
        sharingMode: null,
        fieldDiffs: [],
        shares: shares.map(([userId, share]) => ({
            userId,
            displayName: userId,
            shareAmount: createWireAmount(share),
            currency,
        })),
    }) satisfies WireMetadata;

const settlement = (amount: string, currency: string) =>
    ({
        type: 'settlement',
        entryId: 'entry-2',
        amount: createWireAmount(amount),
        currency,
        payerId: 'u2',
        fromDisplayName: 'Bob',
        toDisplayName: 'Ann',
    }) satisfies WireMetadata;

const preview = (parent: WireEvent, lastEvent: WireEvent = parent) => ({ parent, lastEvent });

test('ACT-021 maps an expense chain to Money, exactly and with the domain fields only', () => {
    const item = toActivityItem(
        preview(
            wireEvent('p1', 'EXPENSE_CREATED', expense('10', 'EUR', [['u2', '3.3333']])),
            wireEvent('p1-2', 'EXPENSE_UPDATED', expense('899999999999.9997', 'EUR')),
        ),
    );

    expect(item.parent).toEqual({
        id: 'p1',
        seq: 2,
        domain: 'LEDGER',
        action: 'EXPENSE_CREATED',
        actorUserId: 'u1',
        actorSnapshot: { displayName: 'Ann', picture: null },
        subjectType: 'expense',
        subjectId: 'entry-1',
        groupId: 'g1',
        createdAt: 1_700_000_000,
        parentActivityId: null,
        metadata: {
            type: 'expense',
            entryId: 'entry-1',
            groupId: 'g1',
            groupName: 'Trip',
            description: 'Dinner',
            amount: money(100_000n, 'EUR'),
            payerId: 'u1',
            payerDisplayName: 'Ann',
            shares: [{ userId: 'u2', displayName: 'u2', shareAmount: money(33_333n, 'EUR') }],
        },
    });
    expect(item.parent.metadata).not.toHaveProperty('sharingMode');
    expect(item.parent.metadata).not.toHaveProperty('currency');
    expect(item.lastEvent.metadata?.type === 'expense' && item.lastEvent.metadata.amount).toEqual(
        money(8_999_999_999_999_997n, 'EUR'),
    );
});

test('keeps each item in its own currency (a multi-currency page)', () => {
    const items = toActivityItems([
        preview(wireEvent('p1', 'EXPENSE_CREATED', expense('12.5', 'JPY'))),
        preview(wireEvent('p2', 'SETTLEMENT_CREATED', settlement('-0', 'KWD'))),
        preview(wireEvent('p3', 'SETTLEMENT_CREATED', settlement('0.001', 'USD'))),
    ]);

    expect(items.map(item => ('kind' in item ? item : item.parent.metadata))).toMatchObject([
        { amount: money(125_000n, 'JPY') },
        { type: 'settlement', amount: money(0n, 'KWD') },
        { type: 'settlement', amount: money(10n, 'USD') },
    ]);
});

test('a zero amount is a value; a missing, malformed or foreign-currency amount invalidates only its item', () => {
    const missing = { ...settlement('1', 'USD'), amount: undefined };
    const items = toActivityItems([
        preview(wireEvent('zero', 'EXPENSE_CREATED', expense('0'))),
        // @ts-expect-error a body the contract does not admit: the amount is missing
        preview(wireEvent('missing', 'SETTLEMENT_CREATED', missing)),
        preview(wireEvent('exponent', 'EXPENSE_CREATED', expense('1e3'))),
        preview(wireEvent('currency', 'EXPENSE_CREATED', expense('1', 'EURO'))),
        preview(
            wireEvent('share', 'EXPENSE_CREATED', {
                ...expense('1', 'EUR'),
                shares: [
                    {
                        userId: 'u2',
                        displayName: 'B',
                        shareAmount: createWireAmount('1'),
                        currency: 'USD',
                    },
                ],
            }),
        ),
        preview(wireEvent('ok', 'EXPENSE_CREATED', expense('1'))),
    ]);

    expect(items.map(item => ('kind' in item ? item : item.parent.id))).toEqual([
        'zero',
        { kind: 'invalid', id: 'missing' },
        { kind: 'invalid', id: 'exponent' },
        { kind: 'invalid', id: 'currency' },
        { kind: 'invalid', id: 'share' },
        'ok',
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(4);
});

test('an unknown or unsupported action, or details of another type, give an unknown event', () => {
    const group = {
        type: 'group',
        groupId: 'g1',
        groupName: 'Trip',
        targetUserDisplayName: 'Cid',
    } satisfies WireMetadata;
    const [unsupported, mismatched, withoutDetails, joined] = [
        wireEvent('p1', 'SETTLEMENT_UPDATED', {
            type: 'group',
            groupId: 'g1',
            groupName: 'Trip',
        }),
        wireEvent('p2', 'EXPENSE_CREATED', settlement('1', 'USD')),
        wireEvent('p3', 'EXPENSE_CREATED', null),
        wireEvent('p5', 'MEMBER_JOINED', group),
    ].map(event => toActivityItem(preview(event)).parent);
    // An action newer than the contract (the shared mapper takes any action text).
    const future = toActivityEventWith(
        { ...wireEvent('p4', 'EXPENSE_CREATED', expense('1')), action: 'EXPENSE_SPLIT_AGAIN' },
        () => {
            throw new Error('an unknown event reads no amount');
        },
    );

    expect(unsupported).toMatchObject({ action: 'SETTLEMENT_UPDATED', metadata: null });
    expect(mismatched).toMatchObject({ action: 'EXPENSE_CREATED', metadata: null });
    expect(withoutDetails).toMatchObject({ action: 'EXPENSE_CREATED', metadata: null });
    expect(future).toMatchObject({ action: 'EXPENSE_SPLIT_AGAIN', metadata: null });
    expect(joined?.metadata).toEqual({
        type: 'group',
        groupId: 'g1',
        groupName: 'Trip',
        targetUserDisplayName: 'Cid',
        targetUsers: undefined,
    });
});

test('ACT-040 the domain has a detailed event for every action of the contract enum', () => {
    expectTypeOf<Exclude<ActivityEvent, OtherActivityEvent>['action']>().toEqualTypeOf<
        WireEvent['action']
    >();
    // The renderer's exhaustive test (ActivityEvent.test.tsx) iterates `ACTIVITY_ACTIONS`.
    expectTypeOf<ActivityAction>().toEqualTypeOf<WireEvent['action']>();
});

const recurring = (amount: string, description: string | null = 'Netflix') =>
    ({
        type: 'recurring_expense',
        recurringExpenseId: 'rec-1',
        groupId: 'g1',
        groupName: 'Trip',
        description,
        amount: createWireAmount(amount),
        currency: 'USD',
        frequency: 'MONTHLY',
        dayOfMonth: 5,
        payerId: 'u1',
        payerDisplayName: 'Ann',
        fieldDiffs: [],
        stopReason: null,
    }) satisfies WireMetadata;

test.each([
    'RECURRING_EXPENSE_CREATED',
    'RECURRING_EXPENSE_UPDATED',
    'RECURRING_EXPENSE_STOPPED',
] as const)(
    'ACT-040 maps %s to its recurring expense with the amount as Money and the domain fields only',
    action => {
        const event = toActivityItem(preview(wireEvent('p1', action, recurring('12.5')))).parent;

        expect(event).toMatchObject({ action });
        expect(event.metadata).toEqual({
            type: 'recurring_expense',
            recurringExpenseId: 'rec-1',
            groupId: 'g1',
            groupName: 'Trip',
            description: 'Netflix',
            amount: money(125_000n, 'USD'),
        });
    },
);

test('ACT-040 a recurring expense with a malformed amount is an invalid item, like any other', () => {
    const items = toActivityItems([
        preview(wireEvent('bad', 'RECURRING_EXPENSE_CREATED', recurring('1.23456'))),
        preview(wireEvent('ok', 'RECURRING_EXPENSE_STOPPED', recurring('1', null))),
    ]);

    expect(items.map(item => ('kind' in item ? item : item.parent.id))).toEqual([
        { kind: 'invalid', id: 'bad' },
        'ok',
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
});

test('ACT-040 maps SETTLEMENT_UPDATED like a created settlement', () => {
    const event = toActivityItem(
        preview(wireEvent('p1', 'SETTLEMENT_CREATED', settlement('5', 'EUR')), {
            ...wireEvent('p1-2', 'SETTLEMENT_UPDATED', settlement('7.5', 'EUR')),
            parentActivityId: 'p1',
        }),
    ).lastEvent;

    expect(event).toMatchObject({ action: 'SETTLEMENT_UPDATED', parentActivityId: 'p1' });
    expect(event.metadata).toEqual({
        type: 'settlement',
        entryId: 'entry-2',
        groupId: undefined,
        groupName: undefined,
        amount: money(75_000n, 'EUR'),
        actorUserId: undefined,
        payerId: 'u2',
        fromDisplayName: 'Bob',
        toDisplayName: 'Ann',
    });
});

test.each(['GROUP_DEACTIVATED', 'OWNERSHIP_TRANSFERRED', 'MEMBERS_ADDED'] as const)(
    'ACT-040 maps %s to its group details with the added users',
    action => {
        const event = toActivityItem(
            preview({
                ...wireEvent('p1', action, {
                    type: 'group',
                    groupId: 'g1',
                    groupName: 'Trip',
                    groupImage: 'image-1',
                    targetUsers: [
                        { userId: 'u2', displayName: 'Bob' },
                        { userId: 'u3', displayName: 'Cid' },
                    ],
                    fieldDiffs: [],
                }),
                domain: 'GROUP',
                subjectType: 'group',
            }),
        ).parent;

        expect(event).toMatchObject({ domain: 'GROUP', action });
        expect(event.metadata).toEqual({
            type: 'group',
            groupId: 'g1',
            groupName: 'Trip',
            targetUserDisplayName: undefined,
            targetUsers: [
                { userId: 'u2', displayName: 'Bob' },
                { userId: 'u3', displayName: 'Cid' },
            ],
        });
    },
);

test('ACT-042 maps GROUP_UPDATED field diffs to the shown changes; no shown change, no changes', () => {
    const groupUpdated = (fieldDiffs?: WireGroupMetadata['fieldDiffs']) =>
        toActivityItem(
            preview({
                ...wireEvent('p1', 'GROUP_UPDATED', {
                    type: 'group',
                    groupId: 'g1',
                    groupName: 'Lisbon 2027',
                    fieldDiffs,
                }),
                domain: 'GROUP',
                subjectType: 'group',
            }),
        ).parent;

    expect(
        groupUpdated([
            { field: 'type', oldValue: 'OTHER', newValue: 'TRIP' },
            { field: 'name', oldValue: 'Lisbon trip', newValue: 'Lisbon 2027' },
        ]).metadata,
    ).toEqual({
        type: 'group',
        groupId: 'g1',
        groupName: 'Lisbon 2027',
        targetUserDisplayName: undefined,
        targetUsers: undefined,
        changes: [{ field: 'name', oldValue: 'Lisbon trip', newValue: 'Lisbon 2027' }],
    });
    expect(
        groupUpdated([{ field: 'type', oldValue: 'OTHER', newValue: 'TRIP' }]).metadata,
    ).not.toHaveProperty('changes');
    expect(groupUpdated(undefined).metadata).not.toHaveProperty('changes');
});

test('expenseBalanceChange: the payer funded amount − own share, a participant owes the share', () => {
    const event = toActivityItem(
        preview(wireEvent('p1', 'EXPENSE_CREATED', expense('10', 'USD', [['u1', '3.3333']]))),
    ).parent;

    if (event.metadata?.type !== 'expense') {
        throw new Error('expected an expense');
    }
    expect(expenseBalanceChange(event.metadata, 'u1')).toEqual(money(66_667n));
    expect(expenseBalanceChange({ ...event.metadata, payerId: 'u9' }, 'u1')).toEqual(
        money(-33_333n),
    );
    expect(expenseBalanceChange({ ...event.metadata, payerId: 'u9' }, 'u5')).toEqual(money(0n));
    expect(expenseBalanceChange({ ...event.metadata, shares: undefined }, 'u1')).toBeUndefined();
});

// A decimal literal as the transport gives it (percents, weights).
const decimal = (text: string) => text as WireDecimal;

test('ACT-004 an expense keeps its sharing mode: exact shares as Money, percents and weights as decimal text', () => {
    const details = (sharingMode: WireSharingMode | null) =>
        toActivityItem(
            preview(wireEvent('p1', 'EXPENSE_CREATED', { ...expense('10', 'EUR'), sharingMode })),
        ).parent.metadata;

    expect(
        details({
            type: 'EXACT',
            customShares: { u1: createWireAmount('6.6667'), u2: createWireAmount('3.3333') },
        }),
    ).toMatchObject({
        sharingMode: {
            type: 'EXACT',
            customShares: { u1: money(66_667n, 'EUR'), u2: money(33_333n, 'EUR') },
        },
    });
    expect(
        details({
            type: 'PERCENTAGE',
            percentageShares: { u1: decimal('33.33'), u2: decimal('66.67') },
        }),
    ).toMatchObject({
        sharingMode: { type: 'PERCENTAGE', percentageShares: { u1: '33.33', u2: '66.67' } },
    });
    expect(
        details({ type: 'SHARES', shares: { u1: decimal('1'), u2: decimal('2') } }),
    ).toMatchObject({ sharingMode: { type: 'SHARES', shares: { u1: '1', u2: '2' } } });
    expect(details({ type: 'AUTO' })).toMatchObject({ sharingMode: { type: 'AUTO' } });
    expect(details(null)).not.toHaveProperty('sharingMode');
});
