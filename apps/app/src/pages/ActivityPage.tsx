import { useState } from 'react';
import { Container } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { type ActivityFilter, ActivityList, ActivitySidebar } from 'features/activity';
import { useSelfActivityLog } from 'hooks/useSelfActivity';

import { PullToRefresh } from 'basics/pull-to-refresh';
import { TopBar } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';
import { InternalPageColumnsFromSm } from 'components/internal-page-layout';

const ActivityPage = () => {
    const { t } = useTranslation('activity');
    const [activeFilter, setActiveFilter] = useState<ActivityFilter>('all');
    const { refresh } = useSelfActivityLog();

    return (
        <Container size="4" pb="6">
            <TopBar
                variant="large"
                title={t('title')}
                actions={<AddExpenseButton type="desktop" />}
            />
            <PullToRefresh onRefresh={refresh}>
                <InternalPageColumnsFromSm
                    sidePanel={
                        <ActivitySidebar
                            activeFilter={activeFilter}
                            onFilterChange={setActiveFilter}
                        />
                    }
                >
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
