import { Trans, useTranslation } from 'react-i18next';

import { EXPENSE_SUBMIT_BLOCKERS } from 'constants/chipin';
import { formatPercentDifference, formatPercentTotal } from 'helpers/decimalDisplay';
import { LEDGER_SCALE } from 'shared/money';
import type { ExpenseSubmitFeedback } from 'store/expenseModalSelectors';

import { Amount } from 'basics';

/** The Amounts blocker states the exact ledger amounts, not minor units (#1191). */
const EXACT_PRECISION = LEDGER_SCALE;

interface Props {
    feedback: ExpenseSubmitFeedback;
    currency: string;
}

export const ExpenseSubmitFeedbackMessage = ({ feedback, currency }: Props) => {
    const { t } = useTranslation('group');
    const key = `expenses.modal.submitFeedback.${feedback.reason}`;

    if (
        feedback.reason === EXPENSE_SUBMIT_BLOCKERS.AMOUNTS_UNDER ||
        feedback.reason === EXPENSE_SUBMIT_BLOCKERS.AMOUNTS_OVER
    ) {
        return (
            <Trans
                t={t}
                i18nKey={key}
                components={{
                    current: (
                        <Amount
                            money={feedback.current}
                            tokenCode={currency}
                            precision={EXACT_PRECISION}
                        />
                    ),
                    required: (
                        <Amount
                            money={feedback.required}
                            tokenCode={currency}
                            precision={EXACT_PRECISION}
                        />
                    ),
                    difference: (
                        <Amount
                            money={feedback.difference}
                            tokenCode={currency}
                            precision={EXACT_PRECISION}
                        />
                    ),
                }}
            />
        );
    }

    if (
        feedback.reason === EXPENSE_SUBMIT_BLOCKERS.PERCENT_UNDER ||
        feedback.reason === EXPENSE_SUBMIT_BLOCKERS.PERCENT_OVER
    ) {
        const { current = 0, required = 0, difference = 0 } = feedback;

        return t(key, {
            current: formatPercentTotal(current),
            required: formatPercentTotal(required),
            difference: formatPercentDifference(difference),
        });
    }

    return t(key, {
        current: feedback.current,
        required: feedback.required,
        difference: feedback.difference,
    });
};
