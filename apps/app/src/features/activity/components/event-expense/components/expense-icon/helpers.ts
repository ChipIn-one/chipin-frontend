import type { LucideIcon } from 'lucide-react';

import { EXPENSE_CATEGORY_KEYS } from 'constants/category';
import { EXPENSE_CATEGORY_UI, type ExpenseCategoryUiColor } from 'constants/category-ui';

/** The icon and color of a category or subcategory in EXPENSE_CATEGORY_UI. */
interface ExpenseIconUi {
    icon: LucideIcon;
    color: ExpenseCategoryUiColor;
}

const getConfiguredExpenseIcon = (subcategory?: string | null, category?: string | null) => {
    if (subcategory) {
        for (const categoryKey of EXPENSE_CATEGORY_KEYS) {
            const subcategories: Readonly<Record<string, ExpenseIconUi>> =
                EXPENSE_CATEGORY_UI[categoryKey].subcategories;

            for (const [subcategoryKey, subcategoryUi] of Object.entries(subcategories)) {
                if (subcategoryKey === subcategory) {
                    return {
                        icon: subcategoryUi.icon,
                        color: subcategoryUi.color,
                        labelKey: `expenses.modal.subcategories.${subcategoryKey}`,
                    };
                }
            }
        }
    }

    if (category) {
        for (const categoryKey of EXPENSE_CATEGORY_KEYS) {
            if (categoryKey === category) {
                const categoryUi = EXPENSE_CATEGORY_UI[categoryKey];

                return {
                    icon: categoryUi.icon,
                    color: categoryUi.color,
                    labelKey: `expenses.modal.categories.${categoryKey}`,
                };
            }
        }
    }

    return undefined;
};

export { getConfiguredExpenseIcon };
