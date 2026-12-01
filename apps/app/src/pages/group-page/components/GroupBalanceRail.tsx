import { useId } from 'react';
import { Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';

import { BalanceSummaryCard } from 'basics/balance-summary-card';
import { List, ListRowSkeleton, ListSection, SectionHeader } from 'basics/list';

import { GroupBalancesTab } from './GroupBalancesTab';
import { GroupSummary } from './GroupSummary';

/** Placeholder rows of the balances list while the group loads. */
const SKELETON_ROWS = ['first', 'second', 'third'];

interface Props {
    /** Absent on the first read of an unlisted group: the placeholders only. */
    group?: Group;
    isLoading: boolean;
}

/**
 * The desktop right rail of the group page (#1098, Flow-Group-Desktop, from `lg`): the viewer's
 * balance card and, under a "Balances" header, the per-person balances the Balances tab lists
 * (the same component and data, so the numbers always match), without the per-row Settle up
 * (#1076 is undecided). While the group loads: the card skeleton and skeleton rows.
 */
const GroupBalanceRail = ({ group, isLoading }: Props) => {
    const { t } = useTranslation('group');
    const balancesTitleId = useId();
    const isPlaceholder = !group || isLoading;

    return (
        <aside aria-label={t('page.balanceRail')} aria-busy={isPlaceholder}>
            <Flex direction="column" gap="5">
                {group ? (
                    <GroupSummary group={group} isLoading={isLoading} />
                ) : (
                    <BalanceSummaryCard isLoading />
                )}
                <ListSection aria-labelledby={balancesTitleId}>
                    <SectionHeader id={balancesTitleId} title={t('page.tabs.balances')} />
                    {isPlaceholder ? (
                        <List dividerInset="leading">
                            {SKELETON_ROWS.map(row => (
                                <ListRowSkeleton key={row} />
                            ))}
                        </List>
                    ) : (
                        <GroupBalancesTab group={group} hasRowActions={false} />
                    )}
                </ListSection>
            </Flex>
        </aside>
    );
};

export { GroupBalanceRail };
