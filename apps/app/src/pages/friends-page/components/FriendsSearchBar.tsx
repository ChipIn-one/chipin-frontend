import { Box, Flex, Skeleton } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { SearchField } from 'basics/field';

import { FriendsFilterDropdown } from './FriendsFilterDropdown';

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
            <Flex gap="2" direction={{ initial: 'row', lg: 'column' }}>
                <Box flexGrow="1">
                    <SearchField
                        label={t('searchPlaceholder')}
                        placeholder={t('searchPlaceholder')}
                        value={search}
                        onValueChange={onSearchChange}
                    />
                </Box>
                <Flex flexBasis={{ sm: '33%', lg: 'auto' }} flexShrink="0" direction="column">
                    <FriendsFilterDropdown
                        currencies={currencies}
                        filterKey={filterKey}
                        onFilterChange={onFilterChange}
                    />
                </Flex>
            </Flex>
        </Skeleton>
    );
};

export { FriendsSearchBar };
