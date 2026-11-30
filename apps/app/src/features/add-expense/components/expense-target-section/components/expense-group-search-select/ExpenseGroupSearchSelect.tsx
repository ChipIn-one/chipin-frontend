import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';

import type { Group } from 'entities/groups';
import { useGroups } from 'hooks/useGroupsList';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Avatar } from 'basics/avatar';
import { SearchSelect, type SearchSelectItem } from 'components/search-select';

import { ExpenseSearchSelectContent } from '../../../expense-search-select-content/ExpenseSearchSelectContent';

const ExpenseGroupSearchSelect = () => {
    const { t } = useTranslation('group');
    const groups = useGroups();
    const { groupId, setGroupId } = useExpenseModalStore(
        useShallow(state => ({
            groupId: state.groupId,
            setGroupId: state.setGroupId,
        })),
    );
    let selectedGroup: Group | undefined;
    const items: SearchSelectItem[] = [];

    for (const group of groups) {
        if (group.id === groupId) {
            selectedGroup = group;
        }

        items.push({
            value: group.id,
            label: group.name,
            icon: (
                <Avatar
                    kind="group"
                    name={group.name}
                    src={group.coverUrl}
                    seed={group.id}
                    size={32}
                    decorative
                />
            ),
            searchFields: [group.name],
        });
    }

    return (
        <SearchSelect
            items={items}
            value={groupId}
            searchPlaceholder={t('expenses.modal.groupSearchPlaceholder')}
            emptyText={t('expenses.modal.noGroups')}
            triggerElement={
                <ExpenseSearchSelectContent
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
            onChange={setGroupId}
        />
    );
};

export { ExpenseGroupSearchSelect };
