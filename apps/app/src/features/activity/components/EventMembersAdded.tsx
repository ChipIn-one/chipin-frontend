import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Text } from '@radix-ui/themes';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GroupActivityEvent } from 'entities/activity';
import { isUserTime24H } from 'entities/users';
import { useSelfUser, useUserSetting } from 'hooks/useSelfUser';

import { RelativeTime } from 'basics';
import { joinFriendNames } from 'components/friend-picker';

import { EventFrame } from './activity-event/EventFrame';
import { EventActorInlineAvatar, EventIcon } from './activity-event/EventIcon';

interface Props {
    event: GroupActivityEvent;
}

/**
 * One `MEMBERS_ADDED` entry for the whole request (#1101 board 4 b): "You added Jordan and Sam",
 * then the group and the time on the meta line ("Lisbon trip · just now").
 */
const EventMembersAdded = ({ event }: Props) => {
    const isTime24H = useUserSetting(isUserTime24H);
    const self = useSelfUser();
    const { t } = useTranslation('activity');
    const isSelfActor = self !== null && event.actorUserId === self.id;
    const members = joinFriendNames(
        (event.metadata.targetUsers ?? []).map(user => user.displayName),
        parts => t('event.namesAnd', parts),
    );
    const actor = event.actorSnapshot.displayName;
    const groupName = event.metadata.groupName;
    let title: string;

    if (isSelfActor) {
        title = members
            ? t('event.membersAddedByYouDescription', { members })
            : t('event.membersAddedByYouUnnamedDescription');
    } else {
        title = members
            ? t('event.membersAddedDescription', { actor, members })
            : t('event.membersAddedUnnamedDescription', { actor });
    }

    return (
        <EventFrame>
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
                    <Flex direction="column" gap="1" minWidth="0">
                        <Text size="3" as="p">
                            {title}
                        </Text>
                        <Text size="2" as="p" color={PROP_COLOR.neutral}>
                            {groupName ? `${groupName} · ` : null}
                            <RelativeTime createdAt={event.createdAt} isTime24H={isTime24H} />
                        </Text>
                    </Flex>
                </Flex>
            </Flex>
        </EventFrame>
    );
};

export { EventMembersAdded };
