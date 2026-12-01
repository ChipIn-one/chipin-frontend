import { useTranslation } from 'react-i18next';

import { SkeletonGroup } from 'basics/skeleton';

import { ActivityDateDividerSkeleton } from './activity-date-divider-skeleton';
import { ActivityEventSkeleton } from './activity-event-skeleton';

const SKELETON_ITEMS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

interface Props {
    isShowSummary?: boolean;
}

/** The Activity, Home and group feeds while they load (#1016): a date divider and eight rows. */
const ActivityFeedSkeleton = ({ isShowSummary = false }: Props) => {
    const { t } = useTranslation('skeletons');

    return (
        <SkeletonGroup label={t('loading.activity')}>
            <ActivityDateDividerSkeleton isShowSummary={isShowSummary} />

            {SKELETON_ITEMS.map(item => (
                <ActivityEventSkeleton key={item} />
            ))}
        </SkeletonGroup>
    );
};

export { ActivityFeedSkeleton };
