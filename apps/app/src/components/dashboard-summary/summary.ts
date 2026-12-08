import {
    legacyCurrencyOrDefault,
    legacyEntryFromMoney,
    legacyRatesFromDecimals,
    partitionBalances,
    summarizeBalances,
} from 'entities/balance';
import type { CurrencyRates } from 'entities/currency-rates';
import { currencyRateLookup } from 'entities/currency-rates';
import type { DashboardBalances } from 'entities/dashboard';
import { sortBalancesByCurrency } from 'helpers/currencies';
import type { Money } from 'shared/money';

/**
 * The dashboard summary: the totals converted into `defaultCurrency` and the per-currency
 * balances, largest converted amount first, all as exact `Money` for `Amount`. `hasUnconverted`:
 * some debt has no rate, so the converted totals leave it out.
 */
export const summarizeDashboard = (
    balances: DashboardBalances,
    currencyRates: CurrencyRates,
    defaultCurrency: string,
) => {
    const { base } = currencyRates;
    const totals = summarizeBalances(
        balances,
        legacyCurrencyOrDefault(defaultCurrency),
        currencyRateLookup(currencyRates),
    );
    // Only the per-currency order still uses the number-based sort of `helpers/currencies`; the
    // balances it orders stay `Money`.
    const rates = legacyRatesFromDecimals(currencyRates.rates);
    const { owed, owe } = partitionBalances(balances, balance => balance);
    const sorted = (list: DashboardBalances): Money[] =>
        sortBalancesByCurrency(
            list.map(money => ({ ...legacyEntryFromMoney(money), money })),
            rates,
            base,
            defaultCurrency,
        ).map(entry => entry.money);

    return {
        netTotalInBase: totals.net,
        owedTotalInBase: totals.owed,
        owingTotalInBase: totals.owing,
        hasUnconverted: totals.unconverted.length > 0,
        owedEntries: sorted(owed),
        oweEntries: sorted(owe),
    };
};
