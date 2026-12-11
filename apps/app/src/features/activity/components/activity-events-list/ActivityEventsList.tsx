import { Fragment, type ReactNode, useMemo } from 'react';
import { Flex } from '@radix-ui/themes';

import type { ActivityEvent as DomainActivityEvent, ActivityPreview } from 'entities/activity';
import { getActivityDateKey } from 'helpers/time';
import { useSelfUser } from 'hooks/useSelfUser';

import { ListSections } from 'basics/list';
import { EmptyStatePreset } from 'components/empty-state-preset';

import { eventRows, groupRowsByDay, previewRows, selectors } from '../../internal';
import { ActivityDayRowsContext, ActivityEvent, FullActivityFeedContext } from '../activity-event';
import { ActivityDateDivider } from '../ActivityDateDivider';
import { ActivityDaySection } from '../ActivityDaySection';

// One source: the domain previews of the dashboard and group feeds, or the domain events of a flat
// log (the Activity page, the expense history).
type Source =
    | { previews: readonly ActivityPreview[]; log?: never }
    | { log: readonly DomainActivityEvent[]; previews?: never };

type Props = Source & {
    emptyState?: ReactNode;
    children?: ReactNode;
    isShowSummary?: boolean;
    isNavigable?: boolean;
    isFullActivityFeed?: boolean;
    /**
     * From `lg` (DSH-030, #1235): one card per day with the day's rows, the date alone above it
     * (no day total). Below `lg` every entry is its own card under a divider with the day total.
     */
    isDayCards?: boolean;
    /** The heading level of the day headers of the day cards, under the page's own headings. */
    dayHeadingLevel?: 'h2' | 'h3';
};

const ActivityEventsList = ({
    previews,
    log,
    emptyState = <EmptyStatePreset name="noActivity" size="spot" />,
    children,
    isShowSummary = false,
    isNavigable = false,
    isFullActivityFeed = false,
    isDayCards = false,
    dayHeadingLevel = 'h3',
}: Props) => {
    const userId = useSelfUser()?.id;
    const rows = useMemo(() => {
        if (previews) {
            return previewRows(previews);
        }
        return eventRows(log ?? []);
    }, [log, previews]);
    const dailyExpenseSummaries = useMemo(
        () => (isShowSummary && !isDayCards ? selectors.getDailyExpenseSummary(rows, userId) : {}),
        [rows, isShowSummary, isDayCards, userId],
    );
    const days = useMemo(() => (isDayCards ? groupRowsByDay(rows) : []), [rows, isDayCards]);

    if (rows.length === 0) {
        // Pagination/retry controls must remain mounted when a preview page filters to empty.
        return (
            <>
                {emptyState}
                {children}
            </>
        );
    }

    if (isDayCards) {
        return (
            <FullActivityFeedContext.Provider value={isFullActivityFeed}>
                <ActivityDayRowsContext.Provider value>
                    <ListSections>
                        {days.map(day => (
                            <ActivityDaySection
                                // The day and its first row: a day split by a row of another
                                // day (a reordered page) gets a key of its own.
                                key={`${day.dateKey}:${day.rows[0]?.original.id ?? ''}`}
                                createdAt={day.createdAt}
                                headingLevel={dayHeadingLevel}
                            >
                                {day.rows.map(({ original: originalEvent, event, isPreview }) => (
                                    <div role="listitem" key={originalEvent.id}>
                                        <ActivityEvent
                                            event={event}
                                            parentActivityId={
                                                isPreview ? originalEvent.id : undefined
                                            }
                                            isNavigable={isNavigable}
                                        />
                                    </div>
                                ))}
                            </ActivityDaySection>
                        ))}
                    </ListSections>
                </ActivityDayRowsContext.Provider>

                {children}
            </FullActivityFeedContext.Provider>
        );
    }

    return (
        <FullActivityFeedContext.Provider value={isFullActivityFeed}>
            <Flex direction="column" gap="2">
                {rows.map(({ original: originalEvent, event, isPreview }, index) => {
                    const dateKey = getActivityDateKey(originalEvent.createdAt);
                    const previousEvent = rows[index - 1]?.original;
                    const shouldRenderDivider =
                        previousEvent === undefined ||
                        dateKey !== getActivityDateKey(previousEvent.createdAt);

                    return (
                        <Fragment key={originalEvent.id}>
                            {shouldRenderDivider && (
                                <ActivityDateDivider
                                    createdAt={originalEvent.createdAt}
                                    summary={dailyExpenseSummaries[dateKey] ?? []}
                                />
                            )}
                            <ActivityEvent
                                event={event}
                                parentActivityId={isPreview ? originalEvent.id : undefined}
                                isNavigable={isNavigable}
                            />
                        </Fragment>
                    );
                })}

                {children}
            </Flex>
        </FullActivityFeedContext.Provider>
    );
};

export { ActivityEventsList };
