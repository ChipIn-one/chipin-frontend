import { useId } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Flex, Text } from '@radix-ui/themes';
import { CoinsIcon, ShapesIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { selectCurrencySourceNote } from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { List } from 'basics/list';
import { CategoryCombobox } from 'components/CategoryCombobox';
import { CurrencyCombobox } from 'components/CurrencyCombobox';

import { ExpensePayerCombobox } from '../../../expense-payer-combobox/ExpensePayerCombobox';
import { ExpensePickerRow } from '../../../expense-picker-row/ExpensePickerRow';

/** The 32 neutral icon tile of a picker row. */
const PickerTile = ({ icon }: { icon: NonNullable<ReactNode> }) => (
    <Avatar size="2" radius="medium" variant="soft" color={PROP_COLOR.neutral} fallback={icon} />
);

const ExpenseCurrencyCategoryFields = () => {
    const { t } = useTranslation('group');
    const currencySourceId = useId();
    const { currency, currencySource, category, skipCategory, setCurrency, setCategory } =
        useExpenseModalStore(
            useShallow(state => ({
                currency: state.currency,
                currencySource: selectCurrencySourceNote(state),
                category: state.category,
                skipCategory: state.source.skipCategory && state.mode === 'create',
                setCurrency: state.setCurrency,
                setCategory: state.setCategory,
            })),
        );

    return (
        <Flex direction="column" gap="2" minWidth="0">
            <List dividerInset="leading">
                <CurrencyCombobox
                    value={currency}
                    trigger={
                        <ExpensePickerRow
                            icon={<PickerTile icon={<CoinsIcon size={16} />} />}
                            title={t('common:fields.currency')}
                            value={currency}
                            aria-describedby={currencySource ? currencySourceId : undefined}
                        />
                    }
                    onChange={setCurrency}
                />

                {skipCategory ? (
                    <ExpensePayerCombobox />
                ) : (
                    <CategoryCombobox
                        value={category}
                        renderTrigger={selectedCategory => (
                            <ExpensePickerRow
                                icon={
                                    <PickerTile
                                        icon={selectedCategory?.leading ?? <ShapesIcon size={16} />}
                                    />
                                }
                                title={t('common:fields.category')}
                                value={selectedCategory?.label ?? t('common:fields.category')}
                            />
                        )}
                        onChange={setCategory}
                    />
                )}
            </List>

            {/* KB EXP-074: where the automatic currency came from; wraps on narrow screens. */}
            {currencySource ? (
                <Text
                    as="p"
                    id={currencySourceId}
                    size="2"
                    color={PROP_COLOR.neutral}
                    m="0"
                    wrap="pretty"
                >
                    {t(`expenses.modal.currencySource.${currencySource}`)}
                </Text>
            ) : null}
        </Flex>
    );
};

export { ExpenseCurrencyCategoryFields };
