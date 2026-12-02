import { CardSkeleton, RowSkeleton } from 'basics/skeleton';

/** One activity event while it loads (#1016): a card with a row, tile 40 and the amount. */
const ActivityEventSkeleton = () => (
    <span data-activity-event-skeleton>
        <CardSkeleton>
            <RowSkeleton leading="tile" hasTrailing />
        </CardSkeleton>
    </span>
);

export { ActivityEventSkeleton };
