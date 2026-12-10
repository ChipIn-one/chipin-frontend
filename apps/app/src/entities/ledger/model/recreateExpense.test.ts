import { describe, expect, test } from 'vitest';

import { currencyCode, fromUnits, type Money } from 'shared/money';

import {
    cachedExpenseSnapshot,
    type ExpenseSnapshot,
    fromExpenseSnapshotWire,
    recreatedEntryId,
    recreatedExpenseDraft,
    toExpenseSnapshotWire,
} from './recreateExpense';
import type { LedgerEntry, LedgerEntryExpense } from './types';

// Money in ledger units (scale 4): 1.00 USD is 10_000n.
const money = (currency: string) => (minor: bigint) => fromUnits(minor, currencyCode(currency));
const usd = money('USD');
const eur = money('EUR');

const expense: LedgerEntryExpense = {
    description: 'Dinner',
    amount: usd(1_100_000n),
    category: 'food',
    date: 1_717_200_000,
    payerId: 'user-1',
    participantIds: ['user-1', 'user-2'],
};

const entry: LedgerEntry = {
    id: 'entry-1',
    type: 'EXPENSE',
    version: '3',
    updatedAt: 1,
    groupId: 'group-1',
    expense,
};

const snapshot: ExpenseSnapshot = { groupId: 'group-1', expense };

const withShares = (
    amount: Money,
    shares: Record<string, Money>,
    participantIds: readonly string[] = Object.keys(shares),
): ExpenseSnapshot => ({
    groupId: 'group-1',
    expense: { ...expense, amount, participantIds },
    shares,
});

const sharingModeOf = (base: ExpenseSnapshot) => recreatedExpenseDraft(base, null)?.sharingMode;

