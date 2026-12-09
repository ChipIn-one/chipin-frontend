import { type ReactNode, useId } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Flex, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SUBMIT_BLOCKERS } from 'constants/chipin';
import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { type LedgerWriteTarget, useCanQueueLedgerWrite } from 'entities/ledger';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useConflictDraftStore } from 'store/conflictDraftStore';
import {
    selectExpenseSubmitFeedback,
    selectIsDirectExpenseWithoutFriend,
} from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Button } from 'basics/buttons';
import { StickyActionBar } from 'basics/overlays';
import { OnlineOnly } from 'components/online-only';

import {
    EXPENSE_AMOUNT_INPUT_ID,
    isUnchangedConflictDraft,
    useExpenseModalSubmit,
} from '../../internal/hooks';

import { ExpenseSubmitFeedbackMessage } from './internal/ExpenseSubmitFeedbackMessage';

import styles from './ExpenseButtons.module.css';

interface Props {
    /** Closes the editor after a successful save. */
    onClose: () => void;
}

const CREATE: LedgerWriteTarget = { kind: 'create' };

/**
 * The editor's footer (#1010): the form-level status line and the `StickyActionBar` with the one
 * primary. The close control of the overlay is the only exit, so there is no Cancel.
 */
const ExpenseButtons = ({ onClose }: Props) => {
    const { t } = useTranslation('group');
    const {
        mode,
        currency,
        editedEntryId,
        isDirectWithoutFriend,
        isSubmitAttempted,
        isAmountTouched,
    } = useExpenseModalStore(
        useShallow(state => ({
            mode: state.mode,
            currency: state.currency,
            editedEntryId: state.editContext?.entryId,
            isDirectWithoutFriend: selectIsDirectExpenseWithoutFriend(state),
            isSubmitAttempted: state.isSubmitAttempted,
            isAmountTouched: state.isAmountTouched,
        })),
    );
    const openedDraftEntryId = useConflictDraftStore(state => state.openedEntryId);
    const canQueueOffline = useCanQueueLedgerWrite(
        mode === 'edit' && editedEntryId !== undefined
            ? { kind: 'update', entryId: editedEntryId }
            : CREATE,
    );
    // KB NET-007: offline the OnlineOnly tooltip explains the save; it wins over the hint below.
    const isOfflineBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.expenseSave, {
        canQueueOffline,
    });
    const submitFeedback = useExpenseModalStore(useShallow(selectExpenseSubmitFeedback));
    const { isSubmitting, onSubmit } = useExpenseModalSubmit(onClose);
    // KB EXP-064 (#1025): the first blocker dims the primary (`aria-disabled`: still focusable, a
    // press is a submit attempt), unless it is an unchanged edit of a conflict draft (its save
    // removes the draft).
    const blocker =
        submitFeedback &&
        !isUnchangedConflictDraft(submitFeedback, editedEntryId, openedDraftEntryId)
            ? submitFeedback
            : null;
    const isAmountBlocker = blocker?.reason === EXPENSE_SUBMIT_BLOCKERS.AMOUNT;
    // Before any press: a calm hint under the primary says what is needed, unless the amount's own
    // error (after its blur) already explains it. Never live: nothing is announced on open.
    const isHintShown =
        blocker !== null &&
        !isSubmitAttempted &&
        !(isAmountBlocker && isAmountTouched) &&
        !isSubmitting &&
        !isOfflineBlocked;
    // After a press: the one explanation of the first blocker, following the input from then on.
    // The amount blocker is shown below the amount field (and a direct expense with no friend has
    // none here: its empty state explains it, EXP-067).
    const feedback = isSubmitAttempted && !isAmountBlocker ? blocker : null;
    // The amount's error (below the field) replaced the hint after its blur or a press.
    const isAmountErrorShown = isAmountBlocker && (isAmountTouched || isSubmitAttempted);
    const feedbackId = useId();
    const hintId = useId();
    let hint: ReactNode;
    let describedBy: string | undefined;

    if (isHintShown && isAmountBlocker) {
        hint = t(
            mode === 'edit'
                ? 'expenses.modal.saveHint.amountEdit'
                : 'expenses.modal.saveHint.amount',
        );
    } else if (isHintShown && blocker) {
        hint = <ExpenseSubmitFeedbackMessage feedback={blocker} currency={currency} />;
    }
    if (hint !== undefined) {
        describedBy = hintId;
    } else if (isAmountErrorShown) {
        // The dimmed primary still names why, so a later press is not silent for a screen reader
        // (the alert was read once).
        describedBy = `${EXPENSE_AMOUNT_INPUT_ID}-error`;
    } else if (!isSubmitting && feedback) {
        describedBy = feedbackId;
    }

    return (
        <Flex direction="column" minWidth="0" flexShrink="0">
            <Box px={{ initial: '4', sm: '5' }}>
                <Text
                    as="p"
                    id={feedbackId}
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                    size="2"
                    color={PROP_COLOR.neutral}
                    m="0"
                    wrap="pretty"
                >
                    {!isSubmitting && feedback && (
                        <ExpenseSubmitFeedbackMessage feedback={feedback} currency={currency} />
                    )}
                </Text>
            </Box>
            {/* KB EXP-067: the empty state's invite is the one primary action; no submit. */}
            {!isDirectWithoutFriend && (
                <StickyActionBar
                    primaryHint={hint}
                    primaryHintId={hintId}
                    isPrimaryHintReserved={isAmountErrorShown}
                    primary={
                        // KB NET-007: offline the save is disabled with the hint (the form stays
                        // readable) unless the outbox can take it.
                        <OnlineOnly
                            action={ONLINE_ONLY_ACTIONS.expenseSave}
                            canQueueOffline={canQueueOffline}
                        >
                            {/* KB EXP-064 (#1025): dimmed while blocked, never native `disabled`
                                for validation; a press explains. */}
                            <Button
                                className={styles.save}
                                variant="primary"
                                disabled={isSubmitting}
                                loading={isSubmitting}
                                aria-disabled={blocker ? true : undefined}
                                aria-describedby={describedBy}
                                onClick={onSubmit}
                            >
                                {t(
                                    mode === 'edit'
                                        ? 'common:buttons.save'
                                        : 'common:buttons.addExpense',
                                )}
                            </Button>
                        </OnlineOnly>
                    }
                />
            )}
        </Flex>
    );
};

export { ExpenseButtons };
