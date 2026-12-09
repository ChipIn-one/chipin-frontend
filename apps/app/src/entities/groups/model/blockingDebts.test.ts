import { describe, expect, test, vi } from 'vitest';

import { ApiError, GROUP_UNSETTLED_DEBTS_CODE } from 'shared/lib/apiError';
import { createWireAmount, currencyCode, fromUnits } from 'shared/money';
import { groupMember, groupUser, testGroup } from 'test/groupFixtures';

import { readBlockingDebts, selfBlockingDebts } from './blockingDebts';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

const USD = currencyCode('USD');
const EUR = currencyCode('EUR');

const rejection = (blockingDebts: unknown, code = GROUP_UNSETTLED_DEBTS_CODE, status = 409) =>
    new ApiError({ status, payload: { code }, blockingDebts, cause: null });

const wireDebt = (overrides: Record<string, unknown> = {}) => ({
    debtorId: 'a',
    creditorId: 'b',
    amount: createWireAmount('42.75'),
    currency: 'USD',
    ...overrides,
});

describe('readBlockingDebts', () => {
    test('BAL-037 reads every blocking debt of the 409', () => {
        expect(
            readBlockingDebts(
                rejection([
                    wireDebt(),
                    wireDebt({ amount: createWireAmount('8'), currency: 'eur' }),
                ]),
            ),
        ).toEqual([
            { debtorId: 'a', creditorId: 'b', amount: fromUnits(427500n, USD) },
            { debtorId: 'a', creditorId: 'b', amount: fromUnits(80000n, EUR) },
        ]);
    });

    test.each([
        ['another code', rejection([wireDebt()], 'SYSTEM.CONFLICT')],
        ['another status', rejection([wireDebt()], GROUP_UNSETTLED_DEBTS_CODE, 400)],
        ['no list', rejection(undefined)],
        ['an empty list', rejection([])],
        ['not a list', rejection({ debtorId: 'a' })],
        ['a missing debtor', rejection([wireDebt({ debtorId: undefined })])],
        ['the same user on both sides', rejection([wireDebt({ creditorId: 'a' })])],
        ['an invalid currency', rejection([wireDebt({ currency: 'US' })])],
        ['a number amount', rejection([wireDebt({ amount: 42.75 })])],
        ['a zero amount', rejection([wireDebt({ amount: createWireAmount('0') })])],
        ['a negative amount', rejection([wireDebt({ amount: createWireAmount('-1') })])],
        ['a malformed amount', rejection([wireDebt({ amount: createWireAmount('1e3') })])],
        ['one bad entry among good ones', rejection([wireDebt(), null])],
        ['not an ApiError', new Error('boom')],
    ])('BAL-037 falls back (null) on %s', (_name, error) => {
        expect(readBlockingDebts(error)).toBeNull();
    });
});

describe('selfBlockingDebts', () => {
    const self = groupUser('me');
    const sam = groupUser('sam');
    const jordan = groupUser('jordan');
    const friend = groupUser('friend');
    const group = {
        ...testGroup('g'),
        members: [
            groupMember(self),
            groupMember(sam, { EUR: -25 }),
            groupMember(jordan, { USD: 40, EUR: 8 }),
            groupMember(friend, { USD: -5 }),
        ],
    };

    test('BAL-036 lists the debts with members who are not known users, both directions', () => {
        expect(selfBlockingDebts(group, 'me', new Set(['friend']))).toEqual([
            { debtorId: 'me', creditorId: 'sam', amount: fromUnits(250000n, EUR) },
            { debtorId: 'jordan', creditorId: 'me', amount: fromUnits(400000n, USD) },
            { debtorId: 'jordan', creditorId: 'me', amount: fromUnits(80000n, EUR) },
        ]);
    });

    test('BAL-036 a kick narrows them to the kicked member', () => {
        expect(selfBlockingDebts(group, 'me', new Set(), new Set(['sam']))).toEqual([
            { debtorId: 'me', creditorId: 'sam', amount: fromUnits(250000n, EUR) },
        ]);
    });

    test('BAL-036 nothing blocks when every debt is with a known user', () => {
        expect(selfBlockingDebts(group, 'me', new Set(['sam', 'jordan', 'friend']))).toEqual([]);
    });
});
