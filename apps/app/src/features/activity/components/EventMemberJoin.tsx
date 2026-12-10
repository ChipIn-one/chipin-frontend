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

interface EventMemberJoinProps {
    event: GroupActivityEvent;
}

const EventMemberJoin = ({ event }: EventMemberJoinProps) => {
    const isTime24H = useUserSetting(isUserTime24H);
    const { t } = useTranslation('activity');
    const targetUserDisplayName =
        event.metadata.targetUserDisplayName || event.actorSnapshot.displayName;
    const groupName = event.metadata.groupName;
    const isActorInText = targetUserDisplayName === event.actorSnapshot.displayName;

    return (
        <EventFrame>
            <Flex justify="between" align="center" gap="3">
                <Flex gap="4" align="center">
                    <EventIcon event={event} isActorInText={isActorInText}>
                        <Avatar
                            size="4"
                            variant="soft"
                            color={PROP_COLOR.success}
                            fallback={<UserPlusIcon size={20} />}
                        />
                    </EventIcon>
                    <Flex gap="2" align="center" minWidth="0">
                        <EventActorInlineAvatar event={event} isActorInText={isActorInText} />

                        <Text size="3" as="p">
                            <Text size="3" as="span" weight="medium">
                                {targetUserDisplayName}
                            </Text>{' '}
                            <Text size="3" as="span" color={PROP_COLOR.neutral}>
                                {t('event.memberJoinedMiddleText')}
                            </Text>{' '}
                            <Text size="3" as="span" weight="medium">
                                {groupName}
                            </Text>
                        </Text>
                    </Flex>
                </Flex>

                <RelativeTime createdAt={event.createdAt} isTime24H={isTime24H} />
            </Flex>
        </EventFrame>
    );
};

export { EventMemberJoin };
