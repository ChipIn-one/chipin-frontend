import { CoinsIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { useExpenseModalStore } from 'store/expenseModalStore';

import { List } from 'basics/list';
import { CurrencyCombobox } from 'components/CurrencyCombobox';

import { ExpenseCategoryPicker } from '../../../expense-category-picker/ExpenseCategoryPicker';
import { ExpensePickerRow, ExpensePickerTile } from '../../../expense-picker-row/ExpensePickerRow';

/**
 * The Currency and Category rows of an edit, which shows every option (KB EXP-075). A new expense
 * uses the short form instead: the currency chip of the amount with its EXP-074 note, and the
 * category behind More options.
 */
const ExpenseCurrencyCategoryFields = () => {
    const { t } = useTranslation('group');
    const { currency, setCurrency } = useExpenseModalStore(
        useShallow(state => ({ currency: state.currency, setCurrency: state.setCurrency })),
    );

    return (
        <List dividerInset="leading">
            <CurrencyCombobox
                value={currency}
                trigger={
                    <ExpensePickerRow
                        icon={<ExpensePickerTile icon={<CoinsIcon size={16} />} />}
                        title={t('common:fields.currency')}
                        value={currency}
                    />
                }
                onChange={setCurrency}
            />
            <ExpenseCategoryPicker />
        </List>
    );
};

export { ExpenseCurrencyCategoryFields };
