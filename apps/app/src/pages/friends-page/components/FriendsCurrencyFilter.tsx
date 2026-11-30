import { useTranslation } from 'react-i18next';

import { FilterChip, FilterChipGroup } from 'basics/filter-chip';

interface Props {
    currencies: string[];
    filterKey: string;
    onFilterChange: (key: string) => void;
}

/**
 * The currency filter of the friends list (#1013): an "All" FilterChip, then one per currency.
 * `currencies` comes from the friends that match the search, so a selected currency outside it
 * stays as a chip (pressed): the filter never disappears while it is on.
 */
const FriendsCurrencyFilter = ({ currencies, filterKey, onFilterChange }: Props) => {
    const { t } = useTranslation('friends');

    const chips =
        filterKey === 'all' || currencies.includes(filterKey)
            ? currencies
            : [...currencies, filterKey];

    if (chips.length === 0) {
        return null;
    }

    return (
        <FilterChipGroup label={t('filter.byCurrencyLabel')}>
            <FilterChip selected={filterKey === 'all'} onClick={() => onFilterChange('all')}>
                {t('filter.all')}
            </FilterChip>
            {chips.map(currency => (
                <FilterChip
                    key={currency}
                    selected={filterKey === currency}
                    onClick={() => onFilterChange(currency)}
                >
                    {currency}
                </FilterChip>
            ))}
        </FilterChipGroup>
    );
};

export { FriendsCurrencyFilter };
