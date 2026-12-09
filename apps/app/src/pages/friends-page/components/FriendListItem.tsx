import type { ReactNode } from 'react';

import type { Balance } from 'entities/balance';
import type { KnownUser } from 'entities/users';

import { FriendRow } from 'components/list-rows';

import { FriendActionsDropdown } from './FriendActionsDropdown';

interface Props {
    friend: KnownUser;
    balance: Balance;
    /** The secondary line (desktop: "2 currencies" for a friend with several balances). */
    description?: ReactNode;
}

/** A friend with the viewer's balance in this currency, its words and the actions menu. */
const FriendListItem = ({ friend, balance, description }: Props) => (
    <FriendRow
        user={friend.user}
        description={description}
        balance={{ amount: balance.net, currency: balance.net.currency }}
        actions={<FriendActionsDropdown friend={friend} balance={balance} />}
    />
);

export { FriendListItem };
