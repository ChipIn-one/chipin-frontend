import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar } from '@radix-ui/themes';
import { UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { EXPENSE_SUBMIT_BLOCKERS, type ExpenseSubmitBlocker } from 'constants/chipin';
import { selectExpenseSubmitFeedback, selectIncludedUsers } from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Avatar as UserAvatar } from 'basics/avatar';
import { Button } from 'basics/buttons';
import { Sheet, StickyActionBar } from 'basics/overlays';

import { ExpenseHelpInfoButton } from '../expense-help-sheet/ExpenseHelpSheet';
import { ExpensePickerRow } from '../expense-picker-row/ExpensePickerRow';
import {
    ExpenseSplitEditor,
    ExpenseSplitProgress,
} from '../expense-split-editor/ExpenseSplitEditor';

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
 * the `ExpenseSplitEditor` and one primary Done, with the progress line pinned above it (#469).
 * Nothing in the body takes the focus on open: no keyboard until an amount is tapped. The edits go
 * to the store as they are made, so the sheet is not dirty-guarded: Done, close, scrim, Escape and
 * swipe all keep them. After a submit attempt the row is invalid while the split blocks the save;
 * the message stays beside the form's primary (`ExpenseSubmitFeedbackMessage`). Put it in a `List`.
 *
 * `row="with"` is the "With" row of a direct expense instead (owner option B, #1080): the friend's
 * avatar and name. The friend is picked by the include checkbox of the split, so it opens the same
 * sheet; each instance owns its open state, so the focus returns to the row that opened it.
 */
const ExpenseSplitSheet = ({ row = 'split' }: { row?: 'split' | 'with' }) => {
    const { t } = useTranslation('group');
    const [isOpen, setIsOpen] = useState(false);
    const {
        splitMode,
        includedCount,
        isSplitBlocked,
        isFriendMissing,
        friendId,
        friendName,
        friendPicture,
    } = useExpenseModalStore(
        useShallow(state => {
            const feedback = state.isSubmitAttempted ? selectExpenseSubmitFeedback(state) : null;
            const included = selectIncludedUsers(state);
            // The direct expense's friend: the included people other than the viewer.
            const friends = included.filter(user => user.id !== state.source.currentUser?.id);

            return {
                splitMode: state.splitMode,
                includedCount: included.length,
                isSplitBlocked: feedback !== null && SPLIT_BLOCKERS.has(feedback.reason),
                // No friend ticked: the With row is where it is picked, so it shows the error.
                isFriendMissing: feedback?.reason === EXPENSE_SUBMIT_BLOCKERS.PARTICIPANTS,
                friendId: friends[0]?.id,
                friendName: friends.map(user => user.displayName).join(', '),
                friendPicture: friends[0]?.picture,
            };
        }),
    );
    const title = t('expenses.modal.split.title');
    const usersTile = (
        <Avatar
            size="2"
            radius="medium"
            variant="soft"
            color={PROP_COLOR.neutral}
            fallback={<UsersIcon size={16} />}
        />
    );
    const trigger =
        row === 'with' ? (
            <ExpensePickerRow
                icon={
                    friendId === undefined ? (
                        usersTile
                    ) : (
                        <UserAvatar
                            name={friendName}
                            src={friendPicture}
                            seed={friendId}
                            size={32}
                            decorative
                        />
                    )
                }
                title={t('expenses.modal.split.with')}
                value={friendName}
                placeholder={t('expenses.modal.split.withPlaceholder')}
                isInvalid={isFriendMissing}
            />
        ) : (
            <ExpensePickerRow
                icon={usersTile}
                title={title}
                value={t('expenses.modal.split.summary', {
                    method: t(`expenses.modal.split.${splitMode}`),
                    count: includedCount,
                })}
                isInvalid={isSplitBlocked}
            />
        );

    return (
        <Sheet
            open={isOpen}
            onOpenChange={setIsOpen}
            title={title}
            // KB USR-119: one helper line under the title; USR-118: the ⓘ opens How it works.
            subtitle={t('expenses.modal.split.helper')}
            headerAction={<ExpenseHelpInfoButton />}
            trigger={trigger}
            footer={
                <StickyActionBar
                    // The total stays in view above Done however long the list is (#469).
                    summary={<ExpenseSplitProgress />}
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
