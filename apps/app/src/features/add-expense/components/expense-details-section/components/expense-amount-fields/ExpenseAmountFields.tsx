import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SUBMIT_BLOCKERS } from 'constants/chipin';
import {
    selectCurrencySourceNote,
    selectExpenseSubmitFeedback,
    selectInputFractionDigits,
} from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { AmountField, fieldHintId, TextField } from 'basics/field';
import { CurrencyCombobox } from 'components/CurrencyCombobox';

import { EXPENSE_AMOUNT_INPUT_ID } from '../../../../internal/hooks';

import styles from './ExpenseAmountFields.module.css';

/** The EXP-074 currency note is the amount field's hint. */
const CURRENCY_NOTE_ID = fieldHintId(EXPENSE_AMOUNT_INPUT_ID);

/** The More options row of the short form (KB EXP-075): moving there is not leaving the amount. */
const isMoreOptionsBlur = (element: EventTarget | null): boolean =>
    element instanceof HTMLElement && element.hasAttribute('data-expense-more-options');

const ExpenseAmountFields = () => {
    const { t } = useTranslation('group');
    const {
        amount,
        currency,
        currencySource,
        fractionDigits,
        description,
        isAmountBlocking,
        isAmountErrorShown,
        setAmount,
        setCurrency,
        setDescription,
        markAmountTouched,
    } = useExpenseModalStore(
        useShallow(state => ({
            amount: state.amount,
            currency: state.currency,
            currencySource: selectCurrencySourceNote(state),
            // The currency minor units; more only while the text already has more (an edit of a
            // scale-4 amount, a currency switch), so the value is kept and can still be erased.
            fractionDigits: selectInputFractionDigits(state, state.amount),
            description: state.description,
            // KB EXP-064: when the amount is the first blocking condition, its one explanation
            // sits below the amount field (ExpenseButtons leaves it out of the form-level status).
            isAmountBlocking:
                selectExpenseSubmitFeedback(state)?.reason === EXPENSE_SUBMIT_BLOCKERS.AMOUNT,
            // #1025: the field was left once or the primary was pressed. In the store, so the bar
            // hint of ExpenseButtons gives way to this error (one explanation at a time).
            isAmountErrorShown: state.isAmountTouched || state.isSubmitAttempted,
            setAmount: state.setAmount,
            setCurrency: state.setCurrency,
            setDescription: state.setDescription,
            markAmountTouched: state.markAmountTouched,
        })),
    );

    const amountError = isAmountBlocking ? t('expenses.modal.submitFeedback.amount') : undefined;
    const currencySourceNote = currencySource
        ? t(`expenses.modal.currencySource.${currencySource}`)
        : undefined;
    // The Field renders the hint under this id while no error replaces it.
    const isCurrencyNoteShown =
        currencySourceNote !== undefined && !(isAmountErrorShown && amountError);

    return (
        <div className={styles.root}>
            {/* KB EXP-064 (#1025): never on open; the error shows once the field is left or the
                primary was pressed, and then follows the input. It mounts only at that moment, so
                it is a `role="alert"` (the default): announced once as it appears, never with the
                dialog. It takes the place of the EXP-074 currency note (the field hint, one slot
                of fixed height, so nothing below moves); the note comes back when the error
                clears. The chip shows the code and opens the currency picker (#1009, the same
                Combobox and store setter as the Currency row of an edit, #1014); the note
                describes it while shown. */}
            <AmountField
                id={EXPENSE_AMOUNT_INPUT_ID}
                label={t('common:fields.amount')}
                value={amount}
                onValueChange={setAmount}
                currency={currency}
                renderCurrencyPicker={chip => (
                    <CurrencyCombobox value={currency} trigger={chip} onChange={setCurrency} />
                )}
                hint={currencySourceNote}
                currencyDescribedBy={isCurrencyNoteShown ? CURRENCY_NOTE_ID : undefined}
                maxFractionDigits={fractionDigits}
                error={amountError}
                isErrorVisible={isAmountErrorShown}
                // A move to More options is not leaving the amount (KB EXP-075).
                onBlur={event => {
                    if (!isMoreOptionsBlur(event.relatedTarget)) {
                        markAmountTouched();
                    }
                }}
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
