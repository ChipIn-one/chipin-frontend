import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text, VisuallyHidden } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { GROUP_NET_CONVERSION_STATES } from 'constants/groups';
import { ROUTES } from 'constants/routes';
import { sign } from 'shared/money';
import type { GroupCardViewModel } from 'store/groupsSelectors';
import { useUiPrefsStore } from 'store/ui-prefs';

import { Avatar } from 'basics/avatar';
import { Badge } from 'basics/badges';
import { Card } from 'basics/card';
import { Amount } from 'basics/numbers';

import styles from './GroupCard.module.css';

interface Props {
    model: GroupCardViewModel;
    isSelected?: boolean;
}

const GroupCard = ({ model, isSelected = false }: Props) => {
    const setLastGroupId = useUiPrefsStore(state => state.setLastGroupId);
    const { t } = useTranslation('dashboard');
    const { t: tCommon } = useTranslation('common');
    const { group } = model;

    let amountColor: (typeof PROP_COLOR)['debtOwed' | 'debtOwing' | 'debtSettled'] =
        PROP_COLOR.debtSettled;

    if (model.netAmount !== null && sign(model.netAmount) > 0) {
        amountColor = PROP_COLOR.debtOwed;
    } else if (model.netAmount !== null && sign(model.netAmount) < 0) {
        amountColor = PROP_COLOR.debtOwing;
    }

    const directionAmount =
        model.netAmount ?? (model.activeCurrencyCount === 1 ? model.sourceCurrencyBalance : null);
    const directionSign = directionAmount === null ? 0 : sign(directionAmount);
    const directionLabel =
        !model.isSettled && directionSign !== 0
            ? tCommon(directionSign > 0 ? 'balances.youAreOwed' : 'balances.youOwe')
            : null;

    let secondaryBadge = null;

    if (
        !model.isSettled &&
        model.activeCurrencyCount === 1 &&
        model.sourceCurrencyBalance &&
        model.sourceCurrencyBalance.currency !== model.netCurrency
    ) {
        secondaryBadge = (
            <Badge>
                <Amount
                    money={model.sourceCurrencyBalance}
                    tokenCode={model.sourceCurrencyBalance.currency}
                    precision={2}
                    type="summary"
                />
            </Badge>
        );
    } else if (!model.isSettled && model.activeCurrencyCount > 1) {
        secondaryBadge = (
            <Badge>{t('groupsCard.currencies', { count: model.activeCurrencyCount })}</Badge>
        );
    }

    return (
        <Card
            as="link"
            to={`${ROUTES.GROUP}/${group.id}`}
            onClick={() => setLastGroupId(group.id)}
            aria-current={isSelected ? 'page' : undefined}
            className={styles.root}
            data-selected={isSelected || undefined}
        >
            <Flex align="center" gap="3" width="100%" minWidth="0">
                <Avatar
                    kind="group"
                    name={group.name}
                    src={group.coverUrl}
                    seed={group.id}
                    decorative
                />
                <Flex direction="column" gap="1" minWidth="0" flexGrow="1" flexShrink="1">
                    <Text size="3" weight="bold" truncate>
                        {group.name}
                    </Text>
                    <Text size="1" color={PROP_COLOR.neutral} truncate>
                        {t('groupsCard.members', { count: group.members.length })}
                    </Text>
                </Flex>
                <Flex direction="column" align="end" gap="1" flexShrink="0" maxWidth="48%">
                    {model.isSettled ? (
                        <Badge>{t('groupsCard.settled')}</Badge>
                    ) : (
                        <>
                            <Text
                                size="3"
                                weight="bold"
                                color={amountColor}
                                as="span"
                                align="right"
                            >
                                {model.netAmount === null ? (
                                    <>
                                        {t('groupsCard.unavailable')}
                                        {directionLabel && (
                                            <VisuallyHidden>{directionLabel}</VisuallyHidden>
                                        )}
                                    </>
                                ) : (
                                    <>
                                        <Amount
                                            money={model.netAmount}
                                            customPrefix={
                                                model.conversionState ===
                                                GROUP_NET_CONVERSION_STATES.CONVERTED
                                                    ? '~'
                                                    : undefined
                                            }
                                            tokenCode={model.netCurrency}
                                            precision={2}
                                            type="summary"
                                        />
                                        {directionLabel && (
                                            <VisuallyHidden>{directionLabel}</VisuallyHidden>
                                        )}
                                    </>
                                )}
                            </Text>
                            {secondaryBadge}
                        </>
                    )}
                </Flex>
            </Flex>
        </Card>
    );
};

export { GroupCard };
