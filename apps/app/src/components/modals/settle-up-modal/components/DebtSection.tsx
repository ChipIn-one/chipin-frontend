import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { ArrowDownLeftIcon, ArrowUpRightIcon, ChevronDownIcon, ChevronUpIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { legacyAmountFromMoney } from 'entities/balance';
import { minorUnits } from 'shared/money';

import { Amount } from 'basics';
import { Avatar } from 'basics/avatar';
import { Button } from 'basics/buttons';
import { List, ListRow, RowAmount, RowValue } from 'basics/list';

import type { DebtOption } from '../internal';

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

            {/* The header above says the direction in words for every row of this list. */}
            <List dividerInset="leading">
                {visibleDebts.map(debt => (
                    <ListRow
                        key={`${debt.user.id}-${debt.balance.net.currency}`}
                        as="button"
                        leading={
                            <Avatar
                                name={debt.user.displayName}
                                src={debt.user.picture}
                                seed={debt.user.id}
                                decorative
                            />
                        }
                        title={debt.user.displayName}
                        trailing={
                            <>
                                <RowAmount
                                    tone={isUserOwing ? 'owing' : 'owed'}
                                    amount={
                                        <Amount
                                            value={legacyAmountFromMoney(debt.balance.net)}
                                            tokenCode={debt.balance.net.currency}
                                            precision={minorUnits(debt.balance.net.currency)}
                                            type="summary"
                                        />
                                    }
                                />
                                <RowValue hasChevron />
                            </>
                        }
                        onClick={() => onSelect(debt)}
                    />
                ))}
            </List>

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
