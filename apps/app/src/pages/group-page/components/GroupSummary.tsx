import { useTranslation } from 'react-i18next';

import { legacyRatesFromDecimals } from 'entities/balance';
import { EMPTY_CURRENCY_RATES, useCurrencyRatesQuery } from 'entities/currency-rates';
import type { Group } from 'entities/groups';
import { userCurrency } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';
import { isZero } from 'shared/money';
import { calcGroupSummary, selectGroupBalances } from 'store/groupsSelectors';

import { BalanceSummaryCard } from 'basics/balance-summary-card';
import { BalanceText } from 'basics/balance-text';
import { OutboxBalanceCaption } from 'components/outbox-balance-caption';

interface Props {
    group: Group;
    isLoading: boolean;
    /** `header`: the phone row under the group title; the side column takes the full card. */
    variant?: 'card' | 'header';
}

/** The viewer's balance in the group (#1012 BalanceHeader): the converted net, its split
 * and the balances per currency. */
const GroupSummary = ({ group, isLoading, variant = 'card' }: Props) => {
    const { t } = useTranslation('group');
    const defaultCurrency = useUserSetting(userCurrency);
    const { data: currencyRates = EMPTY_CURRENCY_RATES } = useCurrencyRatesQuery();
    const { netTotalInBase, owedTotalInBase, owingTotalInBase, owedEntries, oweEntries } =
        calcGroupSummary(
            selectGroupBalances(group),
            currencyRates.base,
            legacyRatesFromDecimals(currencyRates.rates),
            defaultCurrency,
        );
    // Settled only without any debt: a currency without a rate drops out of the converted totals.
    const hasDebts = owedEntries.length > 0 || oweEntries.length > 0;
    // DSH-012, as on the dashboard: debts that net to zero (or cannot be converted) show no hero.
    const hasHero = !hasDebts || !isZero(netTotalInBase);
    const hasSplit = !isZero(owedTotalInBase) || !isZero(owingTotalInBase);
    const isHeader = variant === 'header';
    // More than one currency: the hero may leave one out (no rate), so its lines stay visible.
    const isMultiCurrency =
        new Set([...owedEntries, ...oweEntries].map(entry => entry.currency)).size > 1;
    // The per-currency balances; the phone header shows them in place of the hero, or under it
    // when the debts are in more than one currency.
    const details =
        hasDebts && (!isHeader || !hasHero || isMultiCurrency) ? (
            <BalanceText owed={owedEntries} owe={oweEntries} />
        ) : undefined;

    // §3: the balance excludes unsent operations (rendered only while there are some).
    return (
        <>
            <BalanceSummaryCard
                layout={variant}
                isLoading={isLoading}
                aria-label={t('page.balanceRegion', { name: group.name })}
                label={t('page.balanceLabel', { name: group.name })}
                balance={
                    hasHero ? { amount: netTotalInBase, currency: defaultCurrency } : undefined
                }
                split={
                    hasSplit
                        ? {
                              owed: owedTotalInBase,
                              owing: owingTotalInBase,
                              currency: defaultCurrency,
                          }
                        : undefined
                }
            >
                {details}
            </BalanceSummaryCard>
            <OutboxBalanceCaption />
        </>
    );
};

export { GroupSummary };
