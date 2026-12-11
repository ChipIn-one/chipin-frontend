import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import { selectPayerUsers } from 'store/expenseModalSelectors';
import { type ExpenseParticipant, useExpenseModalStore } from 'store/expenseModalStore';

import { Avatar } from 'basics/avatar';
import { Combobox, type ComboboxItem } from 'basics/combobox';

import { ExpenseHelpInfoButton } from '../expense-help-sheet/ExpenseHelpSheet';
import { ExpensePickerRow } from '../expense-picker-row/ExpensePickerRow';

const ExpensePayerCombobox = () => {
    const { t } = useTranslation('group');
    const members = useExpenseModalStore(useShallow(selectPayerUsers));
    const { paidById, targetMode, currentUserId, onPaidByChange } = useExpenseModalStore(
        useShallow(state => ({
            paidById: state.paidById,
            targetMode: state.targetMode,
            currentUserId: state.source.currentUser?.id,
            onPaidByChange: state.setPaidById,
        })),
    );

    const items: ComboboxItem[] = [];
    let selectedMember: ExpenseParticipant | undefined;
    let currentMember: ExpenseParticipant | undefined;

    for (const member of members) {
        const label =
            member.id === currentUserId ? t('expenses.modal.currentUser') : member.displayName;

        items.push({
            value: member.id,
            label,
            leading: (
                <Avatar
                    name={member.displayName}
                    src={member.picture}
                    seed={member.id}
                    size={32}
                    decorative
                />
            ),
            searchFields: [member.displayName],
        });

        if (member.id === paidById) {
            selectedMember = member;
        }

        if (member.id === currentUserId) {
            currentMember = member;
        }
    }

    const fallbackMember = targetMode === 'friends' && currentUserId ? currentMember : members[0];
    const resolvedMember = selectedMember ?? fallbackMember;
    const selectedPayer =
        resolvedMember?.id ?? (targetMode === 'friends' ? (currentUserId ?? '') : '');

    const selectedLabel =
        resolvedMember?.id === currentUserId
            ? t('expenses.modal.currentUser')
            : (resolvedMember?.displayName ?? t('expenses.modal.currentUser'));

    return (
        <Combobox
            title={t('common:fields.paidBy')}
            // KB USR-119: one helper line under the title; USR-118: the ⓘ opens How it works.
            subtitle={t('expenses.modal.payerHelper')}
            headerAction={<ExpenseHelpInfoButton />}
            items={items}
            value={selectedPayer}
            onChange={onPaidByChange}
            searchLabel={t('expenses.modal.payerSearchPlaceholder')}
            noResultsText={query => t('expenses.modal.payerNoMatch', { query })}
            emptyText={t('expenses.modal.noMembers')}
            // Recent: the payer, then the user (the usual payer).
            recentValues={[selectedPayer, currentUserId ?? '']}
            allLabel={t('expenses.modal.payerAll')}
            trigger={
                <ExpensePickerRow
                    icon={
                        resolvedMember ? (
                            <Avatar
                                name={resolvedMember.displayName}
                                src={resolvedMember.picture}
                                seed={resolvedMember.id}
                                size={32}
                                decorative
                            />
                        ) : null
                    }
                    title={t('common:fields.paidBy')}
                    value={selectedLabel}
                />
            }
        />
    );
};

export { ExpensePayerCombobox };
