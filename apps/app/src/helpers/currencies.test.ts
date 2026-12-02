import { expect, test } from 'vitest';

import { currencyCode, fromUnits } from 'shared/money';

import { getBalanceDirection } from './currencies';

const usd = (units: bigint) => fromUnits(units, currencyCode('USD'));

test('treats an exact zero as a settled balance', () => {
    expect(getBalanceDirection(usd(0n))).toBe('settled');
    expect(getBalanceDirection(usd(-0n))).toBe('settled');
});

test.each([
    [40n, 'owed'],
    [1n, 'owed'],
    [125_000n, 'owed'],
    [-40n, 'owe'],
    [-1n, 'owe'],
    [-125_000n, 'owe'],
] as const)('classifies %s ledger units as %s', (units, expected) => {
    expect(getBalanceDirection(usd(units))).toBe(expected);
});
