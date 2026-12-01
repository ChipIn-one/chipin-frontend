import { normalizeApiMoneyAmount } from './numbers';

// The fields these helpers read: the API `BalanceEntry` and `CurrenciesRates` fit them.
interface CurrencyBalance {
    currency: string;
    netBalance: number;
}

type CurrencyRates = Record<string, number>;

export type BalanceDirection = 'owed' | 'owe' | 'settled';

// The sign rule of `displaySign` (entities/balance `balanceDirection`) for the number-based
// basics (`BalanceSummaryCard`), which cannot import entities; settled only at zero after scale-4
// rounding.
export const getBalanceDirection = (netBalance: number): BalanceDirection => {
    const normalized = normalizeApiMoneyAmount(netBalance);

    if (normalized > 0) {
        return 'owed';
    }

    if (normalized < 0) {
        return 'owe';
    }

    return 'settled';
};

export const convertCurrencyAmount = (
    amount: number,
    sourceCurrency: string,
    targetCurrency: string,
    rates: CurrencyRates,
    baseCurrency: string,
): number | null => {
    const sourceRate = sourceCurrency === baseCurrency ? 1 : rates[sourceCurrency];
    const targetRate = targetCurrency === baseCurrency ? 1 : rates[targetCurrency];

    if (!sourceRate || !targetRate) {
        return null;
    }

    return (amount / sourceRate) * targetRate;
};

export const sortBalancesByCurrency = <E extends CurrencyBalance>(
    entries: E[],
    rates: CurrencyRates,
    baseCurrency: string,
    targetCurrency: string,
): E[] =>
    entries
        .map((entry, index) => ({
            entry,
            index,
            convertedValue: convertCurrencyAmount(
                Math.abs(entry.netBalance || 0),
                entry.currency,
                targetCurrency,
                rates,
                baseCurrency,
            ),
        }))
        .sort((leftEntry, rightEntry) => {
            if (leftEntry.convertedValue === null && rightEntry.convertedValue === null) {
                return leftEntry.index - rightEntry.index;
            }

            if (leftEntry.convertedValue === null) {
                return 1;
            }

            if (rightEntry.convertedValue === null) {
                return -1;
            }

            return rightEntry.convertedValue - leftEntry.convertedValue;
        })
        .map(({ entry }) => entry);
