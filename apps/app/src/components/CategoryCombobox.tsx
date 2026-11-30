import { type ReactElement, type ReactNode, useMemo } from 'react';
import { Flex } from '@radix-ui/themes';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EXPENSE_CATEGORY_KEYS } from 'constants/category';
import { EXPENSE_CATEGORY_UI } from 'constants/category-ui';
import { userDefaultCategory } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';

import { Combobox, type ComboboxItem } from 'basics/combobox';
import { PickerRow } from 'basics/list';

/** What a subcategory row shows; `Object.entries` widens the per-category subcategory maps. */
interface SubcategoryUi {
    icon: LucideIcon;
    color: string;
}

/** A category row: its coloured icon (20, a subcategory 16) is the leading. */
type CategoryItem = ComboboxItem & { leading: ReactNode };

interface CategoryComboboxProps {
    /** The picked category or subcategory key. */
    value: string;
    onChange: (category: string) => void;
    /** A trigger built from the picked item (the expense form's picker row). */
    renderTrigger?: (item: CategoryItem | undefined) => ReactElement;
    /** The default picker row's label and the sheet title; "Category" by default. */
    label?: string;
    /** The default picker row's 32 icon tile. */
    leading?: ReactNode;
    isLoading?: boolean;
    isDisabled?: boolean;
}

/** The picked category in the picker row: its coloured icon, then its name. */
const CategoryValue = ({ item }: { item: CategoryItem }) => (
    <Flex as="span" align="center" gap="1" minWidth="0">
        {item.leading}
        <span>{item.label}</span>
    </Flex>
);

/**
 * The category Combobox (#1014): categories with their subcategories one level in; a subcategory
 * also matches its category's name. Recent is the picked category, then the user's default one.
 */
const CategoryCombobox = ({
    value,
    onChange,
    renderTrigger,
    label,
    leading,
    isLoading = false,
    isDisabled = false,
}: CategoryComboboxProps) => {
    const { t } = useTranslation('group');
    const defaultCategory = useUserSetting(userDefaultCategory);
    const title = label ?? t('common:fields.category');

    const items = useMemo(() => {
        const result: CategoryItem[] = [];

        for (const key of EXPENSE_CATEGORY_KEYS) {
            const categoryLabel = t(`expenses.modal.categories.${key}`);
            const categoryUi = EXPENSE_CATEGORY_UI[key];
            const CategoryIcon = categoryUi.icon;

            result.push({
                value: key,
                label: categoryLabel,
                leading: <CategoryIcon size={20} color={`var(--${categoryUi.color}-9)`} />,
                searchFields: [key],
            });

            for (const [subcategory, subcategoryUi] of Object.entries<SubcategoryUi>(
                categoryUi.subcategories,
            )) {
                const SubcategoryIcon = subcategoryUi.icon;

                result.push({
                    value: subcategory,
                    label: t(`expenses.modal.subcategories.${subcategory}`),
                    leading: (
                        <SubcategoryIcon size={16} color={`var(--${subcategoryUi.color}-9)`} />
                    ),
                    isIndented: true,
                    searchFields: [subcategory, categoryLabel],
                });
            }
        }

        return result;
    }, [t]);

    const selectedItem = items.find(item => item.value === value);

    return (
        <Combobox
            title={title}
            trigger={
                renderTrigger ? (
                    renderTrigger(selectedItem)
                ) : (
                    <PickerRow
                        label={title}
                        leading={leading}
                        value={selectedItem ? <CategoryValue item={selectedItem} /> : undefined}
                        placeholder={t('common:fields.category')}
                        isLoading={isLoading}
                        disabled={isDisabled}
                    />
                )
            }
            items={items}
            value={value}
            onChange={onChange}
            searchLabel={t('expenses.modal.categorySearchPlaceholder')}
            noResultsText={query => t('expenses.modal.categoryNoMatch', { query })}
            emptyText={t('expenses.modal.categoryEmpty')}
            recentValues={[value, defaultCategory]}
            allLabel={t('expenses.modal.categoryAll')}
        />
    );
};

export { CategoryCombobox, type CategoryComboboxProps };
