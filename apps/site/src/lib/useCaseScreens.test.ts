import { describe, expect, test } from 'vitest';

import type { Member } from './landingImages';
import { formatAmount, formatMoney, isHomeUseCase, USE_CASES, VIEWER } from './useCaseScreens';

// SITE-011 (#1048), SITE-020 (#147): every situation's app screen adds up, as Den sees it.
const sum = (values: readonly number[]): number =>
    values.reduce((total, value) => total + value, 0);

interface Transfer {
    from: Member;
    to: Member;
    amount: number;
}

/**
 * Greedy settling (KB simplify-debts): the largest debtor pays the largest creditor until everyone
 * is square. Not a global minimum, so the screens say "fewer payments", never "fewest".
 */
const greedyTransfers = (balances: ReadonlyMap<Member, number>): Transfer[] => {
    const left = new Map(balances);
    const transfers: Transfer[] = [];
    const extreme = (sign: 1 | -1): [Member, number] | undefined =>
        [...left.entries()]
            .filter(([, value]) => value * sign > 0)
            .sort(([, a], [, b]) => (b - a) * sign)[0];

    for (let debtor = extreme(-1), creditor = extreme(1); debtor && creditor;) {
        const amount = Math.min(-debtor[1], creditor[1]);

        transfers.push({ from: debtor[0], to: creditor[0], amount });
        left.set(debtor[0], debtor[1] + amount);
        left.set(creditor[0], creditor[1] - amount);
        debtor = extreme(-1);
        creditor = extreme(1);
    }
    return transfers;
};

describe.each(USE_CASES.map(useCase => [useCase.id, useCase] as const))(
    'SITE-011 the %s screen adds up',
    (_id, { screen }) => {
        const lent = screen.expenses.filter(expense => expense.paidBy === VIEWER);
        const borrowed = screen.expenses.filter(expense => expense.paidBy !== VIEWER);

        test('the net is what the others owe Den', () => {
            expect(sum(screen.debtors.map(debtor => debtor.owes))).toBe(screen.net);
        });

        test('the net is what Den lent minus what he borrowed', () => {
            expect(
                sum(lent.map(expense => expense.yourPart)) -
                    sum(borrowed.map(expense => expense.yourPart)),
            ).toBe(screen.net);
        });

        test('"Spent" is the sum of the expenses shown, split evenly among the members', () => {
            expect(sum(screen.expenses.map(expense => expense.total))).toBe(screen.spent);
            for (const expense of screen.expenses) {
                expect(expense.total / screen.members.length).toBe(
                    expense.paidBy === VIEWER ? expense.total - expense.yourPart : expense.yourPart,
                );
            }
        });

        test('each debtor owes Den at most their share minus what they paid', () => {
            for (const debtor of screen.debtors) {
                expect(screen.members).toContain(debtor.member);
                expect(debtor.share).toBe(screen.spent / screen.members.length);
                expect(debtor.paid).toBe(
                    sum(
                        screen.expenses
                            .filter(expense => expense.paidBy === debtor.member)
                            .map(expense => expense.total),
                    ),
                );
                expect(debtor.owes).toBeGreaterThan(0);
                expect(debtor.owes).toBeLessThanOrEqual(debtor.share - debtor.paid);
            }
        });

        test('the members balance to zero', () => {
            const share = screen.spent / screen.members.length;
            const balances = screen.members.map(
                member =>
                    sum(
                        screen.expenses
                            .filter(expense => expense.paidBy === member)
                            .map(expense => expense.total),
                    ) - share,
            );

            expect(sum(balances)).toBe(0);
            expect(balances[screen.members.indexOf(VIEWER)]).toBe(screen.net);
        });

        test('the payments count and who owes Den are the greedy settling of the balances', () => {
            const share = screen.spent / screen.members.length;
            const transfers = greedyTransfers(
                new Map(
                    screen.members.map(member => [
                        member,
                        sum(
                            screen.expenses
                                .filter(expense => expense.paidBy === member)
                                .map(expense => expense.total),
                        ) - share,
                    ]),
                ),
            );

            expect(transfers).toHaveLength(screen.payments);
            expect(
                transfers
                    .filter(transfer => transfer.to === VIEWER)
                    .map(({ from, amount }) => ({ member: from, owes: amount })),
            ).toEqual(screen.debtors.map(({ member, owes }) => ({ member, owes })));
        });
    },
);

describe('SITE-020 the situations', () => {
    test('the use cases page has five, the home page the first four', () => {
        expect(USE_CASES.map(useCase => useCase.id)).toEqual([
            'trips',
            'flatmates',
            'couples',
            'events',
            'teams',
        ]);
        expect(USE_CASES.filter(useCase => isHomeUseCase(useCase.id)).map(({ id }) => id)).toEqual([
            'trips',
            'flatmates',
            'couples',
            'events',
        ]);
    });

    test('the team lunches: Friday lunches in EUR, Den is owed 38.00 EUR in three payments', () => {
        const teams = USE_CASES.find(useCase => useCase.id === 'teams');

        expect(teams?.screen).toMatchObject({
            currency: 'EUR',
            net: 3800,
            spent: 23200,
            payments: 3,
        });
    });
});

describe('formatAmount and formatMoney', () => {
    test('en: comma thousands, dot decimals', () => {
        expect(formatAmount(130400, 'en')).toBe('1,304.00');
        expect(formatAmount(3020, 'en')).toBe('30.20');
        expect(formatMoney(14000, 'EUR', 'en')).toBe('140.00 EUR');
    });

    test('ru: no-break space thousands, comma decimals', () => {
        expect(formatAmount(130400, 'ru')).toBe('1 304,00');
        expect(formatAmount(500, 'ru')).toBe('5,00');
        expect(formatMoney(47000, 'PLN', 'ru')).toBe('470,00 PLN');
    });
});
