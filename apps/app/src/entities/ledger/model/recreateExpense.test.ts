import { describe, expect, test } from 'vitest';

import { createWireAmount, currencyCode, fromUnits } from 'shared/money';

import { recreatedExpenseDraft } from './recreateExpense';
import { optimisticUpdatedEntry, toLedgerEntry } from './toLedgerEntry';
import type { LedgerEntry, LedgerEntryExpense } from './types';

const usd = (minor: bigint) => fromUnits(minor, currencyCode('USD'));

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

describe('NET-009 recreatedExpenseDraft', () => {
    test('the cached entry as a new expense, split equally without stored shares or a patch', () => {
        expect(recreatedExpenseDraft(entry, null)).toEqual({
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

    test('the queued patch wins over the cached fields, a cleared description and category too', () => {
        const sharingMode = {
            type: 'EXACT' as const,
            customShares: { 'user-1': usd(700_000n), 'user-2': usd(500_000n) },
        };

        expect(
            recreatedExpenseDraft(
                { ...entry, groupId: null },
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

    const withShares = (
        amount: bigint,
        shares: Record<string, bigint>,
        participantIds: readonly string[] = Object.keys(shares),
    ): LedgerEntry => ({
        ...entry,
        expense: {
            ...expense,
            amount: usd(amount),
            participantIds,
            shares: Object.fromEntries(
                Object.entries(shares).map(([id, minor]) => [id, usd(minor)]),
            ),
        },
    });

    test('70/30 stored shares come back as the same exact amounts', () => {
        expect(
            recreatedExpenseDraft(
                withShares(1_000_000n, { 'user-1': 700_000n, 'user-2': 300_000n }),
                {
                    description: 'Dinner out',
                },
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
                withShares(1_000_000n, { 'user-1': 700_000n, 'user-2': 300_000n }),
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
            recreatedExpenseDraft(
                withShares(1_000_000n, { 'user-1': 500_000n, 'user-2': 500_000n }),
                null,
            )?.sharingMode,
        ).toEqual({ type: 'AUTO' });
        expect(
            recreatedExpenseDraft(
                withShares(100_000n, { 'user-1': 33_334n, 'user-2': 33_333n, 'user-3': 33_333n }),
                null,
            )?.sharingMode,
        ).toEqual({ type: 'AUTO' });
    });

    test('shares off the minor units are rounded and still sum to the amount', () => {
        // 10.00 as 5.0050 / 2.4975 / 2.4975: rounded 5.01 / 2.50 / 2.50 = 10.01, the cent off the
        // largest share.
        const draft = recreatedExpenseDraft(
            withShares(100_000n, { 'user-1': 50_050n, 'user-2': 24_975n, 'user-3': 24_975n }),
            null,
        );

        expect(draft?.sharingMode).toEqual({
            type: 'EXACT',
            customShares: {
                'user-1': usd(50_000n),
                'user-2': usd(25_000n),
                'user-3': usd(25_000n),
            },
        });
    });

    test('shares that do not fit the expense: equal', () => {
        // Not summing to the amount, or not one per participant.
        expect(
            recreatedExpenseDraft(
                withShares(1_000_000n, { 'user-1': 700_000n, 'user-2': 200_000n }),
                null,
            )?.sharingMode,
        ).toEqual({ type: 'AUTO' });
        expect(
            recreatedExpenseDraft(
                withShares(1_000_000n, { 'user-1': 700_000n, 'user-2': 300_000n }, [
                    'user-1',
                    'user-2',
                    'user-3',
                ]),
                null,
            )?.sharingMode,
        ).toEqual({ type: 'AUTO' });
    });

    test('the shares come from the answer; a queued edit of the split replaces them', () => {
        const user = (id: string) => ({ id });
        const read = toLedgerEntry({
            id: 'entry-1',
            type: 'EXPENSE',
            version: '3',
            groupId: null,
            expense: {
                amount: createWireAmount('100'),
                currency: 'USD',
                date: 1_717_200_000,
                payer: user('user-1'),
                participants: [user('user-1'), user('user-2')],
                participantShares: [
                    { userId: 'user-1', currency: 'USD', shareAmount: createWireAmount('70') },
                    { userId: 'user-2', currency: 'USD', shareAmount: createWireAmount('30') },
                ],
            },
        });

        expect(read.expense?.shares).toEqual({
            'user-1': usd(700_000n),
            'user-2': usd(300_000n),
        });
        expect(recreatedExpenseDraft(read, null)?.sharingMode.type).toBe('EXACT');
        expect(
            optimisticUpdatedEntry(read, {
                amount: usd(1_000_000n),
                participantIds: ['user-1', 'user-2'],
                sharingMode: { type: 'AUTO' },
            }).expense?.shares,
        ).toEqual({ 'user-1': usd(500_000n), 'user-2': usd(500_000n) });
        expect(optimisticUpdatedEntry(read, { description: 'X' }).expense?.shares).toEqual(
            read.expense?.shares,
        );
    });

    test('no cached expense: null', () => {
        expect(recreatedExpenseDraft(undefined, null)).toBeNull();
        expect(recreatedExpenseDraft({ ...entry, expense: null }, { description: 'X' })).toBeNull();
    });
});
