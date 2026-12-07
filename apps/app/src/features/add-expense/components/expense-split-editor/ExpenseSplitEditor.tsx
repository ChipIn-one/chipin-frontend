import { memo, useMemo } from 'react';
import { CheckIcon, XIcon } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SPLIT_MODES, type ExpenseSplitMode } from 'constants/chipin';
import { formatPercentDifference, formatPercentTotal } from 'helpers/decimalDisplay';
import { LEDGER_SCALE, type Money } from 'shared/money';
import {
    selectAllUsersSelected,
    selectAmountPrecision,
    selectExpenseParticipant,
    selectIsUserLocked,
    selectSplitSummary,
    selectUserAmount,
    selectUserIds,
} from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Amount } from 'basics';
import { Avatar } from 'basics/avatar';
import { Button } from 'basics/buttons';
import { SplitEditor, SplitEditorRow, SplitProgress } from 'basics/split-editor';

import { getSplitParticipantControlData, getSplitProgressState } from './helpers';

/** The methods in the order of the Split sheet (Add expense c). */
const SPLIT_METHODS = [
    { value: EXPENSE_SPLIT_MODES.EQUAL, labelKey: 'expenses.modal.split.equal' },
    { value: EXPENSE_SPLIT_MODES.AMOUNTS, labelKey: 'expenses.modal.split.amounts' },
    { value: EXPENSE_SPLIT_MODES.PERCENT, labelKey: 'expenses.modal.split.percent' },
    { value: EXPENSE_SPLIT_MODES.SHARES, labelKey: 'expenses.modal.split.shares' },
] as const;

const REQUIRED_PERCENT = 100;
const FULL_PROGRESS = 100;
/** The exact ledger amounts, as the Amounts blocker message (`ExpenseSubmitFeedbackMessage`). */
const EXACT_PRECISION = LEDGER_SCALE;

/** The caption key suffix of each progress state. */
const STATE_KEYS = {
    valid: 'Valid',
    under: 'Under',
    over: 'Over',
    idle: 'Idle',
} as const;

interface ExpenseSplitRowProps {
    participantId: string;
}

/** One participant; it subscribes to its own values, so editing a row rerenders only that row. */
const ExpenseSplitRow = memo(({ participantId }: ExpenseSplitRowProps) => {
    const { t } = useTranslation('group');
    const {
        member,
        isCurrentUser,
        isUserIncluded,
        isIncludeLocked,
        calculatedAmount,
        currency,
        precision,
        splitMode,
        percentValue,
        amountValue,
        shareValue,
        setParticipantIncluded,
        setSplitValue,
    } = useExpenseModalStore(
        useShallow(state => ({
            member: selectExpenseParticipant(state, participantId),
            isCurrentUser: state.source.currentUser?.id === participantId,
            isUserIncluded: state.includedParticipantIds[participantId] !== false,
            isIncludeLocked: selectIsUserLocked(state, participantId),
            calculatedAmount: selectUserAmount(state, participantId),
            currency: state.currency,
            precision: selectAmountPrecision(state),
            splitMode: state.splitMode,
            percentValue: state.percentShares[participantId] ?? '0',
            amountValue: state.amountShares[participantId] ?? '0',
            shareValue: state.shareWeights[participantId] ?? '0',
            setParticipantIncluded: state.setParticipantIncluded,
            setSplitValue: state.setSplitValue,
        })),
    );

    if (!member) {
        return null;
    }

    const controlData = getSplitParticipantControlData({
        splitMode,
        percentValue,
        amountValue,
        shareValue,
        currency,
        labels: {
            amountInput: t('expenses.modal.split.participantAmount', { name: member.displayName }),
            percentInput: t('expenses.modal.split.participantPercent', {
                name: member.displayName,
            }),
            percentUnit: t('expenses.modal.split.percentUnit'),
            shareInput: t('expenses.modal.split.participantShares', { name: member.displayName }),
            sharesUnit: t('expenses.modal.split.sharesUnit'),
        },
    });
    // Amounts shows the field only; the field is the share.
    const isShareShown = splitMode !== EXPENSE_SPLIT_MODES.AMOUNTS;

    return (
        <SplitEditorRow
            avatar={
                <Avatar
                    name={member.displayName}
                    src={member.picture}
                    seed={member.id}
                    decorative
                />
            }
            name={member.displayName}
            description={isCurrentUser ? t('expenses.modal.currentUser') : undefined}
            share={
                isShareShown ? (
                    <Amount money={calculatedAmount} tokenCode={currency} precision={precision} />
                ) : undefined
            }
            field={
                controlData
                    ? {
                          value: controlData.value,
                          onChange: nextValue => setSplitValue(participantId, nextValue),
                          label: controlData.inputLabel,
                          unit: controlData.unit,
                          inputMode: controlData.inputMode,
                          width: controlData.width,
                          isDisabled: !isUserIncluded,
                      }
                    : undefined
            }
            include={
                isIncludeLocked
                    ? undefined
                    : {
                          checked: isUserIncluded,
                          onCheckedChange: isChecked =>
                              setParticipantIncluded(participantId, isChecked),
                          label: t('expenses.modal.split.includeParticipant', {
                              name: member.displayName,
                          }),
                      }
            }
        />
    );
});

