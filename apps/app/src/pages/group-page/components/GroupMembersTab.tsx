import { useId } from 'react';
import { Flex } from '@radix-ui/themes';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { buildGroupInviteLink } from 'helpers/url';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { List, ListSection, SectionHeader } from 'basics/list';
import { MemberRow } from 'components/list-rows';

interface Props {
    group: Group;
}

const GroupMembersTab = ({ group }: Props) => {
    const { t } = useTranslation('group');
    const user = useSelfUser();
    const inviteLink = buildGroupInviteLink({ inviteToken: group.inviteToken });
    const titleId = useId();

    return (
        <Flex direction="column" gap="2">
            <ListSection aria-labelledby={titleId}>
                <SectionHeader
                    id={titleId}
                    title={t('page.membersTab.title', { count: group.members.length })}
                />
                <List dividerInset="leading">
                    {group.members.map(member => (
                        <MemberRow
                            key={member.user.id}
                            user={member.user}
                            isOwner={member.user.id === group.creator.id}
                            isCurrentUser={member.user.id === user?.id}
                            description={member.user.email}
                        />
                    ))}
                </List>
            </ListSection>

            {inviteLink && (
                <Flex direction="column" mt="2">
                    <Button variant="tertiary" size="sm" leadingIcon={<UserPlusIcon />} asChild>
                        <a href={inviteLink} target="_blank" rel="noreferrer">
                            {t('page.membersTab.invitePeople')}
                        </a>
                    </Button>
                </Flex>
            )}
        </Flex>
    );
};

export { GroupMembersTab };
