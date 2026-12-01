import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar } from '@radix-ui/themes';
import { UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SUBMIT_BLOCKERS, type ExpenseSubmitBlocker } from 'constants/chipin';
import { selectExpenseSubmitFeedback, selectIncludedUsers } from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Button } from 'basics/buttons';
import { Sheet, StickyActionBar } from 'basics/overlays';

import { ExpensePickerRow } from '../expense-picker-row/ExpensePickerRow';
import { ExpenseSplitEditor } from '../expense-split-editor/ExpenseSplitEditor';

/** The submit blockers the split itself causes: the Split row shows them after a press. */
const SPLIT_BLOCKERS: ReadonlySet<ExpenseSubmitBlocker> = new Set([
    // Also fires for a group with fewer than 2 members, whose fix is not in the sheet.
    EXPENSE_SUBMIT_BLOCKERS.PARTICIPANTS,
    EXPENSE_SUBMIT_BLOCKERS.PERCENT_UNDER,
    EXPENSE_SUBMIT_BLOCKERS.PERCENT_OVER,
    EXPENSE_SUBMIT_BLOCKERS.AMOUNTS_UNDER,
    EXPENSE_SUBMIT_BLOCKERS.AMOUNTS_OVER,
    EXPENSE_SUBMIT_BLOCKERS.SHARES,
    EXPENSE_SUBMIT_BLOCKERS.INVALID_VALUE,
    // "Assign a positive amount to the person who did not pay": fixed in the sheet.
    EXPENSE_SUBMIT_BLOCKERS.NO_DEBT,
]);

/**
 * The Split row of the expense form and its sheet (#1080, Add expense c): a `PickerRow` "Split"
 * with the method and the number of people in it, which opens a Sheet (a Dialog from `sm`) with
 * the `ExpenseSplitEditor` and one primary Done. The edits go to the store as they are made, so
 * the sheet is not dirty-guarded: Done, close, scrim, Escape and swipe all keep them. After a
 * submit attempt the row is invalid while the split blocks the save; the message stays beside the
 * form's primary (`ExpenseSubmitFeedbackMessage`). Put it in a `List`.
 */
const ExpenseSplitSheet = () => {
    const { t } = useTranslation('group');
    const [isOpen, setIsOpen] = useState(false);
    const { splitMode, includedCount, isSplitBlocked } = useExpenseModalStore(
        useShallow(state => {
            const feedback = state.isSubmitAttempted ? selectExpenseSubmitFeedback(state) : null;

            return {
                splitMode: state.splitMode,
                includedCount: selectIncludedUsers(state).length,
                isSplitBlocked: feedback !== null && SPLIT_BLOCKERS.has(feedback.reason),
            };
        }),
    );
    const title = t('expenses.modal.split.title');

    return (
        <Sheet
            open={isOpen}
            onOpenChange={setIsOpen}
            title={title}
            trigger={
                <ExpensePickerRow
                    icon={
                        <Avatar
                            size="2"
                            radius="medium"
                            variant="soft"
                            color={PROP_COLOR.neutral}
                            fallback={<UsersIcon size={16} />}
                        />
                    }
                    title={title}
                    value={t('expenses.modal.split.summary', {
                        method: t(`expenses.modal.split.${splitMode}`),
                        count: includedCount,
                    })}
                    isInvalid={isSplitBlocked}
                />
            }
            footer={
                <StickyActionBar
                    primary={
                        <Button variant="primary" onClick={() => setIsOpen(false)}>
                            {t('expenses.modal.split.done')}
                        </Button>
                    }
                />
            }
        >
            <ExpenseSplitEditor />
        </Sheet>
    );
};

export { ExpenseSplitSheet };