ExpenseSplitRow.displayName = 'ExpenseSplitRow';

/** The progress line: assigned of the total and what is left or over, with the currency code. */
const ExpenseSplitProgress = () => {
    const { t } = useTranslation('group');
    const { currency, splitMode, isSubmitAttempted, ...summary } = useExpenseModalStore(
        useShallow(state => ({
            ...selectSplitSummary(state),
            currency: state.currency,
            splitMode: state.splitMode,
            isSubmitAttempted: state.isSubmitAttempted,
        })),
    );
    const progressState = getSplitProgressState({ splitMode, ...summary });
    // The exact values at precision 4, as the Amounts blocker message beside the primary shows them.
    const amount = (money: Money) => (
        <Amount money={money} tokenCode={currency} precision={EXACT_PRECISION} />
    );
    const amountComponents = {
        assigned: amount(summary.assignedExactAmount),
        total: amount(summary.totalExactAmount),
        difference: amount(summary.remainderAmount),
    };
    const amountsCaption = (
        <Trans
            t={t}
            i18nKey={`expenses.modal.split.progress.amounts${STATE_KEYS[progressState]}`}
            components={amountComponents}
        />
    );
    let value = progressState === 'idle' ? 0 : summary.progressPercent;
    let caption = amountsCaption;

    // An idle Percent split (a direct expense not ready assigns nothing) says so in money.
    if (splitMode === EXPENSE_SPLIT_MODES.PERCENT && progressState !== 'idle') {
        value = summary.percentCurrent;
        caption = (
            <>
                {t(`expenses.modal.split.progress.percent${STATE_KEYS[progressState]}`, {
                    current: formatPercentTotal(summary.percentCurrent),
                    required: REQUIRED_PERCENT,
                    difference: formatPercentDifference(summary.percentDifference),
                })}
            </>
        );
    } else if (splitMode === EXPENSE_SPLIT_MODES.SHARES) {
        value = progressState === 'valid' ? FULL_PROGRESS : 0;
        caption =
            progressState === 'under' ? (
                <>{t('expenses.modal.split.progress.sharesNone')}</>
            ) : (
                <Trans
                    t={t}
                    i18nKey={
                        progressState === 'idle'
                            ? 'expenses.modal.split.progress.sharesIdle'
                            : 'expenses.modal.split.progress.sharesValid'
                    }
                    count={summary.shareCount}
                    components={amountComponents}
                />
            );
    }

    return (
        <SplitProgress
            state={progressState}
            value={value}
            label={t('expenses.modal.split.totalAssigned')}
            isErrorShown={isSubmitAttempted}
        >
            {caption}
        </SplitProgress>
    );
};

/** Select all / Deselect all, for a group expense only. */
const ExpenseSplitSelectAll = () => {
    const { t } = useTranslation('group');
    const { isAllSelected, isHidden, toggleAllParticipants } = useExpenseModalStore(
        useShallow(state => ({
            isAllSelected: selectAllUsersSelected(state),
            isHidden: state.targetMode !== 'group',
            toggleAllParticipants: state.toggleAllParticipants,
        })),
    );

    if (isHidden) {
        return null;
    }

    const Icon = isAllSelected ? XIcon : CheckIcon;

    return (
        <Button variant="tertiary" size="sm" leadingIcon={<Icon />} onClick={toggleAllParticipants}>
            {isAllSelected
                ? t('expenses.modal.split.deselectAll')
                : t('expenses.modal.split.selectAll')}
        </Button>
    );
};

/**
 * The Add expense split: the SplitEditor on the expense modal store (#1012), the body of the Split
 * sheet (#1080), whose title names it, so the editor has no section title of its own.
 */
const ExpenseSplitEditor = () => {
    const { t } = useTranslation('group');
    const { participantIds, splitMode, setSplitMode } = useExpenseModalStore(
        useShallow(state => ({
            participantIds: selectUserIds(state),
            splitMode: state.splitMode,
            setSplitMode: state.setSplitMode,
        })),
    );
    const methods = useMemo(
        () =>
            SPLIT_METHODS.map(({ value, labelKey }) => ({
                value: value satisfies ExpenseSplitMode,
                label: t(labelKey),
            })),
        [t],
    );

    return (
        <SplitEditor
            methodLabel={t('expenses.modal.split.method')}
            methods={methods}
            method={splitMode}
            onMethodChange={setSplitMode}
            participantsTitle={t('expenses.modal.split.participants')}
            participantsAction={<ExpenseSplitSelectAll />}
            progress={<ExpenseSplitProgress />}
        >
            {participantIds.map(participantId => (
                <ExpenseSplitRow key={participantId} participantId={participantId} />
            ))}
        </SplitEditor>
    );
};

export { ExpenseSplitEditor };
