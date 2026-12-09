import type { ReactNode } from 'react';

import type { Group } from 'entities/groups';
import type { Money } from 'shared/money';

import { Avatar } from 'basics/avatar';

import { OwnDebtAmount } from './OwnDebtAmount';
import { RecipeRow, type RecipeTargetOrControls } from './RecipeRow';

interface GroupRowOwnProps {
    group: Pick<Group, 'coverUrl' | 'id' | 'name'>;
    /** Secondary line, such as the member count. */
    description?: ReactNode;
    /** The viewer's net in this group; omit to show no amount. */
    balance?: { amount: Money; currency: string };
    /**
     * A ready, non-interactive trailing amount in place of `balance` (the Home pane rows show the
     * DSH-001 group net: compact, `~`, `N/A`); unlike `trailing` it keeps the row's target.
     */
    amount?: ReactNode;
    isSelected?: boolean;
}

/** `trailing` replaces the balance (a "Settled" badge, a button); a row with it has no target. */
type Props = GroupRowOwnProps & RecipeTargetOrControls<'trailing'>;

/** One group (#1008 recipe): cover, name (primary text), the viewer's balance with its words. */
const GroupRow = ({
    group,
    description,
    balance,
    amount,
    trailing,
    isSelected,
    ...target
}: Props) => (
    <RecipeRow
        {...target}
        isSelected={isSelected}
        leading={
            <Avatar
                kind="group"
                name={group.name}
                src={group.coverUrl}
                seed={group.id}
                decorative
            />
        }
        title={group.name}
        description={description}
        trailing={
            trailing ??
            amount ??
            (balance ? <OwnDebtAmount amount={balance.amount} currency={balance.currency} /> : null)
        }
    />
);

export { GroupRow };
