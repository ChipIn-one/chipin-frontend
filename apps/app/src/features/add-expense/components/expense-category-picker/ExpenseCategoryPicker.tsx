import { ShapesIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { useExpenseModalStore } from 'store/expenseModalStore';

import { CategoryCombobox } from 'components/CategoryCombobox';

import { ExpensePickerRow, ExpensePickerTile } from '../expense-picker-row/ExpensePickerRow';

/** The Category row of the expense form and its picker. Put it in a `List`. */
const ExpenseCategoryPicker = () => {
    const { t } = useTranslation('group');
    const { category, setCategory } = useExpenseModalStore(
        useShallow(state => ({ category: state.category, setCategory: state.setCategory })),
    );

    return (
        <CategoryCombobox
            value={category}
            renderTrigger={selectedCategory => (
                <ExpensePickerRow
                    icon={
                        <ExpensePickerTile
                            icon={selectedCategory?.leading ?? <ShapesIcon size={16} />}
                        />
                    }
                    title={t('common:fields.category')}
                    value={selectedCategory?.label ?? t('common:fields.category')}
                />
            )}
            onChange={setCategory}
        />
    );
};

export { ExpenseCategoryPicker };
