import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SUBMIT_BLOCKERS } from 'constants/chipin';
import {
    selectExpenseSubmitFeedback,
    selectInputFractionDigits,
} from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { AmountField, TextField } from 'basics/field';

import { EXPENSE_AMOUNT_INPUT_ID, noteAmountErrorAnnounced } from '../../../../internal/hooks';

import styles from './ExpenseAmountFields.module.css';

/** Focus left for another field: a later press of the primary is not the press that blurred it. */
const isTextEntry = (element: EventTarget | null): boolean =>
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement;

const ExpenseAmountFields = () => {
    const { t } = useTranslation('group');
    const {
        amount,
        currency,
        fractionDigits,
        description,
        isAmountBlocking,
        isSubmitAttempted,
        setAmount,
        setDescription,
    } = useExpenseModalStore(
        useShallow(state => ({
            amount: state.amount,
            currency: state.currency,
            // The currency minor units; more only while the text already has more (an edit of a
            // scale-4 amount, a currency switch), so the value is kept and can still be erased.
            fractionDigits: selectInputFractionDigits(state, state.amount),
            description: state.description,
            // KB EXP-064: when the amount is the first blocking condition, its one explanation
            // sits below the amount field (ExpenseButtons leaves it out of the form-level status).
            isAmountBlocking:
                selectExpenseSubmitFeedback(state)?.reason === EXPENSE_SUBMIT_BLOCKERS.AMOUNT,
            isSubmitAttempted: state.isSubmitAttempted,
            setAmount: state.setAmount,
            setDescription: state.setDescription,
        })),
    );

    return (
        <div className={styles.root}>
            {/* KB EXP-064 (#1025): never on open; the error shows once the field is left or the
                primary was pressed, and then follows the input. It mounts only at that moment, so
                it is a `role="alert"` (the default): announced once as it appears, never with the
                dialog. The currency picker stays in ExpenseCurrencyCategoryFields; the chip shows
                the code. */}
            <AmountField
                id={EXPENSE_AMOUNT_INPUT_ID}
                label={t('common:fields.amount')}
                value={amount}
                onValueChange={setAmount}
                currency={currency}
                maxFractionDigits={fractionDigits}
                error={isAmountBlocking ? t('expenses.modal.submitFeedback.amount') : undefined}
                isSubmitAttempted={isSubmitAttempted}
                // The alert appears on this blur (it was not shown before): a press of the primary
                // that caused the blur leaves the focus where it is, so it is read once (EXP-064).
                onBlur={event =>
                    noteAmountErrorAnnounced(
                        isAmountBlocking &&
                            event.currentTarget.getAttribute('aria-invalid') !== 'true' &&
                            !isTextEntry(event.relatedTarget),
                    )
                }
                onFocus={() => noteAmountErrorAnnounced(false)}
                autoFocus
            />

            <TextField
                label={t('common:fields.description')}
                placeholder={t('expenses.modal.fields.descriptionPlaceholder')}
                value={description}
                onChange={event => setDescription(event.target.value)}
            />
        </div>
    );
};

export { ExpenseAmountFields };
