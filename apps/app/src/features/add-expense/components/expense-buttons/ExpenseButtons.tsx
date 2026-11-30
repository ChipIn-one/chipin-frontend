import { useId } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Flex, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SUBMIT_BLOCKERS } from 'constants/chipin';
import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { type LedgerWriteTarget, useCanQueueLedgerWrite } from 'entities/ledger';
import {
    selectExpenseSubmitFeedback,
    selectIsDirectExpenseWithoutFriend,
} from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Button } from 'basics/buttons';
import { StickyActionBar } from 'basics/overlays';
import { OnlineOnly } from 'components/online-only';

import { useExpenseModalSubmit } from '../../internal/hooks';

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
    const { mode, currency, editedEntryId, isDirectWithoutFriend, isSubmitAttempted } =
        useExpenseModalStore(
            useShallow(state => ({
                mode: state.mode,
                currency: state.currency,
                editedEntryId: state.editContext?.entryId,
                isDirectWithoutFriend: selectIsDirectExpenseWithoutFriend(state),
                isSubmitAttempted: state.isSubmitAttempted,
            })),
        );
    const canQueueOffline = useCanQueueLedgerWrite(
        mode === 'edit' && editedEntryId !== undefined
            ? { kind: 'update', entryId: editedEntryId }
            : CREATE,
    );
    const submitFeedback = useExpenseModalStore(useShallow(selectExpenseSubmitFeedback));
    // KB EXP-064 (#1025): nothing on open; after a blocked press the one explanation of the first
    // blocker, following the input from then on. The amount blocker is shown below the amount
    // field (and a direct expense with no friend has none here: its empty state explains it,
    // EXP-067).
    const feedback =
        !isSubmitAttempted || submitFeedback?.reason === EXPENSE_SUBMIT_BLOCKERS.AMOUNT
            ? null
            : submitFeedback;
    const feedbackId = useId();
    const { isSubmitting, onSubmit } = useExpenseModalSubmit(onClose);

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
                    primary={
                        // KB NET-007: offline the save is disabled with the hint (the form stays
                        // readable) unless the outbox can take it.
                        <OnlineOnly
                            action={ONLINE_ONLY_ACTIONS.expenseSave}
                            canQueueOffline={canQueueOffline}
                        >
                            {/* KB EXP-064: enabled while the input is invalid; a press explains. */}
                            <Button
                                className={styles.save}
                                variant="primary"
                                // EXP-064: the amount's blur toward this press reads its error.
                                data-expense-submit=""
                                disabled={isSubmitting}
                                loading={isSubmitting}
                                aria-describedby={
                                    !isSubmitting && feedback ? feedbackId : undefined
                                }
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
