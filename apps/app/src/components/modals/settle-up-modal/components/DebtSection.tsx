import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import {
    ArrowDownLeftIcon,
    ArrowUpRightIcon,
    ChevronDownIcon,
    ChevronRightIcon,
    ChevronUpIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { legacyAmountFromMoney } from 'entities/balance';

import { Amount, UserAvatar } from 'basics';
import { Button } from 'basics/buttons';

import type { DebtOption } from '../internal';

import styles from './DebtSection.module.css';

const COLLAPSED_DEBT_COUNT = 3;

interface Props {
    debts: DebtOption[];
    isExpanded: boolean;
    isUserOwing: boolean;
    onToggle: () => void;
    onSelect: (debt: DebtOption) => void;
}

const DebtSection = ({ debts, isExpanded, isUserOwing, onToggle, onSelect }: Props) => {
    const { t } = useTranslation('group');

    if (debts.length === 0) {
        return null;
    }

    const visibleDebts = isExpanded ? debts : debts.slice(0, COLLAPSED_DEBT_COUNT);
    const hiddenDebtCount = debts.length - visibleDebts.length;
    const hasCollapsibleDebts = debts.length > COLLAPSED_DEBT_COUNT;
    const color = isUserOwing ? PROP_COLOR.debtOwing : PROP_COLOR.debtOwed;
    const DirectionIcon = isUserOwing ? ArrowUpRightIcon : ArrowDownLeftIcon;

    return (
        <Flex direction="column" gap="2">
            <Flex align="center" gap="2" px="2" mb="1">
                <Text color={color} asChild>
                    <DirectionIcon size={18} />
                </Text>
                <Text size="3" weight="bold" color={color}>
                    {t(
                        isUserOwing
                            ? 'group:page.settleUp.youOwe'
                            : 'group:page.settleUp.owedToYou',
                    )}
                </Text>
            </Flex>

            {visibleDebts.map(debt => (
                <Button
                    key={`${debt.user.id}-${debt.balance.net.currency}`}
                    className={styles.debtButton}
                    variant="secondary"
                    fullWidth
                    onClick={() => onSelect(debt)}
                >
                    <Flex align="center" justify="between" gap="3" width="100%">
                        <Flex align="center" gap="3" minWidth="0">
                            <UserAvatar user={debt.user} size="3" decorative />
                            <Text weight="bold" size="2" truncate>
                                {debt.user.displayName}
                            </Text>
                        </Flex>

                        <Flex align="center" gap="2" flexShrink="0">
                            <Text weight="bold" size="3" color={color}>
                                <Amount
                                    value={legacyAmountFromMoney(debt.balance.net)}
                                    tokenCode={debt.balance.net.currency}
                                    precision={2}
                                    type="summary"
                                />
                            </Text>
                            <ChevronRightIcon size={18} />
                        </Flex>
                    </Flex>
                </Button>
            ))}

            {hasCollapsibleDebts && (
                <Button
                    variant="secondary"
                    fullWidth
                    leadingIcon={
                        isExpanded ? (
                            <ChevronUpIcon aria-hidden="true" />
                        ) : (
                            <ChevronDownIcon aria-hidden="true" />
                        )
                    }
                    onClick={onToggle}
                >
                    {isExpanded
                        ? t('group:page.settleUp.showLess')
                        : t('group:page.settleUp.showMore', { count: hiddenDebtCount })}
                </Button>
            )}
        </Flex>
    );
};

export { DebtSection };
