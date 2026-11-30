import { PROP_COLOR } from '@chipin/tokens/theme';
import { Button } from '@radix-ui/themes';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { buildGroupInviteLink } from 'helpers/url';
import { useSelfUser } from 'hooks/useSelfUser';
import { selectMemberBalancePartition } from 'store/groupsSelectors';

import { BalanceSummaryText } from 'basics/BalanceSummaryText';
import { NoGroupMembersEmptyState } from 'basics/empty-states';
import { List } from 'basics/list';
import { MemberRow } from 'components/list-rows';
import { SettleUpModal } from 'components/modals/settle-up-modal';

import GroupInviteEmptyState from './GroupInviteEmptyState';

interface Props {
    group: Group;
    showInviteOnboarding: boolean;
}

const GroupBalancesTab = ({ group, showInviteOnboarding }: Props) => {
    const { t } = useTranslation('group');
    const user = useSelfUser();

    const otherMembers = group.members.filter(member => member.user.id !== user?.id);
    const inviteLink = buildGroupInviteLink({ inviteToken: group.inviteToken });

    if (showInviteOnboarding) {
        return <GroupInviteEmptyState group={group} />;
    }

    if (otherMembers.length === 0) {
        return (
            <NoGroupMembersEmptyState
                action={
                    <Button size="2" variant="soft" color={PROP_COLOR.accent} asChild>
                        <a href={inviteLink} target="_blank" rel="noreferrer">
                            <UserPlusIcon size={14} />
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
                    description={
                        <BalanceSummaryText
                            balances={selectMemberBalancePartition(member)}
                            size="1"
                            align="left"
                        />
                    }
                    trailing={
                        <SettleUpModal source="group" group={group} memberId={member.user.id} />
                    }
                />
            ))}
        </List>
    );
};

export { GroupBalancesTab };
