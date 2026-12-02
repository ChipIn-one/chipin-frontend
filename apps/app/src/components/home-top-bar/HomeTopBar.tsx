import { Box } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { useIsUserAdmin } from 'hooks/useSelfUser';

import { TopBar } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';
import { DevMenu } from 'components/DevMenu';
import { ViewModeSwitch } from 'components/ViewModeSwitch';

/**
 * The Home TopBar (#1015, Comp-Nav "large title"): the title-1 "Home" that collapses on scroll,
 * the group/solo switch for an admin, the developer menu below `md` (the sidebar has it from
 * `md`) and, from `sm`, the Add expense primary (a phone has the FAB).
 */
const HomeTopBar = () => {
    const { t } = useTranslation('common');
    const canShowDevMenu = useIsUserAdmin();

    return (
        <TopBar
            variant="large"
            title={t('nav.home')}
            actions={
                <>
                    <ViewModeSwitch />
                    {canShowDevMenu && (
                        <Box display={{ initial: 'block', md: 'none' }}>
                            <DevMenu />
                        </Box>
                    )}
                    <AddExpenseButton type="desktop" />
                </>
            }
        />
    );
};

export { HomeTopBar };
