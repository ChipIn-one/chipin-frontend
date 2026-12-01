import { useId } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SUBMIT_BLOCKERS } from 'constants/chipin';
import {
    selectCurrencySourceNote,
    selectExpenseSubmitFeedback,
    selectInputFractionDigits,
} from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { AmountField, TextField } from 'basics/field';
import { CurrencyCombobox } from 'components/CurrencyCombobox';

import { EXPENSE_AMOUNT_INPUT_ID } from '../../../../internal/hooks';

import styles from './ExpenseAmountFields.module.css';

/**
 * The blur is the one of a press of the primary (`data-expense-submit` on the editor's submit) or
 * leaves the focus nowhere (a browser that does not focus a pressed button). Any other target
 * (another field, the currency chip) means a later press is not the press that blurred it.
 */
const isSubmitPressBlur = (element: EventTarget | null): boolean =>
    element === null ||
    (element instanceof HTMLElement && element.hasAttribute('data-expense-submit'));

/** The More options row of the short form (KB EXP-075): moving there is not leaving the amount. */
const isMoreOptionsBlur = (element: EventTarget | null): boolean =>
    element instanceof HTMLElement && element.hasAttribute('data-expense-more-options');

const ExpenseAmountFields = () => {
    const { t } = useTranslation('group');
    const currencySourceId = useId();
    const {
        amount,
        currency,
        currencySource,
        fractionDigits,
        description,
        isAmountBlocking,
        isSubmitAttempted,
        setAmount,
        setCurrency,
        setDescription,
        setAmountErrorAnnouncedOnBlur,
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
            isSubmitAttempted: state.isSubmitAttempted,
            setAmount: state.setAmount,
            setCurrency: state.setCurrency,
            setDescription: state.setDescription,
            setAmountErrorAnnouncedOnBlur: state.setAmountErrorAnnouncedOnBlur,
        })),
    );

    return (
        <div className={styles.root}>
            {/* KB EXP-064 (#1025): never on open; the error shows once the field is left or the
                primary was pressed, and then follows the input. It mounts only at that moment, so
                it is a `role="alert"` (the default): announced once as it appears, never with the
                dialog. The chip shows the code and opens the currency picker (#1009, the same
                Combobox and store setter as the Currency row of an edit, #1014); the EXP-074
                source note below describes it. */}
            <AmountField
                id={EXPENSE_AMOUNT_INPUT_ID}
                label={t('common:fields.amount')}
                value={amount}
                onValueChange={setAmount}
                currency={currency}
                renderCurrencyPicker={chip => (
                    <CurrencyCombobox value={currency} trigger={chip} onChange={setCurrency} />
                )}
                currencyDescribedBy={currencySource ? currencySourceId : undefined}
                isBlurIgnored={isMoreOptionsBlur}
                maxFractionDigits={fractionDigits}
                error={isAmountBlocking ? t('expenses.modal.submitFeedback.amount') : undefined}
                isSubmitAttempted={isSubmitAttempted}
                // The alert appears on this blur (it was not shown before): a press of the primary
                // that caused the blur leaves the focus where it is, so it is read once (EXP-064).
                // One-shot: any other blur clears it, so a later press still moves the focus.
                onBlur={event =>
                    setAmountErrorAnnouncedOnBlur(
                        isAmountBlocking &&
                            event.currentTarget.getAttribute('aria-invalid') !== 'true' &&
                            isSubmitPressBlur(event.relatedTarget),
                    )
                }
                onFocus={() => setAmountErrorAnnouncedOnBlur(false)}
                autoFocus
            />

            {/* KB EXP-074: where the automatic currency came from (a new expense only); wraps on
                narrow screens. */}
            {currencySource ? (
                <Text
                    as="p"
                    id={currencySourceId}
                    size="2"
                    color={PROP_COLOR.neutral}
                    m="0"
                    wrap="pretty"
                    className={styles.currencySource}
                >
                    {t(`expenses.modal.currencySource.${currencySource}`)}
                </Text>
            ) : null}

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
