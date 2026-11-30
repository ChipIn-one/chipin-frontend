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
import { CurrencySelect } from 'components/CurrencySelect';
import { CategorySearchSelect } from 'components/search-select';

import { ExpensePayerSearchSelect } from '../../../expense-payer-search-select/ExpensePayerSearchSelect';
import { ExpenseSearchSelectContent } from '../../../expense-search-select-content/ExpenseSearchSelectContent';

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
                <CurrencySelect
                    currency={currency}
                    triggerElement={
                        <ExpenseSearchSelectContent
                            icon={<PickerTile icon={<CoinsIcon size={16} />} />}
                            title={t('common:fields.currency')}
                            value={currency}
                            aria-describedby={currencySource ? currencySourceId : undefined}
                        />
                    }
                    onChange={setCurrency}
                />

                {skipCategory ? (
                    <ExpensePayerSearchSelect />
                ) : (
                    <CategorySearchSelect
                        value={category}
                        renderTrigger={selectedCategory => (
                            <ExpenseSearchSelectContent
                                icon={
                                    <PickerTile
                                        icon={selectedCategory?.icon ?? <ShapesIcon size={16} />}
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
