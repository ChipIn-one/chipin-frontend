import type { ReactNode } from 'react';

import type { Money } from 'shared/money';

import { Avatar } from 'basics/avatar';

import type { MemberRowUser } from './MemberRow';
import { OwnDebtAmount } from './OwnDebtAmount';
import { RecipeRow, type RecipeTargetOrControls } from './RecipeRow';

interface FriendRowOwnProps {
    user: MemberRowUser;
    /** Secondary line, such as a shared group. */
    description?: ReactNode;
    /** The viewer's net with this friend; omit for a settled friend. */
    balance?: { amount: Money; currency: string };
}

/** `actions` (the row's menu) follow the balance; a row with them has no target. */
type Props = FriendRowOwnProps & RecipeTargetOrControls<'actions'>;

/** One friend (#1008 recipe): avatar, name (primary text), the viewer's balance with its words. */
const FriendRow = ({ user, description, balance, actions, ...target }: Props) => (
    <RecipeRow
        {...target}
        leading={<Avatar name={user.displayName} src={user.picture} seed={user.id} decorative />}
        title={user.displayName}
        description={description}
        trailing={
            balance || actions ? (
                <>
                    {balance ? (
                        <OwnDebtAmount amount={balance.amount} currency={balance.currency} />
                    ) : null}
                    {actions}
                </>
            ) : null
        }
    />
);

export { FriendRow };
