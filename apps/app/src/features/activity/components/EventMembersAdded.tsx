import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Text } from '@radix-ui/themes';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GroupActivityEvent } from 'entities/activity';
import { isUserTime24H } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';

import { RelativeTime } from 'basics';

import { EventFrame } from './activity-event/EventFrame';
import { EventActorInlineAvatar, EventIcon } from './activity-event/EventIcon';

interface Props {
    event: GroupActivityEvent;
}

const EventMembersAdded = ({ event }: Props) => {
    const isTime24H = useUserSetting(isUserTime24H);
    const { t } = useTranslation('activity');
    const members = (event.metadata.targetUsers ?? []).map(user => user.displayName).join(', ');

    return (
        <EventFrame>
            <Flex justify="between" align="center" gap="3">
                <Flex gap="4" align="center" minWidth="0">
                    <EventIcon event={event} isActorInText>
                        <Avatar
                            size="4"
                            variant="soft"
                            color={PROP_COLOR.success}
                            fallback={<UserPlusIcon size={20} />}
                        />
                    </EventIcon>
                    <Flex gap="2" align="center" minWidth="0">
                        <EventActorInlineAvatar event={event} isActorInText />
                        <Text size="3" as="p">
                            {members
                                ? t('event.membersAddedDescription', {
                                      actor: event.actorSnapshot.displayName,
                                      members,
                                      group: event.metadata.groupName,
                                  })
                                : t('event.membersAddedUnnamedDescription', {
                                      actor: event.actorSnapshot.displayName,
                                      group: event.metadata.groupName,
                                  })}
                        </Text>
                    </Flex>
                </Flex>

                <RelativeTime createdAt={event.createdAt} isTime24H={isTime24H} />
            </Flex>
        </EventFrame>
    );
};

export { EventMembersAdded };
