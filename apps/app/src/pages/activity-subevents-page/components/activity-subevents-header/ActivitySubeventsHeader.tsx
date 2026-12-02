import { Box } from '@radix-ui/themes';
import { InfoIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ActivityEvent as ActivityEventModel } from 'entities/activity';
import { ActivityEvent } from 'features/activity';

import { EmptyState } from 'basics/empty-states';
import { SkeletonGroup } from 'basics/skeleton';
import { ActivityEventSkeleton } from 'components/skeletons/activity-event-skeleton';

interface Props {
    parentEvent?: ActivityEventModel;
    isLoading: boolean;
    isUnavailable?: boolean;
}

const ActivitySubeventsHeader = ({ parentEvent, isLoading, isUnavailable = false }: Props) => {
    const { t } = useTranslation(['activity', 'skeletons']);

    if (isUnavailable) {
        return (
            <Box mb="4">
                <EmptyState
                    variant="inline"
                    icon={<InfoIcon />}
                    title={t('subeventsParentUnavailableTitle')}
                    description={t('subeventsParentUnavailableDescription')}
                />
            </Box>
        );
    }

    if (isLoading) {
        return (
            <Box mb="4">
                <SkeletonGroup label={t('skeletons:loading.activity')}>
                    <ActivityEventSkeleton />
                </SkeletonGroup>
            </Box>
        );
    }

    if (!parentEvent) {
        return null;
    }

    return (
        <Box mb="4">
            <ActivityEvent event={parentEvent} isNavigable={false} />
        </Box>
    );
};

export { ActivitySubeventsHeader };
