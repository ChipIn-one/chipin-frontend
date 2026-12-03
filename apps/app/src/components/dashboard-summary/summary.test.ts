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
    ).toMatchObject({
        netTotalInBase: money(200_000n, 'USD'),
        owedTotalInBase: money(300_000n, 'USD'),
        owingTotalInBase: money(100_000n, 'USD'),
        owedEntries: [money(200_000n, 'USD'), money(50_000n, 'GBP')],
        oweEntries: [money(-90_000n, 'EUR')],
    });
});

test('keeps a debt below one minor unit and drops an exact zero', () => {
    const summary = summarizeDashboard(
        [money(40n, 'CHF'), money(0n, 'GBP'), money(-205_000n, 'USD')],
        ratesOf({ CHF: '1' }),
        'USD',
    );

    expect(summary.owedEntries).toEqual([money(40n, 'CHF')]);
    expect(summary.oweEntries).toEqual([money(-205_000n, 'USD')]);
});

test('leaves out a currency without a usable rate and an invalid default currency', () => {
    expect(
        summarizeDashboard(
            [money(30_000n, 'USD'), money(10_000n, 'EUR')],
            ratesOf({ EUR: 'oops' }),
            'nope',
        ),
    ).toMatchObject({
        netTotalInBase: money(30_000n, 'USD'),
        owedTotalInBase: money(30_000n, 'USD'),
        owingTotalInBase: money(0n, 'USD'),
    });
});
