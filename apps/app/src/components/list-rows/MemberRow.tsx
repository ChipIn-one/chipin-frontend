import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { Money } from 'shared/money';

import { Avatar } from 'basics/avatar';
import { Badge } from 'basics/badges';

import { OwnDebtAmount } from './OwnDebtAmount';
import { RecipeRow, type RecipeTargetOrControls } from './RecipeRow';

interface MemberRowUser {
    /** Seeds the initials colour. */
    id: string;
    displayName: string;
    picture?: string | null;
}

interface MemberRowOwnProps {
    user: MemberRowUser;
    /** Adds the neutral "Owner" badge after the name. */
    isOwner?: boolean;
    /** Adds the "You" badge after the name. */
    isCurrentUser?: boolean;
    /** Secondary line: e-mail, join date or a balance sentence. */
    description?: ReactNode;
    /** The viewer's net with this member; omit to show no amount. */
    balance?: { amount: Money; currency: string };
}

/** `trailing` replaces the balance (a "Settle up" or "Remove" button); a row with it has no target. */
type Props = MemberRowOwnProps & RecipeTargetOrControls<'trailing'>;

/** One group member (#1008 recipe): avatar, name (primary text) with role badges, trailing. */
const MemberRow = ({
    user,
    isOwner = false,
    isCurrentUser = false,
    description,
    balance,
    trailing,
    ...target
}: Props) => {
    const { t } = useTranslation('group');
    const badges =
        isOwner || isCurrentUser ? (
            <>
                {isOwner ? <Badge>{t('common:roles.owner')}</Badge> : null}
                {isCurrentUser ? <Badge>{t('page.membersTab.you')}</Badge> : null}
            </>
        ) : undefined;

    return (
        <RecipeRow
            {...target}
            leading={
                <Avatar name={user.displayName} src={user.picture} seed={user.id} decorative />
            }
            title={user.displayName}
            titleAddon={badges}
            description={description}
            trailing={
                trailing ??
                (balance ? (
                    <OwnDebtAmount amount={balance.amount} currency={balance.currency} />
                ) : null)
            }
        />
    );
};

export { MemberRow, type MemberRowUser };
