import { useCallback, useEffect, useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { useIsLedgerEntryCreating, useIsLedgerEntryUpdating } from 'hooks/useLedgerMutations';
import {
    selectExpensePayload,
    selectIsDirectExpenseWithoutFriend,
} from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';
import type { ExpenseModalState } from 'store/expenseModalTypes';
import { buildExpenseUpdateParams } from 'store/expenseModalUpdate';
import { useOnboardingStore } from 'store/onboardingStore';

import { List } from 'basics/list';
import { FullScreenTask } from 'basics/overlays';

import { ConflictDraftNotice } from './components/conflict-draft-notice/ConflictDraftNotice';
import { ExpenseButtons } from './components/expense-buttons/ExpenseButtons';
import { ExpenseDetailsSection } from './components/expense-details-section/ExpenseDetailsSection';
import { ExpenseDirectNoFriendState } from './components/expense-direct-no-friend-state/ExpenseDirectNoFriendState';
import { ExpenseShortForm } from './components/expense-short-form/ExpenseShortForm';
import { ExpenseSplitSheet } from './components/expense-split-sheet/ExpenseSplitSheet';
import { ExpenseTargetSection } from './components/expense-target-section/ExpenseTargetSection';
import { RecreateNotice } from './components/recreate-notice/RecreateNotice';
import { useExpenseModalOpenChange, useExpenseModalSource } from './internal/hooks';

/**
 * #1010: an edit with a valid form is dirty when it would change the saved expense (any field:
 * payer, split, category too; a restored edit draft as well). Null while the form is invalid: the
 * caller then compares the edit fields with what the form opened with.
 */
const selectEditChanges = (state: ExpenseModalState): boolean | null => {
    if (state.mode !== 'edit' || !state.editContext) {
        return null;
    }
    const payload = selectExpensePayload(state);

    return payload ? buildExpenseUpdateParams(state.editContext.original, payload) !== null : null;
};

/** The fields an edit can change, compared while the form is invalid (no payload to diff). */
const selectEditFields = (state: ExpenseModalState) => ({
    amount: state.amount,
    description: state.description,
    currency: state.currency,
    category: state.category,
    paidById: state.paidById,
    splitMode: state.splitMode,
    percentShares: state.percentShares,
    amountShares: state.amountShares,
    shareWeights: state.shareWeights,
    includedParticipantIds: state.includedParticipantIds,
});

type EditFields = ReturnType<typeof selectEditFields>;

const isSameRecord = (
    left: Record<string, string | boolean>,
    right: Record<string, string | boolean>,
): boolean => {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);

    return [...keys].every(key => left[key] === right[key]);
};

const areEditFieldsEqual = (left: EditFields, right: EditFields): boolean =>
    left.amount === right.amount &&
    left.description === right.description &&
    left.currency === right.currency &&
    left.category === right.category &&
    left.paidById === right.paidById &&
    left.splitMode === right.splitMode &&
    isSameRecord(left.percentShares, right.percentShares) &&
    isSameRecord(left.amountShares, right.amountShares) &&
    isSameRecord(left.shareWeights, right.shareWeights) &&
    isSameRecord(left.includedParticipantIds, right.includedParticipantIds);

const isSameDay = (left: Date, right: Date): boolean =>
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate();

/**
 * KB EXP-075: a new expense whose More options were changed (a category other than the one it
 * opened with, a day other than today) is dirty like typed input. The opening category is the
 * source default: the store sets it only when the editor opens.
 */
const selectIsCreateOptionChanged = (state: ExpenseModalState): boolean =>
    state.mode === 'create' &&
    (state.category !== (state.source.skipCategory ? '' : state.source.defaultCategory) ||
        !isSameDay(new Date(state.date * 1000), new Date()));

