import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { ChevronRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GROUP_NET_CONVERSION_STATES } from 'constants/groups';
import { ROUTES } from 'constants/routes';
import { getBalanceDirection } from 'helpers/currencies';
import { cx } from 'helpers/cx';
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

    // #437: the net takes the same debt tokens as the dashboard summary (one red, one green, a
    // neutral zero) and shows its direction words under it, not only to a screen reader.
    const amountTone = model.netAmount === null ? 'settled' : getBalanceDirection(model.netAmount);
    const directionAmount =
        model.netAmount ?? (model.activeCurrencyCount === 1 ? model.sourceCurrencyBalance : null);
    const directionKind =
        directionAmount === null ? 'settled' : getBalanceDirection(directionAmount);
    const direction = !model.isSettled && directionKind !== 'settled' ? directionKind : null;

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
                            <span
                                className={cx(styles.amount, styles[amountTone])}
                                data-tone={amountTone}
                            >
                                {model.netAmount === null ? (
                                    t('groupsCard.unavailable')
                                ) : (
                                    <Amount
                                        money={model.netAmount}
                                        customPrefix={
                                            model.conversionState ===
                                            GROUP_NET_CONVERSION_STATES.CONVERTED
                                                ? '~'
                                                : undefined
                                        }
                                        tokenCode={model.netCurrency}
                                        type="summary"
                                    />
                                )}
                            </span>
                            {direction ? (
                                <span className={cx(styles.direction, styles[direction])}>
                                    {tCommon(
                                        direction === 'owed'
                                            ? 'balances.youAreOwed'
                                            : 'balances.youOwe',
                                    )}
                                </span>
                            ) : null}
                            {secondaryBadge}
                        </>
                    )}
                </Flex>
                <ChevronRightIcon className={styles.chevron} aria-hidden data-chevron />
            </Flex>
        </Card>
    );
};

export { GroupCard };
