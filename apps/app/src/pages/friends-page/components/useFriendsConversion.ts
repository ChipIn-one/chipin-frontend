import { useMemo } from 'react';

import { legacyCurrencyOrDefault } from 'entities/balance';
import {
    currencyRateLookup,
    EMPTY_CURRENCY_RATES,
    useCurrencyRatesQuery,
} from 'entities/currency-rates';
import { userCurrency } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';

/**
 * USR-014 (desktop only): what the Friends rows and Totals convert with, as the dashboard
 * (DSH-001, DSH-028): the user's default currency and the display rates. `isLoading`: the rates'
 * first load is pending; like the group cards, the converted amounts wait for it (a failed load
 * resolves it with no rates, so every other currency is `N/A`).
 */
export const useFriendsConversion = () => {
    const defaultCurrency = useUserSetting(userCurrency);
    const { data: currencyRates = EMPTY_CURRENCY_RATES, isLoading } = useCurrencyRatesQuery();

    return useMemo(
        () => ({
            defaultCurrency,
            target: legacyCurrencyOrDefault(defaultCurrency),
            currencyRates,
            rateOf: currencyRateLookup(currencyRates),
            isLoading,
        }),
        [currencyRates, defaultCurrency, isLoading],
    );
};
