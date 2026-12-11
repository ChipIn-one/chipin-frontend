import { useState } from 'react';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group, GroupMember } from 'entities/groups';
import { getBalanceDirection } from 'helpers/currencies';
import { cx } from 'helpers/cx';
import { useSelfUser } from 'hooks/useSelfUser';
import type { Money } from 'shared/money';
import { selectMemberBalancePartition } from 'store/groupsSelectors';

import { BalanceText } from 'basics/balance-text';
import { Button } from 'basics/buttons';
import { List } from 'basics/list';
import { Amount } from 'basics/numbers';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { MemberRow } from 'components/list-rows';
import { SettleUpModal } from 'components/modals/settle-up-modal';

import { GroupInviteSheet } from './GroupInviteSheet';

import styles from './GroupBalancesTab.module.css';

interface Props {
    group: Group;
    /**
     * `tab` (default): the balance sentence under the name, the Owner badge and a Settle up button
     * on each row. `pane` (#1235, the desktop supporting pane): the balance as the row's trailing
     * amount with its words, no Owner badge and no per-row Settle up (the undecided #1076 A/B).
     */
    variant?: 'tab' | 'pane';
    /** The list's class: the desktop supporting pane (#1235) draws its rows on its own card. */
    listClassName?: string;
}

/**
 * One debt as a pane row's trailing (#1235): the amount on top in its debt colour, the words under
 * it, never a minus sign. In the DOM the words come first, so the row reads "You owe 15 USD".
 */
const PaneDebtAmount = ({ debt }: { debt: Money }) => {
    const { t } = useTranslation('common');
    const isOwed = getBalanceDirection(debt) === 'owed';

    return (
        <span
            className={cx(styles.debt, isOwed ? styles.owed : styles.owe)}
            data-tone={isOwed ? 'owed' : 'owing'}
        >
            {isOwed ? t('balances.youAreOwed') : t('balances.youOwe')}{' '}
            <span className={styles.amount}>
                <Amount money={debt} tokenCode={debt.currency} />
            </span>
        </span>
    );
};

/**
 * A pane row's trailing (#1235): a debt in one currency is the amount with its words under it; a
 * member settled up, or with debts in more than one currency, keeps the exact balance lines.
 */
const PaneBalance = ({ member }: { member: GroupMember }) => {
    const partition = selectMemberBalancePartition(member);
    const debts = [...partition.owed, ...partition.owe];
    const [onlyDebt] = debts;

    return debts.length === 1 && onlyDebt ? (
        <PaneDebtAmount debt={onlyDebt} />
    ) : (
        <BalanceText {...partition} align="end" />
    );
};

const GroupBalancesTab = ({ group, variant = 'tab', listClassName }: Props) => {
    const isPane = variant === 'pane';
    const { t } = useTranslation('group');
    const user = useSelfUser();

    const otherMembers = group.members.filter(member => member.user.id !== user?.id);
    const [isInviteOpen, setIsInviteOpen] = useState(false);

    if (otherMembers.length === 0) {
        return (
            <>
                <EmptyStatePreset
                    name="noGroupMembers"
                    action={
                        <Button
                            variant="tertiary"
                            size="sm"
                            leadingIcon={<UserPlusIcon />}
                            onClick={() => setIsInviteOpen(true)}
                        >
                            {t('page.membersTab.invitePeople')}
                        </Button>
                    }
                />
                <GroupInviteSheet
                    group={group}
                    open={isInviteOpen}
                    onOpenChange={setIsInviteOpen}
                />
            </>
        );
    }

    return (
        <List dividerInset="leading" className={listClassName}>
            {otherMembers.map(member => (
                <MemberRow
                    key={member.user.id}
                    user={member.user}
                    isOwner={!isPane && member.user.id === group.creator.id}
                    description={
                        isPane ? undefined : (
                            <BalanceText {...selectMemberBalancePartition(member)} />
                        )
                    }
                    trailing={
                        isPane ? (
                            <PaneBalance member={member} />
                        ) : (
                            <SettleUpModal source="group" group={group} memberId={member.user.id} />
                        )
                    }
                />
            ))}
        </List>
    );
};

export { GroupBalancesTab };
