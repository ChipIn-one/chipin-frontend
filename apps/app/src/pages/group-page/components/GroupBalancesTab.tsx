import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { buildGroupInviteLink } from 'helpers/url';
import { useSelfUser } from 'hooks/useSelfUser';
import { selectMemberBalancePartition } from 'store/groupsSelectors';

import { BalanceText } from 'basics/balance-text';
import { Button } from 'basics/buttons';
import { List } from 'basics/list';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { MemberRow } from 'components/list-rows';
import { SettleUpModal } from 'components/modals/settle-up-modal';

interface Props {
    group: Group;
    /**
     * A Settle up button on each row (default). The desktop rail (#1098) lists the rows without
     * it: a per-row Settle up there is the undecided #1076 A/B.
     */
    hasRowActions?: boolean;
}

const GroupBalancesTab = ({ group, hasRowActions = true }: Props) => {
    const { t } = useTranslation('group');
    const user = useSelfUser();

    const otherMembers = group.members.filter(member => member.user.id !== user?.id);
    const inviteLink = buildGroupInviteLink({ inviteToken: group.inviteToken });

    if (otherMembers.length === 0) {
        return (
            <EmptyStatePreset
                name="noGroupMembers"
                action={
                    <Button variant="tertiary" size="sm" leadingIcon={<UserPlusIcon />} asChild>
                        <a href={inviteLink} target="_blank" rel="noreferrer">
                            {t('page.membersTab.invitePeople')}
                        </a>
                    </Button>
                }
            />
        );
    }

    return (
        <List dividerInset="leading">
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
