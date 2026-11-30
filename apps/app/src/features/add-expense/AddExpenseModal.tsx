import { useCallback, useEffect, useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { selectIsDirectExpenseWithoutFriend } from 'store/expenseModalSelectors';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { FullScreenTask } from 'basics/overlays';

import { ConflictDraftNotice } from './components/conflict-draft-notice/ConflictDraftNotice';
import { ExpenseButtons } from './components/expense-buttons/ExpenseButtons';
import ExpenseDetailsSection from './components/expense-details-section/ExpenseDetailsSection';
import { ExpenseDirectNoFriendState } from './components/expense-direct-no-friend-state/ExpenseDirectNoFriendState';
import ExpenseSplitCard from './components/expense-split-card/ExpenseSplitCard';
import { ExpenseTargetSection } from './components/expense-target-section/ExpenseTargetSection';
import { useExpenseModalOpenChange, useExpenseModalSource } from './internal/hooks';

const AddExpenseModal = () => {
    const { t } = useTranslation('group');
    const {
        isOpened,
        openingContext,
        openingFriendId,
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
    } = useExpenseModalStore(
        useShallow(state => ({
            isOpened: state.isOpened,
            openingContext: state.openingContext,
            openingFriendId: state.openingFriendId,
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
        })),
    );
    // #1010: an edit is dirty once its amount or description differs from what it opened with.
    const [editBaseline, setEditBaseline] = useState(() =>
        isOpened ? { amount, description } : null,
    );
    const [wasOpened, setWasOpened] = useState(isOpened);
    if (wasOpened !== isOpened) {
        setWasOpened(isOpened);
        setEditBaseline(isOpened ? { amount, description } : null);
    }
    // Unsaved input makes close, scrim and Escape ask to discard: a create once anything is typed.
    const isDirty =
        mode === 'edit'
            ? editBaseline !== null &&
              (editBaseline.amount !== amount || editBaseline.description !== description)
            : amount.trim() !== '' || description.trim() !== '';
    const source = useExpenseModalSource({
        context: openingContext,
        friendId: openingFriendId,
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
            open={isOpened}
            onOpenChange={setIsOpened}
            title={t(mode === 'edit' ? 'expenses.modal.titleEdit' : 'expenses.modal.title')}
            description={t(
                mode === 'edit' ? 'expenses.modal.descriptionEdit' : 'expenses.modal.description',
            )}
            dirty={isDirty}
            footer={<ExpenseButtons onClose={close} />}
        >
            <Flex direction="column" gap="4">
                <ConflictDraftNotice />
                <ExpenseDetailsSection />
                <ExpenseTargetSection />
                {isDirectWithoutFriend ? <ExpenseDirectNoFriendState /> : <ExpenseSplitCard />}
            </Flex>
        </FullScreenTask>
    );
};

export { AddExpenseModal };
