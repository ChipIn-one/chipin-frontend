import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ActivityEvent as ActivityEventModel } from 'entities/activity';
import { buildActivitySubeventsRoute } from 'helpers/url';

import { EventExpense } from '../event-expense';
import { EventExpenseTransferred } from '../event-expense-transferred';
import { EventMemberKicked } from '../event-member-kicked';
import { EventRecurringExpense } from '../event-recurring-expense/EventRecurringExpense';
import { EventSettlement } from '../event-settlement';
import { EventGroupCreated } from '../EventGroupCreated';
import { EventGroupDeactivated } from '../EventGroupDeactivated';
import { EventGroupDeleted } from '../EventGroupDeleted';
import { EventGroupUpdated } from '../EventGroupUpdated';
import { EventMemberJoin } from '../EventMemberJoin';
import { EventMemberLeft } from '../EventMemberLeft';
import { EventMembersAdded } from '../EventMembersAdded';
import { EventOwnershipTransferred } from '../EventOwnershipTransferred';
import { EventUnknown } from '../EventUnknown';

import { useActivityRowLinkProps } from './ActivitySelectionContext';

interface Props {
    event: ActivityEventModel;
    isNavigable?: boolean;
    parentActivityId?: string;
}

const ActivityEvent = ({ event, isNavigable = true, parentActivityId }: Props) => {
    // The page a linked row opens: the chain's (an expense or a settlement) or the event's own (a
    // group update, ACT-042).
    const activityId =
        event.action === ACTIVITY_ACTIONS.GROUP_UPDATED
            ? event.id
            : (parentActivityId ?? event.parentActivityId ?? event.id);
    // ACT-043: in the desktop Activity page a linked row selects itself for the pane.
    const linkProps = useActivityRowLinkProps(event, activityId);

    if (!event.metadata) {
        return <EventUnknown event={event} />;
    }

    switch (event.action) {
        case ACTIVITY_ACTIONS.EXPENSE_CREATED:
        case ACTIVITY_ACTIONS.EXPENSE_UPDATED:
        case ACTIVITY_ACTIONS.EXPENSE_REVERSED: {
            const isLinked =
                isNavigable &&
                (event.action === ACTIVITY_ACTIONS.EXPENSE_CREATED ||
                    event.action === ACTIVITY_ACTIONS.EXPENSE_UPDATED);

            return (
                <EventExpense
                    event={event}
                    to={isLinked ? buildActivitySubeventsRoute(activityId) : undefined}
                    linkProps={linkProps}
                />
            );
        }
        case ACTIVITY_ACTIONS.EXPENSE_TRANSFERRED_FROM:
        case ACTIVITY_ACTIONS.EXPENSE_TRANSFERRED_TO:
            return <EventExpenseTransferred event={event} />;
        case ACTIVITY_ACTIONS.SETTLEMENT_CREATED:
        case ACTIVITY_ACTIONS.SETTLEMENT_UPDATED:
        case ACTIVITY_ACTIONS.SETTLEMENT_REVERSED: {
            const isLinked = isNavigable && event.action !== ACTIVITY_ACTIONS.SETTLEMENT_REVERSED;

            return (
                <EventSettlement
                    event={event}
                    to={isLinked ? buildActivitySubeventsRoute(activityId) : undefined}
                    linkProps={linkProps}
                />
            );
        }
        case ACTIVITY_ACTIONS.RECURRING_EXPENSE_CREATED:
        case ACTIVITY_ACTIONS.RECURRING_EXPENSE_UPDATED:
        case ACTIVITY_ACTIONS.RECURRING_EXPENSE_STOPPED:
            return <EventRecurringExpense event={event} />;
        case ACTIVITY_ACTIONS.MEMBER_JOINED:
            return <EventMemberJoin event={event} />;
        case ACTIVITY_ACTIONS.MEMBER_KICKED:
            return <EventMemberKicked event={event} />;
        case ACTIVITY_ACTIONS.MEMBER_LEFT:
            return <EventMemberLeft event={event} />;
        case ACTIVITY_ACTIONS.GROUP_DELETED:
            return <EventGroupDeleted event={event} />;
        case ACTIVITY_ACTIONS.GROUP_CREATED:
            return <EventGroupCreated event={event} />;
        case ACTIVITY_ACTIONS.GROUP_UPDATED: {
            // ACT-042: only an event with a change to show opens the event screen.
            const isLinked = isNavigable && (event.metadata.changes?.length ?? 0) > 0;

            return (
                <EventGroupUpdated
                    event={event}
                    to={isLinked ? buildActivitySubeventsRoute(activityId) : undefined}
                    linkProps={linkProps}
                />
            );
        }
        case ACTIVITY_ACTIONS.GROUP_DEACTIVATED:
            return <EventGroupDeactivated event={event} />;
        case ACTIVITY_ACTIONS.OWNERSHIP_TRANSFERRED:
            return <EventOwnershipTransferred event={event} />;
        case ACTIVITY_ACTIONS.MEMBERS_ADDED:
            return <EventMembersAdded event={event} />;
        default:
            return <EventUnknown event={event} />;
    }
};

export { ActivityEvent };
