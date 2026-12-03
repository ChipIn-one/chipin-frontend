import { type Money, sign } from 'shared/money';

// The fields these helpers read: the API `BalanceEntry` and `CurrenciesRates` fit them.
interface CurrencyBalance {
    currency: string;
    netBalance: number;
}

type CurrencyRates = Record<string, number>;

export type BalanceDirection = 'owed' | 'owe' | 'settled';

// The sign rule of `displaySign` (entities/balance `balanceDirection`) for the basics
// (`BalanceSummaryCard`), which cannot import entities: settled only at exactly zero (scale 4).
export const getBalanceDirection = (net: Money): BalanceDirection => {
    const direction = sign(net);

    if (direction > 0) {
        return 'owed';
    }

    if (direction < 0) {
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
