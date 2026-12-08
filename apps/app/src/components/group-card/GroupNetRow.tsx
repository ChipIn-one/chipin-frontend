import { useTranslation } from 'react-i18next';

import { GROUP_NET_CONVERSION_STATES } from 'constants/groups';
import { ROUTES } from 'constants/routes';
import { cx } from 'helpers/cx';
import type { GroupCardViewModel } from 'store/groupsSelectors';

import { RowAmount } from 'basics/list';
import { Amount } from 'basics/numbers';
import { GroupRow } from 'components/list-rows';

import { getGroupNetView } from './groupNet';

import styles from './GroupNetRow.module.css';

interface Props {
    model: GroupCardViewModel;
}

const ROW_TONE = { owed: 'owed', owe: 'owing', settled: 'settled' } as const;

/**
 * One group as a row of the Home supporting pane (#1235, DSH-031): the `GroupRow` recipe, a link
 * to the group, with the group card's DSH-001 net (compact, `~` when converted, `N/A`, debt
 * colour and direction words) and its secondary currency indicator as the second line. A settled
 * group shows `Settled` and no zero amount (DSH-002).
 */
const GroupNetRow = ({ model }: Props) => {
    const { t } = useTranslation('dashboard');
    const { t: tCommon } = useTranslation('common');
    const { group } = model;
    const { tone, direction, secondary } = getGroupNetView(model);

    const amount = model.isSettled ? (
        <RowAmount tone="settled" amount={t('groupsCard.settled')} />
    ) : (
        <RowAmount
            tone={ROW_TONE[tone]}
            word={
                direction === null ? undefined : (
                    // Its own debt colour: with an `N/A` net the row tone is neutral (DSH-001).
                    <span className={cx(styles.word, styles[direction])} data-tone={direction}>
                        {tCommon(direction === 'owed' ? 'balances.youAreOwed' : 'balances.youOwe')}
                    </span>
                )
            }
            amount={
                model.netAmount === null ? (
                    t('groupsCard.unavailable')
                ) : (
                    <Amount
                        money={model.netAmount}
                        customPrefix={
                            model.conversionState === GROUP_NET_CONVERSION_STATES.CONVERTED
                                ? '~'
                                : undefined
                        }
                        tokenCode={model.netCurrency}
                        type="summary"
                    />
                )
            }
        />
    );

    const description =
        secondary === null ? undefined : secondary.kind === 'source' ? (
            <Amount money={secondary.money} tokenCode={secondary.money.currency} type="summary" />
        ) : (
            t('groupsCard.currencies', { count: secondary.count })
        );

    return (
        <GroupRow
            group={group}
            description={description}
            amount={amount}
            to={`${ROUTES.GROUP}/${group.id}`}
        />
    );
};

export { GroupNetRow };
