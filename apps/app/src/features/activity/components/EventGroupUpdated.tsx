import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Card, Flex, Text } from '@radix-ui/themes';
import { ChevronRightIcon, UserPenIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { GroupActivityEvent } from 'entities/activity';
import { cx } from 'helpers/cx';

import { useIsActivityDayRow } from './activity-event/ActivityFeedContext';
import type { ActivityRowLinkProps } from './activity-event/ActivitySelectionContext';
import { EventFrame, eventRowClassNames } from './activity-event/EventFrame';
import { EventActorInlineAvatar, EventIcon } from './activity-event/EventIcon';

import styles from './EventGroupUpdated.module.css';

/**
 * The router state of the row link: the event screen knows it shows a group update before its data
 * loads, so it opens in its own layout with a skeleton (ACT-042, #1139 review).
 */
const GROUP_UPDATED_LINK_STATE = { activityAction: ACTIVITY_ACTIONS.GROUP_UPDATED } as const;

const isGroupUpdatedLinkState = (state: unknown): boolean =>
    typeof state === 'object' &&
    state !== null &&
    'activityAction' in state &&
    state.activityAction === ACTIVITY_ACTIONS.GROUP_UPDATED;

interface Props {
    event: GroupActivityEvent;
    /** The event screen with the changes (ACT-042); the whole row becomes the link. */
    to?: string;
    /** The desktop Activity page's row selection (ACT-043): the link selects the row. */
    linkProps?: ActivityRowLinkProps;
}

/**
 * A `GROUP_UPDATED` row (ACT-042, #1139): who updated which group, two lines at most, no time (the
 * day header is enough; the time is on the event screen). With `to` the row is one link with a
 * chevron; without it (no change to show) a plain row.
 */
const EventGroupUpdated = ({ event, to, linkProps }: Props) => {
    const { t } = useTranslation('activity');
    const actor = event.actorSnapshot.displayName;
    const middleText = t('event.groupUpdatedMiddleText');
    const { groupName } = event.metadata;
    const isDayRow = useIsActivityDayRow();

    const body = (
        <Flex align="center" gap="4">
            <EventIcon event={event} isActorInText>
                <Avatar
                    size="4"
                    variant="soft"
                    color={PROP_COLOR.info}
                    fallback={<UserPenIcon size={20} />}
                />
            </EventIcon>
            <Flex gap="2" align="center" minWidth="0" flexGrow="1">
                <EventActorInlineAvatar event={event} isActorInText />

                <Text size="3" as="p" className={styles.text}>
                    <Text size="3" as="span" weight="medium">
                        {actor}
                    </Text>{' '}
                    <Text size="3" as="span" color={PROP_COLOR.neutral}>
                        {middleText}
                    </Text>{' '}
                    <Text size="3" as="span" weight="medium">
                        {groupName}
                    </Text>
                </Text>
            </Flex>
            {to ? (
                <ChevronRightIcon
                    className={styles.chevron}
                    size={20}
                    aria-hidden="true"
                    data-chevron
                />
            ) : null}
        </Flex>
    );

    if (!to) {
        return <EventFrame>{body}</EventFrame>;
    }

    const link = (
        <Link
            {...linkProps}
            className={isDayRow ? cx(eventRowClassNames.row, eventRowClassNames.link) : styles.link}
            to={to}
            state={GROUP_UPDATED_LINK_STATE}
            aria-label={`${actor} ${middleText} ${groupName}`}
        >
            {body}
        </Link>
    );

    // From `lg` a row of the day card (DSH-030); below it its own card.
    return isDayRow ? (
        link
    ) : (
        <Card size="1" mb="2" asChild>
            {link}
        </Card>
    );
};

export { EventGroupUpdated, isGroupUpdatedLinkState };
