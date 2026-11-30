import { Flex, Skeleton } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { SearchField } from 'basics/field';

import { FriendsCurrencyFilter } from './FriendsCurrencyFilter';

interface Props {
    search: string;
    onSearchChange: (value: string) => void;
    currencies: string[];
    filterKey: string;
    onFilterChange: (key: string) => void;
    isLoading: boolean;
}

const FriendsSearchBar = ({
    search,
    onSearchChange,
    currencies,
    filterKey,
    onFilterChange,
    isLoading,
}: Props) => {
    const { t } = useTranslation('friends');

    return (
        <Skeleton loading={isLoading}>
            <Flex gap="3" direction="column">
                <SearchField
                    label={t('searchPlaceholder')}
                    placeholder={t('searchPlaceholder')}
                    value={search}
                    onValueChange={onSearchChange}
                />
                <FriendsCurrencyFilter
                    currencies={currencies}
                    filterKey={filterKey}
                    onFilterChange={onFilterChange}
                />
            </Flex>
        </Skeleton>
    );
};

export { FriendsSearchBar };
