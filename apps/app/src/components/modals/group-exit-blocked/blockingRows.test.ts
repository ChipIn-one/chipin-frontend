import { describe, expect, test } from 'vitest';

import type { BlockingDebt } from 'entities/groups';
import { currencyCode, fromUnits } from 'shared/money';
import { groupMember, groupUser, testGroup } from 'test/groupFixtures';

import { buildBlockingRows, countBlockingRows } from './blockingRows';

const USD = currencyCode('USD');
const EUR = currencyCode('EUR');
const self = groupUser('me');
const sam = groupUser('sam', 'Sam');
const riley = groupUser('riley', 'Riley');

const groupWith = (samNets: Record<string, number>) => ({
    ...testGroup('g'),
    members: [groupMember(self), groupMember(sam, samNets), groupMember(riley)],
});

const debt = (
    debtorId: string,
    creditorId: string,
    units: bigint,
    currency = USD,
): BlockingDebt => ({
    debtorId,
    creditorId,
    amount: fromUnits(units, currency),
});

describe('buildBlockingRows', () => {
    test('BAL-036 blocked: one row per person the user owes or is owed, with live amounts', () => {
        const group = groupWith({ EUR: -25 });
        const rows = buildBlockingRows({
            group,
            selfId: 'me',
            clientDebts: [debt('me', 'sam', 250000n, EUR)],
            seenCounterpartIds: [],
            rejection: null,
        });

        expect(rows).toEqual([
            {
                kind: 'self',
                key: 'sam',
                counterpartId: 'sam',
                user: sam,
                nets: [fromUnits(-250000n, EUR)],
                isSettled: false,
            },
        ]);
        expect(countBlockingRows(rows)).toBe(1);
    });

    test('BAL-036 partly settled: a person settled while open stays as a settled row', () => {
        const rows = buildBlockingRows({
            group: groupWith({}),
            selfId: 'me',
            clientDebts: [],
            seenCounterpartIds: ['sam'],
            rejection: null,
        });

        expect(rows).toMatchObject([{ kind: 'self', counterpartId: 'sam', isSettled: true }]);
        expect(countBlockingRows(rows)).toBe(0);
    });

    test('BAL-036 not blocked: no rows without blocking debts', () => {
        expect(
            buildBlockingRows({
                group: groupWith({ USD: 5 }),
                selfId: 'me',
                clientDebts: [],
                seenCounterpartIds: [],
                rejection: null,
            }),
        ).toEqual([]);
    });

    test('BAL-037 a 409: its own amounts until the group is read again, then the live ones', () => {
        const stale = groupWith({});
        const rejection = { debts: [debt('sam', 'me', 150000n)], group: stale };
        const params = { selfId: 'me', clientDebts: [], seenCounterpartIds: [], rejection };

        expect(buildBlockingRows({ ...params, group: stale })).toMatchObject([
            {
                kind: 'self',
                counterpartId: 'sam',
                nets: [fromUnits(150000n, USD)],
                isSettled: false,
            },
        ]);

        const fresh = groupWith({});

        expect(buildBlockingRows({ ...params, group: fresh })).toMatchObject([
            { kind: 'self', counterpartId: 'sam', nets: [], isSettled: true },
        ]);
    });

    test('BAL-037 pairs of two others are read-only rows; a former member keeps the 409 amounts', () => {
        const group = groupWith({});
        const rows = buildBlockingRows({
            group,
            selfId: 'me',
            clientDebts: [],
            seenCounterpartIds: [],
            rejection: {
                debts: [
                    debt('sam', 'riley', 150000n, EUR),
                    debt('sam', 'riley', 10000n),
                    debt('me', 'gone', 20000n),
                ],
                group: testGroup('other'),
            },
        });

        expect(rows).toEqual([
            {
                kind: 'self',
                key: 'gone',
                counterpartId: 'gone',
                user: undefined,
                nets: [fromUnits(-20000n, USD)],
                isSettled: false,
            },
            {
                kind: 'others',
                key: 'sam>riley',
                debtorId: 'sam',
                creditorId: 'riley',
                debtor: sam,
                creditor: riley,
                amounts: [fromUnits(150000n, EUR), fromUnits(10000n, USD)],
            },
        ]);
        expect(countBlockingRows(rows)).toBe(2);
    });
});
