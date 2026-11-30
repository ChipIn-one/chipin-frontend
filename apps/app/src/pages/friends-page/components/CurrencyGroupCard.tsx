import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { balanceDirection, legacyAmountFromMoney } from 'entities/balance';
import type { FriendCurrencyGroup } from 'entities/users';

import { List, ListSection, SectionHeader } from 'basics/list';
import { Amount } from 'basics/numbers';
import { OutboxBalanceCaption } from 'components/outbox-balance-caption';

import { FriendListItem } from './FriendListItem';

/** One currency: its net in the header (with the direction in words), then the friends list. */
const CurrencyGroupCard = ({ currency, net, friends }: FriendCurrencyGroup) => {
    const { t } = useTranslation('common');
    const direction = balanceDirection(net);
    const color =
        direction === 'settled'
            ? PROP_COLOR.debtSettled
            : direction === 'owed'
              ? PROP_COLOR.debtOwed
              : PROP_COLOR.debtOwing;
    const directionLabel =
        direction === 'settled'
            ? t('balances.settledUp')
            : t(direction === 'owed' ? 'balances.youAreOwed' : 'balances.youOwe');

    return (
        <ListSection>
            <SectionHeader
                title={
                    <Flex as="span" align="center" gap="2">
                        <Text as="span" weight="bold" color={color}>
                            {currency}
                        </Text>
                        <span>{directionLabel}</span>
                    </Flex>
                }
                total={
                    // The exact total, as the friend rows show theirs (2 decimals, no K/M).
                    <Text as="span" weight="medium" color={color}>
                        <Amount
                            value={legacyAmountFromMoney(net)}
                            tokenCode={currency}
                            precision={2}
                        />
                    </Text>
                }
            />
            <Flex direction="column" gap="2">
                <List dividerInset="leading">
                    {friends.map(({ friend, balance }) => (
                        <FriendListItem key={friend.user.id} friend={friend} balance={balance} />
                    ))}
                </List>
                {/* §3: the balances exclude unsent operations (shown only while there are some). */}
                <OutboxBalanceCaption />
            </Flex>
        </ListSection>
    );
};

export { CurrencyGroupCard };