describe('NET-009 recreatedExpenseDraft', () => {
    test('the snapshot as a new expense, split equally without stored shares or a patch', () => {
        expect(recreatedExpenseDraft(snapshot, null)).toEqual({
            groupId: 'group-1',
            description: 'Dinner',
            amount: usd(1_100_000n),
            date: 1_717_200_000,
            payerId: 'user-1',
            participantIds: ['user-1', 'user-2'],
            category: 'food',
            sharingMode: { type: 'AUTO' },
        });
    });

    test('the queued patch wins over the snapshot fields, a cleared description and category too', () => {
        const sharingMode = {
            type: 'EXACT' as const,
            customShares: { 'user-1': usd(700_000n), 'user-2': usd(500_000n) },
        };

        expect(
            recreatedExpenseDraft(
                { ...snapshot, groupId: null },
                {
                    description: null,
                    category: null,
                    payerId: 'user-2',
                    amount: usd(1_200_000n),
                    participantIds: ['user-2', 'user-1'],
                    sharingMode,
                },
            ),
        ).toEqual({
            description: null,
            amount: usd(1_200_000n),
            date: 1_717_200_000,
            payerId: 'user-2',
            participantIds: ['user-2', 'user-1'],
            category: null,
            sharingMode,
        });
    });

    test('70/30 stored shares come back as the same exact amounts', () => {
        expect(
            recreatedExpenseDraft(
                withShares(usd(1_000_000n), { 'user-1': usd(700_000n), 'user-2': usd(300_000n) }),
                { description: 'Dinner out' },
            )?.sharingMode,
        ).toEqual({
            type: 'EXACT',
            customShares: { 'user-1': usd(700_000n), 'user-2': usd(300_000n) },
        });
    });

    test('a patch that changes the split wins over the stored shares', () => {
        const sharingMode = { type: 'AUTO' as const };

        expect(
            recreatedExpenseDraft(
                withShares(usd(1_000_000n), { 'user-1': usd(700_000n), 'user-2': usd(300_000n) }),
                {
                    amount: usd(1_000_000n),
                    participantIds: ['user-1', 'user-2'],
                    sharingMode,
                },
            )?.sharingMode,
        ).toEqual(sharingMode);
    });

    test('equal stored shares stay an equal split, a remainder of the backend split too', () => {
        expect(
            sharingModeOf(
                withShares(usd(1_000_000n), { 'user-1': usd(500_000n), 'user-2': usd(500_000n) }),
            ),
        ).toEqual({ type: 'AUTO' });
        expect(
            sharingModeOf(
                withShares(usd(100_000n), {
                    'user-1': usd(33_334n),
                    'user-2': usd(33_333n),
                    'user-3': usd(33_333n),
                }),
            ),
        ).toEqual({ type: 'AUTO' });
        // L2: at most one minor unit apart (0.02 / 0.01): equal too.
        expect(
            sharingModeOf(withShares(usd(300n), { 'user-1': usd(200n), 'user-2': usd(100n) })),
        ).toEqual({ type: 'AUTO' });
    });

    test('L1: shares off the minor units are rounded by the largest remainder and sum to the amount', () => {
        // 10.00 as 5.0050 / 2.4975 / 2.4975: floors 5.00 / 2.49 / 2.49, the two cents left go to
        // the largest remainders (0.0075 each).
        expect(
            sharingModeOf(
                withShares(usd(100_000n), {
                    'user-1': usd(50_050n),
                    'user-2': usd(24_975n),
                    'user-3': usd(24_975n),
                }),
            ),
        ).toEqual({
            type: 'EXACT',
            customShares: {
                'user-1': usd(50_000n),
                'user-2': usd(25_000n),
                'user-3': usd(25_000n),
            },
        });
    });

    test('L1: 0.04 USD as 0.005 x 4 + 0.02 keeps the largest share and no share goes below zero', () => {
        expect(
            sharingModeOf(
                withShares(usd(400n), {
                    'user-1': usd(50n),
                    'user-2': usd(50n),
                    'user-3': usd(50n),
                    'user-4': usd(50n),
                    'user-5': usd(200n),
                }),
            ),
        ).toEqual({
            type: 'EXACT',
            customShares: {
                'user-1': usd(100n),
                'user-2': usd(100n),
                'user-3': usd(0n),
                'user-4': usd(0n),
                'user-5': usd(200n),
            },
        });
    });

    test('L1: KWD (3 decimals) and JPY (no decimals) round to their own minor units', () => {
        const kwd = money('KWD');
        const jpy = money('JPY');

        // 1.001 KWD as 0.7007 / 0.3003: 0.701 / 0.300.
        expect(
            sharingModeOf(
                withShares(kwd(10_010n), { 'user-1': kwd(7_007n), 'user-2': kwd(3_003n) }),
            ),
        ).toEqual({
            type: 'EXACT',
            customShares: { 'user-1': kwd(7_010n), 'user-2': kwd(3_000n) },
        });
        // 1001 JPY as 500.5 / 250.25 / 250.25: 501 / 250 / 250.
        expect(
            sharingModeOf(
                withShares(jpy(10_010_000n), {
                    'user-1': jpy(5_005_000n),
                    'user-2': jpy(2_502_500n),
                    'user-3': jpy(2_502_500n),
                }),
            ),
        ).toEqual({
            type: 'EXACT',
            customShares: {
                'user-1': jpy(5_010_000n),
                'user-2': jpy(2_500_000n),
                'user-3': jpy(2_500_000n),
            },
        });
    });

    test('shares that do not fit the expense: equal', () => {
        // Not summing to the amount, or not one per participant.
        expect(
            sharingModeOf(
                withShares(usd(1_000_000n), { 'user-1': usd(700_000n), 'user-2': usd(200_000n) }),
            ),
        ).toEqual({ type: 'AUTO' });
        expect(
            sharingModeOf(
                withShares(usd(1_000_000n), { 'user-1': usd(700_000n), 'user-2': usd(300_000n) }, [
                    'user-1',
                    'user-2',
                    'user-3',
                ]),
            ),
        ).toEqual({ type: 'AUTO' });
    });

    test('B2: a currency-only change moves the amount and the shares to the new currency', () => {
        // 100 USD 70/30, then the queued edit picked EUR (the form sends only the currency).
        const draft = recreatedExpenseDraft(
            withShares(usd(1_000_000n), { 'user-1': usd(700_000n), 'user-2': usd(300_000n) }),
            { currency: 'EUR' },
        );

        expect(draft?.amount).toEqual(eur(1_000_000n));
        expect(draft?.sharingMode).toEqual({
            type: 'EXACT',
            customShares: { 'user-1': eur(700_000n), 'user-2': eur(300_000n) },
        });
    });

    test('B2: an amount off the new currency minor units is rounded to them and split equally', () => {
        const jpy = money('JPY');
        // 10.50 USD as 7.00 / 3.50, then JPY: 10.5 is not a whole yen.
        const draft = recreatedExpenseDraft(
            withShares(usd(105_000n), { 'user-1': usd(70_000n), 'user-2': usd(35_000n) }),
            { currency: 'JPY', description: 'Lunch' },
        );

        expect(draft).toMatchObject({
            amount: jpy(110_000n),
            description: 'Lunch',
            sharingMode: { type: 'AUTO' },
        });
    });

    test('no snapshot: null', () => {
        expect(recreatedExpenseDraft(null, null)).toBeNull();
        expect(cachedExpenseSnapshot(undefined)).toBeNull();
        expect(cachedExpenseSnapshot({ ...entry, expense: null })).toBeNull();
        expect(cachedExpenseSnapshot(entry)).toEqual(snapshot);
    });
});

