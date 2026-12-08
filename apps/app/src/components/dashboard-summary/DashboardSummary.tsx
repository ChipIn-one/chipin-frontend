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

import styles from './DashboardSummary.module.css';

interface Props {
    isLoading?: boolean;
    hasExpenseHistory?: boolean;
}

const SUMMARY_DETAILS_ID = 'dashboard-balance-summary-details';
const NO_BALANCES: DashboardBalances = [];

/**
 * The dashboard balance (#1012 BalanceSummaryCard, #437): "Across all groups" with the net in the
 * default currency as the hero and its direction words, the converted split in the debt colours,
 * and the per-currency balances (BAL-022) behind "Show balance details". Opposing debts that net
 * to zero show a neutral zero hero ("debts cancel out overall"); no debt at all shows no card.
 * An amount an exchange rate contributed to starts with `~` (#437, the GroupCard rule); no amount
 * shows a sign: the colour and the words carry the direction.
 */
const DashboardSummary = ({ isLoading = false, hasExpenseHistory = false }: Props) => {
    const { t } = useTranslation('dashboard');
    const { t: tCommon } = useTranslation('common');
    const [isExpanded, setIsExpanded] = useState(false);
    const defaultCurrency = useUserSetting(userCurrency);
    const { data: balances = NO_BALANCES } = useDashboardBalancesQuery();
    const { data: currencyRates = EMPTY_CURRENCY_RATES } = useCurrencyRatesQuery();
    const {
        netTotalInBase,
        owedTotalInBase,
        owingTotalInBase,
        hasUnconverted,
        isNetConverted,
        isOwedConverted,
        isOwingConverted,
        owedEntries,
        oweEntries,
    } = useMemo(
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

    // No converted total at all (rates loading, or no rate for any debt), or a converted net of
    // zero while some debt has no rate (DSH-012: a zero hero would read "settled up" or "debts
    // cancel out overall" with that debt open): no hero or split; the per-currency balances are
    // the summary, shown open.
    const isUnconverted =
        (isZero(owedTotalInBase) && isZero(owingTotalInBase)) ||
        (isZero(netTotalInBase) && hasUnconverted);
    // #437: opposing debts that net to zero (all converted, see above) show a neutral "0" hero
    // with its own words, never the settled caption, plus the split and the details.
    const isNetZero = isZero(netTotalInBase);
    const isDetailsShown = isUnconverted || isExpanded;

    return (
        <>
            <BalanceSummaryCard
                label={isUnconverted ? undefined : t('summary.totalBalance')}
                balance={
                    isUnconverted
                        ? undefined
                        : { amount: netTotalInBase, currency: defaultCurrency }
                }
                caption={isNetZero ? tCommon('balances.netZeroOverall') : undefined}
                split={
                    isUnconverted
                        ? undefined
                        : {
                              owed: owedTotalInBase,
                              owing: owingTotalInBase,
                              currency: defaultCurrency,
                          }
                }
                splitTone="debt"
                amountType="summary"
                approx={{ hero: isNetConverted, owed: isOwedConverted, owing: isOwingConverted }}
                hasOwedSign={false}
            >
                {isUnconverted ? null : (
                    <span>
                        <Button
                            className={styles.detailsToggle}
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
