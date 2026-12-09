import { describe, expect, test } from 'vitest';

import { currencyCode, fromUnits } from 'shared/money';

import { recreatedExpenseDraft } from './recreateExpense';
import type { LedgerEntry } from './types';

const usd = (minor: bigint) => fromUnits(minor, currencyCode('USD'));

const entry: LedgerEntry = {
    id: 'entry-1',
    type: 'EXPENSE',
    version: '3',
    updatedAt: 1,
    groupId: 'group-1',
    expense: {
        description: 'Dinner',
        amount: usd(1_100_000n),
        category: 'food',
        date: 1_717_200_000,
        payerId: 'user-1',
        participantIds: ['user-1', 'user-2'],
    },
};

describe('NET-009 recreatedExpenseDraft', () => {
    test('the cached entry as a new expense, split equally, without a patch', () => {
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

    test('no cached expense: null', () => {
        expect(recreatedExpenseDraft(undefined, null)).toBeNull();
        expect(recreatedExpenseDraft({ ...entry, expense: null }, { description: 'X' })).toBeNull();
    });
});
