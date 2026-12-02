import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { getPreferredModeRoute, isNavigationRouteActive } from 'helpers/routes';
import { useAddExpenseAvailability } from 'hooks/useAddExpenseAvailability';

import { TabBar } from 'basics/tab-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';

import { getNavElements, TAB_BAR_SECTIONS } from './constants';

import styles from './AppTabBar.module.css';

/**
 * The app tab bar below `md` (1024, #1015): the four sections as labelled links, the active one
 * with `aria-current="page"`; the Add expense FAB beside it on a phone (#1035). One look in group
 * and solo mode: solo changes only the Home route.
 */
const AppTabBar = () => {
    const { pathname } = useLocation();
    const { t } = useTranslation('common');
    const { isSoloMode } = useAddExpenseAvailability(pathname);
    const items = getNavElements(TAB_BAR_SECTIONS, getPreferredModeRoute(isSoloMode)).map(
        ({ labelKey, href, Icon }) => ({
            to: href,
            label: t(labelKey),
            icon: <Icon />,
            isActive: isNavigationRouteActive(pathname, href),
        }),
    );

    return (
        <TabBar
            className={styles.root}
            aria-label={t('navigation.main')}
            items={items}
            // Toasts sit 16 above the tab bar (#1011, `useToastBottomOffset`).
            data-toast-anchor=""
            // It renders nothing without an add-expense target.
            fab={<AddExpenseButton type="mobile" />}
        />
    );
};

export { AppTabBar };
