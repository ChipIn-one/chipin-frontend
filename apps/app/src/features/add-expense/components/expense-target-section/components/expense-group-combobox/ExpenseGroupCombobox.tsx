import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import type { Group } from 'entities/groups';
import { useGroups } from 'hooks/useGroupsList';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Avatar } from 'basics/avatar';
import { Combobox, type ComboboxItem } from 'basics/combobox';

import { ExpensePickerRow } from '../../../expense-picker-row/ExpensePickerRow';

const ExpenseGroupCombobox = () => {
    const { t } = useTranslation('group');
    const groups = useGroups();
    const { groupId, setGroupId } = useExpenseModalStore(
        useShallow(state => ({
            groupId: state.groupId,
            setGroupId: state.setGroupId,
        })),
    );
    let selectedGroup: Group | undefined;
    const items: ComboboxItem[] = [];

    for (const group of groups) {
        if (group.id === groupId) {
            selectedGroup = group;
        }

        items.push({
            value: group.id,
            label: group.name,
            leading: (
                <Avatar
                    kind="group"
                    name={group.name}
                    src={group.coverUrl}
                    seed={group.id}
                    size={32}
                    decorative
                />
            ),
        });
    }

    return (
        <Combobox
            title={t('expenses.modal.fields.group')}
            items={items}
            value={groupId}
            onChange={setGroupId}
            searchLabel={t('expenses.modal.groupSearchPlaceholder')}
            noResultsText={query => t('expenses.modal.groupNoMatch', { query })}
            emptyText={t('expenses.modal.noGroups')}
            // Recent: the picked group.
            recentValues={[groupId]}
            allLabel={t('expenses.modal.groupAll')}
            trigger={
                <ExpensePickerRow
                    icon={
                        selectedGroup ? (
                            <Avatar
                                kind="group"
                                name={selectedGroup.name}
                                src={selectedGroup.coverUrl}
                                seed={selectedGroup.id}
                                size={32}
                                decorative
                            />
                        ) : null
                    }
                    title={t('expenses.modal.fields.group')}
                    value={selectedGroup?.name ?? t('expenses.modal.fields.group')}
                />
            }
        />
    );
};

export { ExpenseGroupCombobox };
