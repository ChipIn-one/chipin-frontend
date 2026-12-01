import { useState } from 'react';
import { Container } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { type ActivityFilter, ActivityList, ActivitySidebar } from 'features/activity';
import { usePullToRefresh } from 'hooks/usePullToRefresh';
import { useSelfActivityLog } from 'hooks/useSelfActivity';

import { PullToRefresh } from 'basics/pull-to-refresh';
import { TopBar } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';
import { InternalPageColumnsFromSm } from 'components/internal-page-layout';
import { RefreshErrorRow } from 'components/refresh-error-row';

const ActivityPage = () => {
    const { t } = useTranslation('activity');
    const [activeFilter, setActiveFilter] = useState<ActivityFilter>('all');
    const { refresh, hasRefreshError, reload } = useSelfActivityLog();
    const pullToRefresh = usePullToRefresh(refresh);

    return (
        <Container size="4" pb="6">
            <TopBar
                variant="large"
                title={t('title')}
                actions={<AddExpenseButton type="desktop" />}
            />
            <PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
                <InternalPageColumnsFromSm
                    sidePanel={
                        <ActivitySidebar
                            activeFilter={activeFilter}
                            onFilterChange={setActiveFilter}
                        />
                    }
                >
                    {/* A failed refresh with the feed shown: the feed stays, Retry reads again. */}
                    {hasRefreshError && <RefreshErrorRow onRetry={reload} />}
                    <ActivityList
                        activeFilter={activeFilter}
                        onShowAll={() => {
                            setActiveFilter('all');
                        }}
                    />
                </InternalPageColumnsFromSm>
            </PullToRefresh>
        </Container>
    );
};

export { ActivityPage };
