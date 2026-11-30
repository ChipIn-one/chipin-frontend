import { expect, test } from 'vitest';

import type { CurrencyRates } from 'entities/currency-rates';
import { currencyCode, fromUnits } from 'shared/money';

import { summarizeDashboard } from './summary';

const money = (units: bigint, currency: string) => fromUnits(units, currencyCode(currency));

const ratesOf = (rates: Record<string, string>): CurrencyRates => ({
    base: 'USD',
    timestamp: 1,
    fetchedAt: 1,
    stale: false,
    rates,
});

test('DSH-001 converts the totals into the default currency and sorts the per-currency balances', () => {
    expect(
        summarizeDashboard(
            [money(200_000n, 'USD'), money(-90_000n, 'EUR'), money(50_000n, 'GBP')],
            ratesOf({ USD: '1', EUR: '0.9', GBP: '0.5' }),
            'USD',
        ),
    ).toEqual({
        netTotalInBase: 20,
        owedTotalInBase: 30,
        owingTotalInBase: 10,
        owedEntries: [
            { currency: 'USD', netBalance: 20 },
            { currency: 'GBP', netBalance: 5 },
        ],
        oweEntries: [{ currency: 'EUR', netBalance: -9 }],
    });
});

test('keeps a debt below one minor unit and drops an exact zero', () => {
    const summary = summarizeDashboard(
        [money(40n, 'CHF'), money(0n, 'GBP'), money(-205_000n, 'USD')],
        ratesOf({ CHF: '1' }),
        'USD',
    );

    expect(summary.owedEntries).toEqual([{ currency: 'CHF', netBalance: 0.004 }]);
    expect(summary.oweEntries).toEqual([{ currency: 'USD', netBalance: -20.5 }]);
});

test('leaves out a currency without a usable rate and an invalid default currency', () => {
    expect(
        summarizeDashboard(
            [money(30_000n, 'USD'), money(10_000n, 'EUR')],
            ratesOf({ EUR: 'oops' }),
            'nope',
        ),
    ).toMatchObject({ netTotalInBase: 3, owedTotalInBase: 3, owingTotalInBase: 0 });
});