const AddExpenseModal = () => {
    const { t } = useTranslation('group');
    const {
        isOpened,
        openingContext,
        openingFriendId,
        openingParticipantIds,
        mode,
        setIsOpened,
        close,
        initialize,
        applyLateGroups,
        applyLateKnownFriends,
        reset,
        isDirectWithoutFriend,
        amount,
        description,
        isCreateOptionChanged,
    } = useExpenseModalStore(
        useShallow(state => ({
            isOpened: state.isOpened,
            openingContext: state.openingContext,
            openingFriendId: state.openingFriendId,
            openingParticipantIds: state.openingParticipantIds,
            mode: state.mode,
            setIsOpened: state.setIsOpened,
            close: state.close,
            initialize: state.initialize,
            applyLateGroups: state.applyLateGroups,
            applyLateKnownFriends: state.applyLateKnownFriends,
            reset: state.reset,
            isDirectWithoutFriend: selectIsDirectExpenseWithoutFriend(state),
            amount: state.amount,
            description: state.description,
            isCreateOptionChanged: selectIsCreateOptionChanged(state),
        })),
    );
    // #1010: the edit fields as the form opened, for an edit whose input is invalid right now
    // (an unbalanced split, the friend unticked): it is dirty once any of them differs.
    const editFields = useExpenseModalStore(useShallow(selectEditFields));
    const [editBaseline, setEditBaseline] = useState(() => (isOpened ? editFields : null));
    const [wasOpened, setWasOpened] = useState(isOpened);
    if (wasOpened !== isOpened) {
        setWasOpened(isOpened);
        setEditBaseline(isOpened ? editFields : null);
    }
    const editChanges = useExpenseModalStore(selectEditChanges);
    // KB USR-111: a form that opens by itself (the draft reopened after a reload) waits while a
    // first-run step is open; the store keeps it open, so it shows once the steps end.
    const isOnboardingOpen = useOnboardingStore(state => state.isOpen);
    // Saving: the close control is disabled and nothing dismisses the form.
    const isCreating = useIsLedgerEntryCreating();
    const isUpdating = useIsLedgerEntryUpdating();
    const isSaving = mode === 'edit' ? isUpdating : isCreating;
    // Unsaved input makes close, scrim and Escape ask to discard: a create once anything is typed.
    const isDirty =
        mode === 'edit'
            ? (editChanges ??
              (editBaseline !== null && !areEditFieldsEqual(editBaseline, editFields)))
            : amount.trim() !== '' || description.trim() !== '' || isCreateOptionChanged;
    const source = useExpenseModalSource({
        context: openingContext,
        friendId: openingFriendId,
        participantIds: openingParticipantIds,
    });
    const onReset = useCallback(() => {
        if (isOpened) {
            if (mode === 'create') {
                initialize(source);
            }
            return;
        }

        reset();
    }, [initialize, isOpened, mode, reset, source]);

    useExpenseModalOpenChange(isOpened, onReset);

    // The groups list can load after the modal opened (#718): the store takes it and picks the
    // default group unless a target is already set. KB EXP-067: so do the known friends, which make
    // a direct expense usable without a reload.
    useEffect(() => {
        applyLateGroups(source);
        applyLateKnownFriends(source);
    }, [applyLateGroups, applyLateKnownFriends, source]);

    // Owner Q2 (#1010): a FullScreenTask on phone ("New expense", one primary in the
    // StickyActionBar), a 560 Dialog with a right-aligned footer from `sm`. The close control is
    // the only exit, so there is no Cancel.
    return (
        <FullScreenTask
            open={isOpened && !isOnboardingOpen}
            onOpenChange={setIsOpened}
            title={t(mode === 'edit' ? 'expenses.modal.titleEdit' : 'expenses.modal.title')}
            description={t(
                mode === 'edit' ? 'expenses.modal.descriptionEdit' : 'expenses.modal.description',
            )}
            dirty={isDirty}
            busy={isSaving}
            footer={<ExpenseButtons onClose={close} />}
        >
            <Flex direction="column" gap="4">
                <ConflictDraftNotice />
                <RecreateNotice />
                {/* KB EXP-075: a new expense opens in the short view; an edit shows every option. */}
                {mode === 'edit' ? (
                    <>
                        <ExpenseDetailsSection />
                        <ExpenseTargetSection />
                        {/* #1080: the split is edited in the Split sheet its row opens. */}
                        {isDirectWithoutFriend ? (
                            <ExpenseDirectNoFriendState />
                        ) : (
                            <List>
                                <ExpenseSplitSheet />
                            </List>
                        )}
                    </>
                ) : (
                    <ExpenseShortForm />
                )}
            </Flex>
        </FullScreenTask>
    );
};

export { AddExpenseModal };
