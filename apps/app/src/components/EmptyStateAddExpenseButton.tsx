import { CirclePlusIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { useAddExpenseAvailability } from 'hooks/useAddExpenseAvailability';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Button } from 'basics/buttons';

// The `Add Expense` action of an empty feed (EXP-065): the shell action's editor, availability and
// group preselection (the modal reads the group from the route). It is `secondary`, so the header
// action stays the screen's one primary action. Where the shell action is absent
// it is `undefined`, so the empty state has no action slot at all (EXP-061).
const useEmptyStateAddExpenseAction = (): ReactElement | undefined => {
    const { t } = useTranslation('common');
    const location = useLocation();
    const { isVisible } = useAddExpenseAvailability(location.pathname);
    const openExpenseModal = useExpenseModalStore(state => state.open);

    if (!isVisible) {
        return undefined;
    }

    return (
        <Button
            variant="secondary"
            leadingIcon={<CirclePlusIcon aria-hidden="true" />}
            onClick={() => {
                openExpenseModal();
            }}
        >
            {t('buttons.addExpense')}
        </Button>
    );
};

export { useEmptyStateAddExpenseAction };
