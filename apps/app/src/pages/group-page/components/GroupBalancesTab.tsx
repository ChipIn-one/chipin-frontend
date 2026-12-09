import { useState } from 'react';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { useSelfUser } from 'hooks/useSelfUser';
import { selectMemberBalancePartition } from 'store/groupsSelectors';

import { BalanceText } from 'basics/balance-text';
import { Button } from 'basics/buttons';
import { List } from 'basics/list';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { MemberRow } from 'components/list-rows';
import { SettleUpModal } from 'components/modals/settle-up-modal';

import { GroupInviteSheet } from './GroupInviteSheet';

interface Props {
    group: Group;
    /**
     * A Settle up button on each row (default). The desktop rail (#1098) lists the rows without
     * it: a per-row Settle up there is the undecided #1076 A/B.
     */
    hasRowActions?: boolean;
    /** The list's class: the desktop supporting pane (#1235) draws its rows on its own card. */
    listClassName?: string;
}

const GroupBalancesTab = ({ group, hasRowActions = true, listClassName }: Props) => {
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
                    isOwner={member.user.id === group.creator.id}
                    description={<BalanceText {...selectMemberBalancePartition(member)} />}
                    trailing={
                        hasRowActions ? (
                            <SettleUpModal source="group" group={group} memberId={member.user.id} />
                        ) : undefined
                    }
                />
            ))}
        </List>
    );
};

export { GroupBalancesTab };
