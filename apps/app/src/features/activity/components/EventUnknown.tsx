import { useEffect } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Text } from '@radix-ui/themes';
import * as Sentry from '@sentry/react';
import { CircleHelpIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ActivityEvent } from 'entities/activity';
import { isUserTime24H } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';

import { RelativeTime } from 'basics';

import { EventFrame } from './activity-event/EventFrame';
import { EventIcon } from './activity-event/EventIcon';

const KNOWN_ACTIONS: ReadonlySet<string> = new Set(Object.values(ACTIVITY_ACTIONS));

// Each unknown `DOMAIN_ACTION` is reported once per session.
const reportedTypes = new Set<string>();

// Only an action the app does not know is reported: a known one without details (an old event,
// ACT-007) is expected. Only the domain and action reach Sentry, never names or ids.
const reportUnknownType = ({ domain, action }: Pick<ActivityEvent, 'domain' | 'action'>): void => {
    const eventType = `${domain}_${action}`;

    if (KNOWN_ACTIONS.has(action) || reportedTypes.has(eventType)) {
        return;
    }
    reportedTypes.add(eventType);
    Sentry.captureMessage('activity.unknown_type', {
        level: 'warning',
        tags: { 'activity.domain': domain, 'activity.action': action },
    });
};

interface EventUnknownProps {
    event: ActivityEvent;
}

/** An event the app cannot show in detail: a neutral sentence, never the raw type. */
const EventUnknown = ({ event }: EventUnknownProps) => {
    const isTime24H = useUserSetting(isUserTime24H);
    const { t } = useTranslation('activity');
    const { domain, action } = event;

    useEffect(() => {
        reportUnknownType({ domain, action });
    }, [domain, action]);

    return (
        <EventFrame>
            <Flex justify="between" align="center" gap="3">
                <Flex gap="4" align="center">
                    <EventIcon event={event}>
                        <Avatar
                            size="4"
                            variant="soft"
                            color={PROP_COLOR.neutral}
                            fallback={<CircleHelpIcon size={20} />}
                        />
                    </EventIcon>
                    <Text size="3" as="p">
                        {t(
                            event.groupId
                                ? 'event.unknownGroupEventDescription'
                                : 'event.unknownEventDescription',
                        )}
                    </Text>
                </Flex>

                <RelativeTime createdAt={event.createdAt} isTime24H={isTime24H} />
            </Flex>
        </EventFrame>
    );
};

export { EventUnknown };
