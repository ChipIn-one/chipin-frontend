import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Text } from '@radix-ui/themes';
import { RepeatIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import type {
    RecurringExpenseActivityAction,
    RecurringExpenseActivityEvent,
} from 'entities/activity';

import { Amount, LedgerScopeBadge } from 'basics';
import { Card } from 'basics/card';

import { useIsActivityDayRow } from '../activity-event/ActivityFeedContext';
import { EventRowFrame } from '../activity-event/EventFrame';
import { EventIcon } from '../activity-event/EventIcon';

import styles from './EventRecurringExpense.module.css';

const DESCRIPTION_KEYS = {
    RECURRING_EXPENSE_CREATED: 'event.recurringExpenseCreatedDescription',
    RECURRING_EXPENSE_UPDATED: 'event.recurringExpenseUpdatedDescription',
    RECURRING_EXPENSE_STOPPED: 'event.recurringExpenseStoppedDescription',
} as const satisfies Record<RecurringExpenseActivityAction, string>;

interface Props {
    event: RecurringExpenseActivityEvent;
}

/** A recurring expense set up, changed or stopped: a static card (it has no history page). */
const EventRecurringExpense = ({ event }: Props) => {
    const { t } = useTranslation('activity');
    const { groupId: routeGroupId } = useParams<{ groupId: string }>();
    const { amount, description, groupId, groupName } = event.metadata;
    const isDayRow = useIsActivityDayRow();

    const body = (
        <Flex justify="between" align="center" gap="3">
            <Flex align="center" gap="3" minWidth="0" flexGrow="1">
                <EventIcon event={event} isActorInText>
                    <Avatar
                        size="4"
                        variant="soft"
                        color={PROP_COLOR.info}
                        fallback={<RepeatIcon size={28} />}
                    />
                </EventIcon>
                <Flex direction="column" align="start" gap="1" minWidth="0">
                    <Text size="3" weight="medium">
                        {description || t('event.recurringExpenseTitle')}
                    </Text>
                    <Text size="2" color={PROP_COLOR.neutral}>
                        <Amount money={amount} tokenCode={amount.currency} type="summary" />
                    </Text>
                    <Text size="2" color={PROP_COLOR.neutral}>
                        {t(DESCRIPTION_KEYS[event.action], {
                            actor: event.actorSnapshot.displayName,
                        })}
                    </Text>
                </Flex>
            </Flex>

            <Flex direction="column" align="end" gap="1" flexShrink="0" maxWidth="50%">
                <LedgerScopeBadge
                    groupId={groupId ?? null}
                    groupName={groupName ?? null}
                    currentGroupId={routeGroupId}
                />
            </Flex>
        </Flex>
    );

    // From `lg` a row of the day card (DSH-030); below it its own card.
    return isDayRow ? (
        <EventRowFrame>{body}</EventRowFrame>
    ) : (
        <Card className={styles.card}>{body}</Card>
    );
};

export { EventRecurringExpense };
