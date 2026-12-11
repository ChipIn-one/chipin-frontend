import { useMemo, useState } from 'react';
import { Container, Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import {
    ActivityDetailsPane,
    type ActivityFilter,
    ActivityHeader,
    ActivityList,
    type ActivitySelection,
    ActivitySelectionContext,
    type ActivitySelectionItem,
    ActivitySidebar,
} from 'features/activity';
import { useIsDesktop } from 'hooks/common';
import { usePullToRefresh } from 'hooks/usePullToRefresh';
import { useSelfActivityLog } from 'hooks/useSelfActivity';

import { PullToRefresh } from 'basics/pull-to-refresh';
import { TopBar, useTitleFocusLatch } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';
import { InternalPageColumnsFromSm, SupportingPaneLayout } from 'components/internal-page-layout';
import { RefreshErrorRow } from 'components/refresh-error-row';

const ActivityPage = () => {
    const { t } = useTranslation('activity');
    const [activeFilter, setActiveFilter] = useState<ActivityFilter>('all');
    const { refresh, hasRefreshError, reload, isLoading } = useSelfActivityLog();
    const pullToRefresh = usePullToRefresh(refresh);
    const isDesktop = useIsDesktop();
    // DSH-029: the title takes the focus once per opening, not again when the window crosses `lg`.
    const titleFocusLatch = useTitleFocusLatch();
    // ACT-043: the row whose details the desktop pane shows; none on open.
    const [selected, setSelected] = useState<ActivitySelectionItem | null>(null);
    const selection = useMemo<ActivitySelection>(
        () => ({ selectedEventId: selected?.event.id ?? null, onSelect: setSelected }),
        [selected],
    );
    const onShowAll = () => {
        setActiveFilter('all');
    };

    if (isDesktop) {
        // ACT-043 from `lg` (#1235): the title row, the type filter and the feed in the content
        // pane; the selected row's details in the supporting pane (list-detail).
        return (
            <Container size="4" pb="6">
                <SupportingPaneLayout
                    pane={<ActivityDetailsPane selection={selected} />}
                    paneLabel={t('pane.label')}
                >
                    <TopBar
                        variant="large"
                        title={t('title')}
                        actions={<AddExpenseButton type="desktop" />}
                        focusTitleOnOpen
                        titleFocusLatch={titleFocusLatch}
                    />
                    <PullToRefresh
                        onRefresh={pullToRefresh.onRefresh}
                        disabled={pullToRefresh.isDisabled}
                    >
                        <Flex mb="5">
                            <ActivityHeader
                                isLoading={isLoading}
                                activeFilter={activeFilter}
                                onFilterChange={setActiveFilter}
                            />
                        </Flex>
                        {/* A failed refresh with the feed shown: the feed stays, Retry reads again. */}
                        {hasRefreshError && <RefreshErrorRow onRetry={reload} />}
                        <ActivitySelectionContext.Provider value={selection}>
                            <ActivityList
                                activeFilter={activeFilter}
                                onShowAll={onShowAll}
                                isDayCards
                            />
                        </ActivitySelectionContext.Provider>
                    </PullToRefresh>
                </SupportingPaneLayout>
            </Container>
        );
    }

    return (
        <Container size="4" pb="6">
            {/* Decides the open too: widening across `lg` later takes no focus (DSH-029). */}
            <TopBar
                variant="large"
                title={t('title')}
                actions={<AddExpenseButton type="desktop" />}
                titleFocusLatch={titleFocusLatch}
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
                    <ActivityList activeFilter={activeFilter} onShowAll={onShowAll} />
                </InternalPageColumnsFromSm>
            </PullToRefresh>
        </Container>
    );
};

export { ActivityPage };
