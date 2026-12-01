import { Skeleton } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { FilterChip, FilterChipGroup } from 'basics/filter-chip';

export type ActivityFilter = 'all' | 'expenses' | 'settlements';

interface Props {
    isLoading: boolean;
    activeFilter: ActivityFilter;
    onFilterChange: (filter: ActivityFilter) => void;
}

/** The activity type filter; the page title is the Activity TopBar (#1015). */
const ActivityHeader = ({ isLoading, activeFilter, onFilterChange }: Props) => {
    const { t } = useTranslation('activity');

    const filterItems: { value: ActivityFilter; label: string }[] = [
        { value: 'all', label: t('filterAll') },
        { value: 'expenses', label: t('filterExpenses') },
        { value: 'settlements', label: t('filterSettlements') },
    ];

    return (
        <Skeleton loading={isLoading}>
            <FilterChipGroup label={t('filtersLabel')}>
                {filterItems.map(item => (
                    <FilterChip
                        key={item.value}
                        selected={activeFilter === item.value}
                        onClick={() => onFilterChange(item.value)}
                    >
                        {item.label}
                    </FilterChip>
                ))}
            </FilterChipGroup>
        </Skeleton>
    );
};

export { ActivityHeader };
