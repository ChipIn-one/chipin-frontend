import {
    EXPENSE_SPLIT_MODES,
    EXPENSE_SPLIT_STATUSES,
    type ExpenseSplitMode,
} from 'constants/chipin';
import { isZero, type Money, sign } from 'shared/money';

import type { SplitProgressState } from 'basics/split-editor';

interface SplitControlLabels {
    amountInput: string;
    percentInput: string;
    percentUnit: string;
    shareInput: string;
    sharesUnit: string;
}

interface SplitParticipantControlParams {
    amountValue: string;
    currency: string;
    labels: SplitControlLabels;
    percentValue: string;
    shareValue: string;
    splitMode: ExpenseSplitMode;
}

export interface SplitParticipantControlData {
    inputLabel: string;
    inputMode: 'decimal' | 'numeric';
    unit: string;
    value: string;
    width: 'amount' | 'compact';
}

/** The field of a participant row in the split mode; null in Equal (no field). */
export const getSplitParticipantControlData = ({
    amountValue,
    currency,
    labels,
    percentValue,
    shareValue,
    splitMode,
}: SplitParticipantControlParams): SplitParticipantControlData | null => {
    switch (splitMode) {
        case EXPENSE_SPLIT_MODES.PERCENT:
            return {
                value: percentValue,
                inputMode: 'numeric',
                inputLabel: labels.percentInput,
                unit: labels.percentUnit,
                width: 'compact',
            };
        case EXPENSE_SPLIT_MODES.AMOUNTS:
            return {
                value: amountValue,
                inputMode: 'decimal',
                inputLabel: labels.amountInput,
                unit: currency,
                width: 'amount',
            };
        case EXPENSE_SPLIT_MODES.SHARES:
            return {
                value: shareValue,
                inputMode: 'numeric',
                inputLabel: labels.shareInput,
                unit: labels.sharesUnit,
                width: 'compact',
            };
        case EXPENSE_SPLIT_MODES.EQUAL:
            return null;
    }
};

const PROGRESS_STATES = {
    [EXPENSE_SPLIT_STATUSES.EXACT]: 'valid',
    [EXPENSE_SPLIT_STATUSES.UNDER]: 'under',
    [EXPENSE_SPLIT_STATUSES.OVER]: 'over',
} as const satisfies Record<string, SplitProgressState>;

interface SplitProgressParams {
    splitMode: ExpenseSplitMode;
    status: keyof typeof PROGRESS_STATES;
    percentStatus: keyof typeof PROGRESS_STATES;
    isReady: boolean;
    totalAmount: Money;
    assignedAmount: Money;
    shareCount: number;
}

/**
 * The progress line state. A direct expense that is not ready (not exactly the viewer and one
 * friend) assigns nothing: idle. Percent follows the entered percentages; Shares is valid with any
 * positive share total and a positive amount (it always splits the full amount) and "under" while
 * every share is 0; Equal and Amounts follow the assigned money. With no amount and nothing
 * assigned the line is idle.
 */
export const getSplitProgressState = ({
    splitMode,
    status,
    percentStatus,
    isReady,
    totalAmount,
    assignedAmount,
    shareCount,
}: SplitProgressParams): SplitProgressState => {
    if (!isReady) {
        return 'idle';
    }

    if (splitMode === EXPENSE_SPLIT_MODES.PERCENT) {
        return PROGRESS_STATES[percentStatus];
    }

    if (splitMode === EXPENSE_SPLIT_MODES.SHARES) {
        if (shareCount <= 0) {
            return 'under';
        }

        return sign(totalAmount) > 0 ? 'valid' : 'idle';
    }

    if (isZero(totalAmount) && isZero(assignedAmount)) {
        return 'idle';
    }

    return PROGRESS_STATES[status];
};