describe('NET-009 the snapshot an updateExpense op keeps', () => {
    test('the cached expense with the shares of the split the form opened with', () => {
        const wire = toExpenseSnapshotWire(
            { ...entry, expense: { ...expense, amount: usd(1_000_000n) } },
            {
                amount: usd(1_000_000n),
                participantIds: ['user-2', 'user-1'],
                sharingMode: {
                    type: 'PERCENTAGE',
                    percentageShares: { 'user-1': '70', 'user-2': '30' },
                },
            },
        );

        // Stored as plain JSON values (no bigint).
        expect(JSON.parse(JSON.stringify(wire))).toEqual(wire);
        expect(fromExpenseSnapshotWire(wire)).toEqual(
            withShares(usd(1_000_000n), { 'user-2': usd(300_000n), 'user-1': usd(700_000n) }, [
                'user-1',
                'user-2',
            ]),
        );
    });

    test('exact amounts as written; a split of another amount or other participants: no shares', () => {
        const exact = {
            amount: usd(1_100_000n),
            participantIds: ['user-1', 'user-2'],
            sharingMode: {
                type: 'EXACT' as const,
                customShares: { 'user-1': usd(800_000n), 'user-2': usd(300_000n) },
            },
        };

        expect(fromExpenseSnapshotWire(toExpenseSnapshotWire(entry, exact))?.shares).toEqual(
            exact.sharingMode.customShares,
        );
        expect(
            fromExpenseSnapshotWire(
                toExpenseSnapshotWire(entry, { ...exact, amount: usd(1_000_000n) }),
            ),
        ).toEqual(snapshot);
        expect(
            fromExpenseSnapshotWire(
                toExpenseSnapshotWire(entry, { ...exact, participantIds: ['user-1', 'user-3'] }),
            ),
        ).toEqual(snapshot);
        expect(fromExpenseSnapshotWire(toExpenseSnapshotWire(entry))).toEqual(snapshot);
    });

    test('no cached expense: none; an unreadable stored snapshot: none', () => {
        expect(toExpenseSnapshotWire(undefined)).toBeNull();
        expect(toExpenseSnapshotWire({ ...entry, expense: null })).toBeNull();
        expect(fromExpenseSnapshotWire(undefined)).toBeNull();
        expect(fromExpenseSnapshotWire({ groupId: null, amount: 'x' })).toBeNull();
    });
});

describe('NET-009 (#1274 S4) the entry id of "Add as new"', () => {
    test('NET-009 (#1274 S4): the same failed opId always gives the same id, a version 5 UUID', () => {
        const opId = '0b4f3c9e-1f7a-4a8e-9a43-6d2f1e0c5b7a';
        const id = recreatedEntryId(opId);

        expect(recreatedEntryId(opId)).toBe(id);
        expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        expect(id).not.toBe(opId);
        // Another failed edit, another id.
        expect(recreatedEntryId('7c2a9d4e-5b1f-4e3a-8c6d-2f0e9b1a7d5c')).not.toBe(id);
    });
});
