import { useState } from 'react';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group, GroupMember } from 'entities/groups';
import { useSelfUser } from 'hooks/useSelfUser';
import { selectMemberBalancePartition } from 'store/groupsSelectors';

import { BalanceText } from 'basics/balance-text';
import { Button } from 'basics/buttons';
import { List } from 'basics/list';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { MemberRow, OwnDebtAmount } from 'components/list-rows';
import { SettleUpModal } from 'components/modals/settle-up-modal';

import { GroupInviteSheet } from './GroupInviteSheet';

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
 * A pane row's trailing (#1235): a debt in one currency is the amount with its words under it; a
 * member settled up, or with debts in more than one currency, keeps the exact balance lines.
 */
const PaneBalance = ({ member }: { member: GroupMember }) => {
    const partition = selectMemberBalancePartition(member);
    const debts = [...partition.owed, ...partition.owe];
    const [onlyDebt] = debts;

    return debts.length === 1 && onlyDebt ? (
        <OwnDebtAmount amount={onlyDebt} currency={onlyDebt.currency} />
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
