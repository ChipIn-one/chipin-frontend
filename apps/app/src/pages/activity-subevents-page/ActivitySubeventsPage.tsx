import { Container } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { ACTIVITY_ACTIONS, ACTIVITY_CATEGORIES } from 'constants/activity';
import { ROUTES } from 'constants/routes';
import type { ActivityEvent, GroupActivityEvent } from 'entities/activity';
import { GroupUpdatedDetails } from 'features/activity';
import { getActivityCategory, getActivitySubeventsView } from 'helpers/activityEvent';
import { useActivityHistory } from 'hooks/useActivityHistory';

import { TopBar } from 'basics/top-bar';
import { InternalPageColumnsFromSm } from 'components/internal-page-layout';

import {
    ActivitySubeventsDetails,
    ActivitySubeventsFeed,
    ActivitySubeventsHeader,
} from './components';

const isGroupUpdatedEvent = (event: ActivityEvent | undefined): event is GroupActivityEvent =>
    event?.action === ACTIVITY_ACTIONS.GROUP_UPDATED && event.metadata?.type === 'group';

const ActivitySubeventsPage = () => {
    const { t } = useTranslation('activity');
    const { parentActivityId } = useParams<{ parentActivityId: string }>();
    const history = useActivityHistory(parentActivityId);
    const activityView = getActivitySubeventsView(history.parent, history.events);
    const activityCategory = getActivityCategory(activityView?.originalEvent);
    // Before the chain is known (loading, offline or failed with nothing cached) the title is generic.
    const getTitle = () => {
        if (!activityView) {
            return t('subeventsTitle');
        }
        return activityCategory === ACTIVITY_CATEGORIES.SETTLEMENT
            ? t('subeventsSettlementHistoryTitle')
            : t('subeventsExpenseHistoryTitle');
    };

    // ACT-042: a group update has no history; its screen lists what changed (#1139).
    if (isGroupUpdatedEvent(history.parent)) {
        return (
            <Container size="1" pb="6">
                <TopBar
                    variant="compact"
                    title={t('event.groupUpdatedTitle')}
                    backTo={ROUTES.ACTIVITY}
                />
                <GroupUpdatedDetails event={history.parent} />
            </Container>
        );
    }

    return (
        <Container size="4" pb="6">
            {/* A pushed page: back to Activity, always shown (#1015). */}
            <TopBar variant="compact" title={getTitle()} backTo={ROUTES.ACTIVITY} />

            <InternalPageColumnsFromSm
                sidePanel={
                    <ActivitySubeventsDetails
                        view={activityView}
                        childEvents={history.events}
                        parentActivityId={parentActivityId}
                        // An unreadable later event: the current state may be newer than shown.
                        canChange={!history.hasInvalidEvents}
                        isLoading={history.isLoading}
                    />
                }
            >
                <ActivitySubeventsHeader
                    parentEvent={activityView?.originalEvent}
                    isLoading={history.isLoading}
                    // Offline with nothing cached the feed says so: the chain may well exist.
                    isUnavailable={!history.isLoading && !history.isOffline && !activityView}
                />

                <ActivitySubeventsFeed history={history} />
            </InternalPageColumnsFromSm>
        </Container>
    );
};

export { ActivitySubeventsPage };
