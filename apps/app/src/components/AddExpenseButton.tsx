import { useState } from 'react';
import { Box } from '@radix-ui/themes';
import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { useAddExpenseAvailability } from 'hooks/useAddExpenseAvailability';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { selectHasPinnedPrimary, usePinnedPrimaryStore } from 'store/pinnedPrimaryStore';

import { Button, Fab } from 'basics/buttons';

import { useHideOnScrollDown } from './useHideOnScrollDown';

interface Props {
    /**
     * mobile: the FAB (the phone tab bar places it); desktop: the primary in the page header
     * (TopBar actions) from `sm`, where a phone has the FAB instead (#1015: no FAB on desktop).
     */
    type?: 'mobile' | 'desktop';
}

// Its own component, so only the FAB listens to the scroll.
const AddExpenseFab = ({ label, onClick }: { label: string; onClick: () => void }) => {
    const isScrolledDown = useHideOnScrollDown();
    // A keyboard-focused FAB never slides away: hiding it would drop the focus mid-scroll. Only
    // :focus-visible counts, so a tap (Android focuses it; the dialog returns focus) still hides.
    const [hasFocus, setHasFocus] = useState(false);
    const isHidden = isScrolledDown && !hasFocus;

    return (
        <Fab
            aria-label={label}
            icon={<PlusIcon />}
            isHidden={isHidden}
            // Toasts sit 16 above the FAB while it is shown (#1011); a hidden FAB is no anchor.
            data-toast-anchor={isHidden ? undefined : ''}
            onFocus={event => setHasFocus(event.currentTarget.matches(':focus-visible'))}
            onBlur={() => setHasFocus(false)}
            onClick={onClick}
        />
    );
};

/**
 * The global "Add expense" action. Group and solo use the same primary colour: solo mode shows
 * in the header badge, not by recolouring the primary (#1035).
 */
const AddExpenseButton = ({ type = 'desktop' }: Props) => {
    const { t } = useTranslation('common');
    const location = useLocation();
    const { isVisible } = useAddExpenseAvailability(location.pathname);
    const openExpenseModal = useExpenseModalStore(state => state.open);
    // #1180: a pinned page primary (Add the first expense, Share invite link) replaces the FAB.
    const hasPinnedPrimary = usePinnedPrimaryStore(selectHasPinnedPrimary);

    if (!isVisible) {
        return null;
    }

    const onClickAddExpense = () => {
        openExpenseModal();
    };

    if (type === 'mobile') {
        if (hasPinnedPrimary) {
            return null;
        }

        return <AddExpenseFab label={t('buttons.addExpense')} onClick={onClickAddExpense} />;
    }

    // From `sm` the phone FAB is gone: the page header holds the primary. Not floating.
    return (
        <Box display={{ initial: 'none', sm: 'block' }}>
            <Button variant="primary" leadingIcon={<PlusIcon />} onClick={onClickAddExpense}>
                {t('buttons.addExpense')}
            </Button>
        </Box>
    );
};

export { AddExpenseButton };
