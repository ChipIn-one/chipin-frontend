import { useTranslation } from 'react-i18next';

import { legacyRatesFromDecimals } from 'entities/balance';
import { EMPTY_CURRENCY_RATES, useCurrencyRatesQuery } from 'entities/currency-rates';
import type { Group } from 'entities/groups';
import { userCurrency } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';
import { calcGroupSummary, selectGroupBalances } from 'store/groupsSelectors';

import { BalanceSummaryCard } from 'basics/balance-summary-card';
import { OutboxBalanceCaption } from 'components/outbox-balance-caption';

interface Props {
    group: Group;
    isLoading: boolean;
    /** `header`: the phone row under the group title; the side column takes the full card. */
    variant?: 'card' | 'header';
}

/** The viewer's balance in the group (#1012 BalanceHeader): the converted net and its split. */
const GroupSummary = ({ group, isLoading, variant = 'card' }: Props) => {
    const { t } = useTranslation('group');
    const defaultCurrency = useUserSetting(userCurrency);
    const { data: currencyRates = EMPTY_CURRENCY_RATES } = useCurrencyRatesQuery();
    const { netTotalInBase, owedTotalInBase, owingTotalInBase } = calcGroupSummary(
        selectGroupBalances(group),
        currencyRates.base,
        legacyRatesFromDecimals(currencyRates.rates),
        defaultCurrency,
    );
    // A settled group shows the settled hero alone (Comp-Lists "settled").
    const hasDebts = owedTotalInBase !== 0 || owingTotalInBase !== 0;

    // §3: the balance excludes unsent operations (rendered only while there are some).
    return (
        <>
            <BalanceSummaryCard
                layout={variant}
                isLoading={isLoading}
                aria-label={t('page.balanceRegion', { name: group.name })}
                label={t('page.balanceLabel', { name: group.name })}
                balance={{ amount: netTotalInBase, currency: defaultCurrency }}
                split={
                    hasDebts
                        ? {
                              owed: owedTotalInBase,
                              owing: owingTotalInBase,
                              currency: defaultCurrency,
                          }
                        : undefined
                }
            />
            <OutboxBalanceCaption />
        </>
    );
};

export { GroupSummary };
