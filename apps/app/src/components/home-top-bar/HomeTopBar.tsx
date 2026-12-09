import { Box } from '@radix-ui/themes';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { useIsUserAdmin } from 'hooks/useSelfUser';

import { type TitleFocusLatch, TopBar } from 'basics/top-bar';
import { AddExpenseButton } from 'components/AddExpenseButton';
import { DevMenu } from 'components/DevMenu';
import { ViewModeSwitch } from 'components/ViewModeSwitch';

interface Props {
    /** The "Home" heading: Home moves the focus there when the install card goes (KB USR-104). */
    titleRef?: RefObject<HTMLHeadingElement | null>;
    /** DSH-029 from `lg`: the title takes the focus when Home opens (TopBar `focusTitleOnOpen`). */
    focusTitleOnOpen?: boolean;
    /** The page's latch: Home passes it in both layouts, so crossing `lg` takes no focus. */
    titleFocusLatch?: TitleFocusLatch;
}

/**
 * The Home TopBar (#1015, Comp-Nav "large title"): the title-1 "Home" that collapses on scroll,
 * the group/solo switch for an admin, the developer menu below `md` (the sidebar has it from
 * `md`) and, from `sm`, the Add expense primary (a phone has the FAB).
 */
const HomeTopBar = ({ titleRef, focusTitleOnOpen = false, titleFocusLatch }: Props) => {
    const { t } = useTranslation('common');
    const canShowDevMenu = useIsUserAdmin();

    return (
        <TopBar
            variant="large"
            title={t('nav.home')}
            titleRef={titleRef}
            focusTitleOnOpen={focusTitleOnOpen}
            titleFocusLatch={titleFocusLatch}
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
