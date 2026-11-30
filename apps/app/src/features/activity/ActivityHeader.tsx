import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Box, Flex, Skeleton, Text } from '@radix-ui/themes';
import { ChartBarIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { FilterChip, FilterChipGroup } from 'basics/filter-chip';

export type ActivityFilter = 'all' | 'expenses' | 'settlements';

interface Props {
    isLoading: boolean;
    activeFilter: ActivityFilter;
    onFilterChange: (filter: ActivityFilter) => void;
}

const ActivityHeader = ({ isLoading, activeFilter, onFilterChange }: Props) => {
    const { t } = useTranslation('activity');

    const filterItems: { value: ActivityFilter; label: string }[] = [
        { value: 'all', label: t('filterAll') },
        { value: 'expenses', label: t('filterExpenses') },
        { value: 'settlements', label: t('filterSettlements') },
    ];

    return (
        <Box>
            <Flex align="center" gap="4">
                <Skeleton loading={isLoading}>
                    <Avatar
                        size={{ initial: '4', sm: '5' }}
                        color={PROP_COLOR.neutral}
                        fallback={<ChartBarIcon size={32} />}
                    />
                </Skeleton>

                <Flex direction="column">
                    <Text size="4" weight="medium" mb="1">
                        <Skeleton loading={isLoading}>{t('title')}</Skeleton>
                    </Text>

                    <Text size="2" color={PROP_COLOR.neutral}>
                        <Skeleton loading={isLoading}>{t('subtitle')}</Skeleton>
                    </Text>
                </Flex>
            </Flex>

            <Box mt="3">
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
            </Box>
        </Box>
    );
};

export { ActivityHeader };
