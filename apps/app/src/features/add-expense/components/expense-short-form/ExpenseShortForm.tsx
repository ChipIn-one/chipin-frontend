import { useId, useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { ChevronDownIcon, SlidersHorizontalIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { getExpenseMoreOptionsOpen, setExpenseMoreOptionsOpen } from 'helpers/localStorage';
import { selectIsDirectExpenseWithoutFriend } from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { List, ListRow } from 'basics/list';

import { ExpenseCategoryPicker } from '../expense-category-picker/ExpenseCategoryPicker';
import { ExpenseAmountFields } from '../expense-details-section/components/expense-amount-fields/ExpenseAmountFields';
import { ExpenseDateField } from '../expense-details-section/components/expense-date-field/ExpenseDateField';
import { ExpenseDirectNoFriendState } from '../expense-direct-no-friend-state/ExpenseDirectNoFriendState';
import { ExpenseFormTip } from '../expense-form-tip/ExpenseFormTip';
import { ExpensePayerCombobox } from '../expense-payer-combobox/ExpensePayerCombobox';
import { ExpensePickerTile } from '../expense-picker-row/ExpensePickerRow';
import { ExpenseSplitSheet } from '../expense-split-sheet/ExpenseSplitSheet';
import { ExpenseTargetSection } from '../expense-target-section/ExpenseTargetSection';

import styles from './ExpenseShortForm.module.css';

/**
 * KB EXP-075 (#1069, board 3 b and c): the new-expense editor in its short view. The amount with
 * its currency chip, the description, the target choice where the editor offers it (EXP-063), then
 * Paid by, Split ("Equally, 2") and one More options row that reveals Category and Date in place
 * ("Fewer options" closes them). The last choice is kept on the device; toggling changes no value
 * and shows no validation feedback (EXP-064): the press does not take the focus from a field.
 *
 * KB NET-009 (#1293, i1140 board b): the "Add as new" form opens with More options open, so every
 * prefilled field (Category and Date too) is shown. That opening does not change the kept choice;
 * only the user's toggle does.
 *
 * KB USR-117 (#140): under Paid by and Split, the first new expenses show the tip that names the
 * defaults (`ExpenseFormTip`); not while a direct expense has no friend (no Split row then).
 */
const ExpenseShortForm = () => {
    const { t } = useTranslation('group');
    const optionsId = useId();
    const recreatedOpId = useExpenseModalStore(state => state.recreatedOpId);
    const [isMoreOpen, setIsMoreOpen] = useState(
        () => recreatedOpId !== null || getExpenseMoreOptionsOpen(),
    );
    // A recreate can start (or be restored from a draft) while the form is mounted: open then.
    const [shownRecreateId, setShownRecreateId] = useState(recreatedOpId);
    if (shownRecreateId !== recreatedOpId) {
        setShownRecreateId(recreatedOpId);
        if (recreatedOpId !== null) {
            setIsMoreOpen(true);
        }
    }
    const { isDirectWithoutFriend, isPayerVisible, isCategoryVisible } = useExpenseModalStore(
        useShallow(state => {
            const isWithoutFriend = selectIsDirectExpenseWithoutFriend(state);

            return {
                isDirectWithoutFriend: isWithoutFriend,
                // KB EXP-067: with no friend to pick, the no-friend state replaces the payer.
                isPayerVisible: !isWithoutFriend,
                isCategoryVisible: !state.source.skipCategory,
            };
        }),
    );

    const onToggleMore = () => {
        const next = !isMoreOpen;

        setIsMoreOpen(next);
        setExpenseMoreOptionsOpen(next);
    };

    return (
        <>
            {/* The amount with its currency chip and the EXP-074 note, and the description. */}
            <ExpenseAmountFields />

            <ExpenseTargetSection isPayerShown={false} />

            {isDirectWithoutFriend ? <ExpenseDirectNoFriendState /> : null}

            <Flex direction="column" gap="3" minWidth="0">
                <List dividerInset="leading">
                    {isPayerVisible ? <ExpensePayerCombobox /> : null}
                    {/* #1080: the split is edited in the Split sheet its row opens. */}
                    {isDirectWithoutFriend ? null : <ExpenseSplitSheet />}
                    <ListRow
                        as="button"
                        type="button"
                        data-expense-more-options=""
                        leading={<ExpensePickerTile icon={<SlidersHorizontalIcon size={16} />} />}
                        title={
                            <span className={styles.moreTitle}>
                                {t(
                                    isMoreOpen
                                        ? 'expenses.modal.moreOptions.close'
                                        : 'expenses.modal.moreOptions.open',
                                )}
                            </span>
                        }
                        description={
                            isMoreOpen
                                ? undefined
                                : t(
                                      isCategoryVisible
                                          ? 'expenses.modal.moreOptions.meta'
                                          : 'common:fields.date',
                                  )
                        }
                        trailing={
                            <ChevronDownIcon
                                size={16}
                                aria-hidden="true"
                                className={styles.chevron}
                                data-open={isMoreOpen}
                            />
                        }
                        aria-expanded={isMoreOpen}
                        aria-controls={optionsId}
                        // The press keeps the focus where it is, and a blur towards this row does
                        // not count as leaving the amount (`data-expense-more-options`): toggling
                        // shows no validation feedback (EXP-064).
                        onMouseDown={event => event.preventDefault()}
                        onClick={onToggleMore}
                    />
                </List>

                {/* The options the row reveals in place: Category and Date. */}
                <div id={optionsId} hidden={!isMoreOpen}>
                    {isMoreOpen ? (
                        <Flex direction="column" gap="3">
                            {isCategoryVisible ? (
                                <List dividerInset="leading">
                                    <ExpenseCategoryPicker />
                                </List>
                            ) : null}
                            <ExpenseDateField />
                        </Flex>
                    ) : null}
                </div>

                {isDirectWithoutFriend ? null : <ExpenseFormTip />}
            </Flex>
        </>
    );
};

export { ExpenseShortForm };
