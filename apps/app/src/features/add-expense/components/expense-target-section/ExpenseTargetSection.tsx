import { Card, Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { selectIsDirectExpenseWithoutFriend } from 'store/expenseModalSelectors';
import { type ExpenseTargetMode, useExpenseModalStore } from 'store/expenseModalStore';

import { List } from 'basics/list';
import { SegmentedControl } from 'basics/SegmentedControl';

import { ExpensePayerCombobox } from '../expense-payer-combobox/ExpensePayerCombobox';

import { ExpenseGroupCombobox } from './components/expense-group-combobox/ExpenseGroupCombobox';
import ExpenseScopeContext from './components/expense-scope-context/ExpenseScopeContext';

const ExpenseTargetSection = () => {
    const { t } = useTranslation('group');
    const {
        targetMode,
        mode,
        isTabsVisible,
        isGroupSelectVisible,
        isPayerSelectVisible,
        setTargetMode,
    } = useExpenseModalStore(
        useShallow(state => ({
            targetMode: state.targetMode,
            mode: state.mode,
            isTabsVisible: state.source.context === 'dashboard',
            isGroupSelectVisible:
                state.source.context === 'dashboard' && state.targetMode === 'group',
            // KB EXP-067: with no friend to pick, the no-friend empty state replaces the payer.
            isPayerSelectVisible:
                !state.source.skipCategory && !selectIsDirectExpenseWithoutFriend(state),
            setTargetMode: state.setTargetMode,
        })),
    );

    if (mode === 'edit') {
        return (
            <>
                <ExpenseScopeContext />
                <List>
                    <ExpensePayerCombobox />
                </List>
            </>
        );
    }

    return (
        <>
            {isTabsVisible && (
                <Card>
                    <Flex direction="column" gap="4">
                        <SegmentedControl
                            value={targetMode}
                            items={[
                                {
                                    value: 'group',
                                    label: t('expenses.modal.tabs.group'),
                                },
                                {
                                    value: 'friends',
                                    label: t('expenses.modal.tabs.friends'),
                                },
                            ]}
                            onValueChange={value => setTargetMode(value as ExpenseTargetMode)}
                        />

                        {isGroupSelectVisible && <ExpenseGroupCombobox />}
                    </Flex>
                </Card>
            )}

            {isPayerSelectVisible && (
                <List>
                    <ExpensePayerCombobox />
                </List>
            )}
        </>
    );
};

export { ExpenseTargetSection };
