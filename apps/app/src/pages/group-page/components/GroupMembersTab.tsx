import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Badge, Card, Flex, Text } from '@radix-ui/themes';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { buildGroupInviteLink } from 'helpers/url';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import GroupRoleBadge from 'basics/GroupRoleBadge';

interface Props {
    group: Group;
}

const GroupMembersTab = ({ group }: Props) => {
    const { t } = useTranslation('group');
    const user = useSelfUser();
    const inviteLink = buildGroupInviteLink({ inviteToken: group.inviteToken });

    return (
        <Flex direction="column" gap="2">
            {group.members.map(member => {
                const isCurrentUser = member.user.id === user?.id;
                const isOwner = member.user.id === group.creator.id;

                return (
                    <Card key={member.user.id} size="2">
                        <Flex align="center" justify="between" gap="3">
                            <Flex align="center" gap="3">
                                <Avatar
                                    size="3"
                                    radius="full"
                                    src={member.user.picture || ''}
                                    alt={member.user.displayName}
                                    fallback={member.user.displayName?.charAt(0)}
                                />
                                <Flex direction="column" gap="1">
                                    <Flex align="center" gap="2">
                                        <Text weight="medium" size="2">
                                            {member.user.displayName}
                                        </Text>
                                        <GroupRoleBadge isOwner={isOwner} />
                                        {isCurrentUser && (
                                            <Badge
                                                size="1"
                                                color={PROP_COLOR.accent}
                                                variant="soft"
                                            >
                                                {t('page.membersTab.you')}
                                            </Badge>
                                        )}
                                    </Flex>
                                    <Text size="1" color={PROP_COLOR.neutral} truncate>
                                        {member.user.email}
                                    </Text>
                                </Flex>
                            </Flex>
                        </Flex>
                    </Card>
                );
            })}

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

export default GroupMembersTab;
