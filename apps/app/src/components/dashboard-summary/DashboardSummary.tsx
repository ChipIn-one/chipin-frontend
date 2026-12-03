import { useMemo, useState } from 'react';
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EMPTY_CURRENCY_RATES, useCurrencyRatesQuery } from 'entities/currency-rates';
import type { DashboardBalances } from 'entities/dashboard';
import { useDashboardBalancesQuery } from 'entities/dashboard';
import { userCurrency } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';
import { isZero } from 'shared/money';

import { BalanceSummaryCard } from 'basics/balance-summary-card';
import { BalanceText } from 'basics/balance-text';
import { Button } from 'basics/buttons';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { OutboxBalanceCaption } from 'components/outbox-balance-caption';

import { summarizeDashboard } from './summary';

interface Props {
    isLoading?: boolean;
    hasExpenseHistory?: boolean;
}

const SUMMARY_DETAILS_ID = 'dashboard-balance-summary-details';
const NO_BALANCES: DashboardBalances = [];

/**
 * The dashboard balance (#1012 BalanceSummaryCard): "Total balance" with the net in the default
 * currency as the hero, the converted split, and the per-currency balances (BAL-022) behind
 * "Show balance details". A zero net shows no total (DSH-012).
 */
const DashboardSummary = ({ isLoading = false, hasExpenseHistory = false }: Props) => {
    const { t } = useTranslation('dashboard');
    const [isExpanded, setIsExpanded] = useState(false);
    const defaultCurrency = useUserSetting(userCurrency);
    const { data: balances = NO_BALANCES } = useDashboardBalancesQuery();
    const { data: currencyRates = EMPTY_CURRENCY_RATES } = useCurrencyRatesQuery();
    const { netTotalInBase, owedTotalInBase, owingTotalInBase, owedEntries, oweEntries } = useMemo(
        () => summarizeDashboard(balances, currencyRates, defaultCurrency),
        [balances, currencyRates, defaultCurrency],
    );
    const hasDetails = owedEntries.length > 0 || oweEntries.length > 0;

    if (isLoading) {
        return <BalanceSummaryCard isLoading />;
    }

    // §3: the caption is a sibling of the card, shown only with unsent operations.
    if (isZero(netTotalInBase) && !hasDetails) {
        return (
            <>
                {hasExpenseHistory ? <EmptyStatePreset name="noDebts" /> : null}
                <OutboxBalanceCaption />
            </>
        );
    }

    // DSH-012: opposing debts that net to zero keep the split and the details, not the total.
    const isNetZero = isZero(netTotalInBase);
    // No converted total at all (rates loading, or no rate for any debt): no "0 USD" split; the
    // per-currency balances are the summary, shown open.
    const isUnconverted = isZero(owedTotalInBase) && isZero(owingTotalInBase);
    const isDetailsShown = isUnconverted || isExpanded;

    return (
        <>
            <BalanceSummaryCard
                label={isNetZero ? undefined : t('summary.totalBalance')}
                balance={
                    isNetZero ? undefined : { amount: netTotalInBase, currency: defaultCurrency }
                }
                split={
                    isUnconverted
                        ? undefined
                        : {
                              owed: owedTotalInBase,
                              owing: owingTotalInBase,
                              currency: defaultCurrency,
                          }
                }
            >
                {isUnconverted ? null : (
                    <span>
                        <Button
                            variant="tertiary"
                            size="sm"
                            aria-expanded={isExpanded}
                            aria-controls={SUMMARY_DETAILS_ID}
                            leadingIcon={isExpanded ? <ChevronUpIcon /> : <ChevronDownIcon />}
                            onClick={() => setIsExpanded(expanded => !expanded)}
                        >
                            {t(
                                isExpanded
                                    ? 'summary.hideBalanceDetails'
                                    : 'summary.showBalanceDetails',
                            )}
                        </Button>
                    </span>
                )}
                {isDetailsShown ? (
                    <BalanceText
                        id={SUMMARY_DETAILS_ID}
                        owed={owedEntries}
                        owe={oweEntries}
                        size="body-sm"
                    />
                ) : null}
            </BalanceSummaryCard>
            <OutboxBalanceCaption />
        </>
    );
};

export { DashboardSummary };
