import {
    Fragment,
    memo,
    type MouseEvent,
    type ReactNode,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { flushSync } from 'react-dom';
import { Trans, useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SPLIT_MODES, type ExpenseSplitMode } from 'constants/chipin';
import { formatPercentDifference, formatPercentTotal } from 'helpers/decimalDisplay';
import { LEDGER_SCALE, type Money } from 'shared/money';
import {
    selectAllUsersSelected,
    selectAmountPrecision,
    selectExpenseParticipant,
    selectIncludedUsers,
    selectIsUserLocked,
    selectPayerId,
    selectSplitSummary,
    selectUserAmount,
    selectUserIds,
    selectUsers,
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

/** The one line under the method on what it does (#469). */
const METHOD_HELP_KEYS = {
    [EXPENSE_SPLIT_MODES.EQUAL]: 'expenses.modal.split.help.equal',
    [EXPENSE_SPLIT_MODES.AMOUNTS]: 'expenses.modal.split.help.amounts',
    [EXPENSE_SPLIT_MODES.PERCENT]: 'expenses.modal.split.help.percent',
    [EXPENSE_SPLIT_MODES.SHARES]: 'expenses.modal.split.help.shares',
} as const satisfies Record<ExpenseSplitMode, string>;

const REQUIRED_PERCENT = 100;
/** The pause between clearing the live region and the next message (ms). */
const ANNOUNCE_DELAY = 50;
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
        isPayer,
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
            isPayer: selectPayerId(state) === participantId,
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
    const share = <Amount money={calculatedAmount} tokenCode={currency} precision={precision} />;
    // The secondary line: who the person is to the viewer ("You", "paid", so a payer left out of
    // the split is still clear, EXP-003), then in Percent and Shares the computed share (#469).
    const meta: ReactNode[] = [];

    if (isCurrentUser) {
        meta.push(
            isPayer ? t('expenses.modal.split.currentUserPaid') : t('expenses.modal.currentUser'),
        );
    } else if (isPayer) {
        meta.push(t('expenses.modal.split.paid'));
    }

    if (controlData && controlData.width === 'compact' && isUserIncluded) {
        meta.push(share);
    }

    const separator = t('expenses.modal.split.metaSeparator');

    return (
        <SplitEditorRow
            avatar={
                <Avatar
                    name={member.displayName}
                    src={member.picture}
                    seed={member.id}
                    size={32}
                    decorative
                />
            }
            name={member.displayName}
            description={
                meta.length > 0
                    ? meta.map((part, index) => (
                          <Fragment key={index}>
                              {index > 0 ? separator : null}
                              {part}
                          </Fragment>
                      ))
                    : undefined
            }
            share={controlData ? undefined : share}
            field={
                controlData
                    ? {
                          value: controlData.value,
                          onChange: nextValue => setSplitValue(participantId, nextValue),
                          label: controlData.inputLabel,
                          unit: controlData.unit,
                          inputMode: controlData.inputMode,
                          width: controlData.width,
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
            excludedLabel={t('expenses.modal.split.notInSplit')}
        />
    );
});

ExpenseSplitRow.displayName = 'ExpenseSplitRow';

/**
 * The progress line: assigned of the total and what is left or over, with the currency code once. The
 * Split sheet pins it above Done (#469), so the total stays in view however long the list is.
 */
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
    // The currency code is shown once, after the total: "120.00 of 120.00 USD" (#469, #1290).
    const amount = (money: Money, withCode = true) => (
        <Amount
            money={money}
            tokenCode={withCode ? currency : undefined}
            precision={EXACT_PRECISION}
        />
    );
    const amountComponents = {
        assigned: amount(summary.assignedExactAmount, false),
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

interface ExpenseSplitSelectionActionProps {
    /** Announces the result politely ("Selection cleared"). */
    onAnnounce: (message: string) => void;
}

/**
 * The one header action of a group expense (#469): none while everyone is in (nothing to clear),
 * "Clear selection" (a quiet text button, no icon) after someone is left out, "Select all" when
 * nobody is ticked. A direct expense has none.
 */
const ExpenseSplitSelectionAction = ({ onAnnounce }: ExpenseSplitSelectionActionProps) => {
    const { t } = useTranslation('group');
    const { isAllSelected, isNoneSelected, isHidden, setAllParticipantsIncluded } =
        useExpenseModalStore(
            useShallow(state => ({
                isAllSelected: selectAllUsersSelected(state),
                isNoneSelected: selectIncludedUsers(state).length === 0,
                isHidden: state.targetMode !== 'group' || selectUsers(state).length === 0,
                setAllParticipantsIncluded: state.setAllParticipantsIncluded,
            })),
        );

    if (isHidden || isAllSelected) {
        return null;
    }

    const onClick = (event: MouseEvent<HTMLButtonElement>) => {
        if (!isNoneSelected) {
            // The button stays (it turns into Select all), so the focus stays on it.
            setAllParticipantsIncluded(false);
            onAnnounce(t('expenses.modal.split.selectionCleared'));
            return;
        }

        // Everyone in: the action goes away, so the focus moves to the first tick (not a field).
        // The rows render first (flushSync), so the focus lands on the tick that stays.
        const people = event.currentTarget.closest('[data-split-people]');
        flushSync(() => setAllParticipantsIncluded(true));
        people?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
        onAnnounce(t('expenses.modal.split.allSelected'));
    };

    return (
        <Button variant="tertiary" size="sm" onClick={onClick}>
            {isNoneSelected
                ? t('expenses.modal.split.selectAll')
                : t('expenses.modal.split.clearSelection')}
        </Button>
    );
};

/**
 * The Add expense split: the SplitEditor on the expense modal store (#1012, #469), the body of the
 * Split sheet (#1080), whose title names it. The progress line is `ExpenseSplitProgress`, which
 * the sheet pins above Done.
 */
const ExpenseSplitEditor = () => {
    const { t } = useTranslation('group');
    const [announcement, setAnnouncement] = useState('');
    const announceTimer = useRef<number | undefined>(undefined);
    // A live region speaks only a change: clear it, then set the message on the next tick, so the
    // same message ("Selection cleared" twice) is announced again.
    const announce = useCallback((message: string) => {
        window.clearTimeout(announceTimer.current);
        setAnnouncement('');
        announceTimer.current = window.setTimeout(() => setAnnouncement(message), ANNOUNCE_DELAY);
    }, []);

    useEffect(() => () => window.clearTimeout(announceTimer.current), []);
    const { participantIds, includedCount, splitMode, setSplitMode } = useExpenseModalStore(
        useShallow(state => ({
            participantIds: selectUserIds(state),
            includedCount: selectIncludedUsers(state).length,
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
            methodHelp={t(METHOD_HELP_KEYS[splitMode])}
            participantsTitle={t('expenses.modal.split.participantsCount', {
                included: includedCount,
                total: participantIds.length,
            })}
            participantsAction={<ExpenseSplitSelectionAction onAnnounce={announce} />}
            participantsAnnouncement={announcement}
        >
            {participantIds.map(participantId => (
                <ExpenseSplitRow key={participantId} participantId={participantId} />
            ))}
        </SplitEditor>
    );
};

export { ExpenseSplitEditor, ExpenseSplitProgress };
