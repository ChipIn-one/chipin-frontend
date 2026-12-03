import { PROP_COLOR } from '@chipin/tokens/theme';
import { useTranslation } from 'react-i18next';

import type { FriendUser } from 'api/chipin.types';
import { legacyAmountFromMoney } from 'entities/balance';
import { minorUnits, type Money } from 'shared/money';

import { Amount } from 'basics';
import { Avatar } from 'basics/avatar';
import { List, ListRow, RowAmount } from 'basics/list';

import type { SettlementUser } from '../types';

interface Props {
    friend: FriendUser;
    summaryUser: SettlementUser;
    isFriendPayer: boolean;
    /** The exact debt, shown in its currency's minor units; below one minor unit it shows as "< 0.01" (USD). */
    amount: Money;
    color: typeof PROP_COLOR.debtOwed | typeof PROP_COLOR.debtOwing;
}

/** The debt being settled as one list row: who owes whom in words, the amount in its debt colour. */
const SettlementDebtSummary = ({ friend, summaryUser, isFriendPayer, amount, color }: Props) => {
    const { t } = useTranslation('friends');

    return (
        <List data-debt-summary="">
            <ListRow
                height="double"
                isTitleWrapped
                leading={
                    <Avatar
                        name={summaryUser.displayName}
                        src={summaryUser.picture}
                        seed={summaryUser.id}
                        decorative
                    />
                }
                title={t(isFriendPayer ? 'friends:settleUp.owedToYou' : 'friends:settleUp.youOwe', {
                    name: friend.displayName,
                })}
                trailing={
                    <RowAmount
                        tone={color === PROP_COLOR.debtOwing ? 'owing' : 'owed'}
                        amount={
                            <Amount
                                value={legacyAmountFromMoney(amount)}
                                tokenCode={amount.currency}
                                precision={minorUnits(amount.currency)}
                                type="summary"
                            />
                        }
                    />
                }
            />
        </List>
    );
};

export { SettlementDebtSummary };
