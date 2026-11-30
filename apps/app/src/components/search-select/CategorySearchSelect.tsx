import { useMemo } from 'react';
import { Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { EXPENSE_CATEGORY_KEYS } from 'constants/category';
import { EXPENSE_CATEGORY_UI } from 'constants/category-ui';

import { PickerRow } from 'basics/list';

import type { SearchSelectProps } from './SearchSelect';
import { SearchSelect } from './SearchSelect';
import type { SearchSelectItem } from './types';

type CategorySearchSelectProps = Pick<
    SearchSelectProps,
    'contentMaxWidth' | 'contentMinWidth' | 'contentWidth' | 'onChange' | 'triggerWidth' | 'value'
> & {
    isLoading?: boolean;
    isDisabled?: boolean;
    renderTrigger?: (item: CategoryItem | undefined) => React.ReactElement;
    /** The default picker row's label; "Category" by default. */
    label?: React.ReactNode;
    /** The default picker row's 32 icon tile. */
    leading?: React.ReactNode;
};

type CategoryItem = SearchSelectItem & {
    icon: React.ReactNode;
    isIndented: boolean;
    searchFields: string[];
};

/** The picked category in the picker row: its coloured icon, then its name. */
const CategoryValue = ({ item }: { item: CategoryItem }) => (
    <Flex as="span" align="center" gap="1" minWidth="0">
        {item.icon}
        <span>{item.label}</span>
    </Flex>
);

const CategorySearchSelect = ({
    value,
    isLoading = false,
    isDisabled = false,
    renderTrigger,
    label,
    leading,
    triggerWidth,
    contentWidth,
    contentMinWidth,
    contentMaxWidth,
    onChange,
}: CategorySearchSelectProps) => {
    const { t } = useTranslation('group');

    const items = useMemo(() => {
        const result: CategoryItem[] = [];

        for (const key of EXPENSE_CATEGORY_KEYS) {
            const categoryLabel = t(`expenses.modal.categories.${key}`);
            const categoryUi = EXPENSE_CATEGORY_UI[key];
            const CategoryIcon = categoryUi.icon;

            result.push({
                value: key,
                label: categoryLabel,
                icon: <CategoryIcon size={20} color={`var(--${categoryUi.color}-9)`} />,
                isIndented: false,
                searchFields: [key, categoryLabel],
            });

            for (const [subcategory, subcategoryUi] of Object.entries(categoryUi.subcategories)) {
                const subLabel = t(`expenses.modal.subcategories.${subcategory}`);
                const SubcategoryIcon = subcategoryUi.icon;

                result.push({
                    value: subcategory,
                    label: subLabel,
                    icon: <SubcategoryIcon size={16} color={`var(--${subcategoryUi.color}-9)`} />,
                    isIndented: true,
                    searchFields: [subcategory, subLabel, categoryLabel],
                });
            }
        }

        return result;
    }, [t]);

    const selectedItem = items.find(item => item.value === value);

    // #1008: a picker row (leading icon, label, value, chevron); put it in a `List`.
    const triggerElement = renderTrigger ? (
        renderTrigger(selectedItem)
    ) : (
        <PickerRow
            label={label ?? t('common:fields.category')}
            leading={leading}
            value={selectedItem ? <CategoryValue item={selectedItem} /> : undefined}
            placeholder={t('common:fields.category')}
            isLoading={isLoading}
            disabled={isDisabled}
        />
    );

    return (
        <SearchSelect
            items={items}
            value={value}
            searchPlaceholder={t('expenses.modal.categorySearchPlaceholder')}
            emptyText={t('expenses.modal.categorySearchEmpty')}
            triggerElement={triggerElement}
            triggerWidth={triggerWidth}
            contentWidth={contentWidth}
            contentMinWidth={contentMinWidth}
            contentMaxWidth={contentMaxWidth}
            onChange={onChange}
        />
    );
};

export { CategorySearchSelect };
