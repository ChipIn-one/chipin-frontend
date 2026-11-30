import { type Balance, legacyAmountFromMoney } from 'entities/balance';
import type { KnownUser } from 'entities/users';

import { FriendRow } from 'components/list-rows';

import { FriendActionsDropdown } from './FriendActionsDropdown';

interface Props {
    friend: KnownUser;
    balance: Balance;
}

/** A friend with the viewer's balance in this currency, its words and the actions menu. */
const FriendListItem = ({ friend, balance }: Props) => (
    <FriendRow
        user={friend.user}
        balance={{ amount: legacyAmountFromMoney(balance.net), currency: balance.net.currency }}
        actions={<FriendActionsDropdown friend={friend} balance={balance} />}
    />
);

export { FriendListItem };
