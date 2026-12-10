import { Box } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';

import { PROJECT_NAME } from 'constants/chipin';
import { ROUTES } from 'constants/routes';
import { getPreferredModeRoute, isNavigationRouteActive } from 'helpers/routes';
import { useCanAccessSolo, useIsUserAdmin, useSelfUserState } from 'hooks/useSelfUser';
import {
    selectIsSidebarCollapsed,
    selectIsSoloMode,
    selectSetIsSidebarCollapsed,
    useSidebarStore,
    useUiPrefsStore,
} from 'store/ui-prefs';

import { Avatar } from 'basics/avatar';
import { BrandLockup } from 'basics/brand-lockup';
import { Sidebar, SidebarProfileRow, SidebarRailTooltip } from 'basics/sidebar';
import { DevMenu } from 'components/DevMenu';

import {
    DESKTOP_RAIL_WIDTH,
    DESKTOP_SIDEBAR_WIDTH,
    getNavElements,
    SIDEBAR_SECTIONS,
} from './constants';

import styles from './AppSidebar.module.css';

/**
 * The desktop navigation from `md` (1024, #1015, #1145): the brand lockup, the four sections, the
 * developer menu for an admin and the profile row (a link to the account settings). No
 * add-expense button: the page header holds it.
 *
 * #419 (KB DSH-033): the header button switches it to the 68 icon rail and back; the device's
 * choice (`useSidebarStore`, read before the first render) is kept across routes, reloads and
 * sign-out. Below `md` the sidebar is hidden, so the choice does not apply there.
 */
const AppSidebar = () => {
    const { pathname } = useLocation();
    const { t } = useTranslation('common');
    const canAccessSolo = useCanAccessSolo();
    const isSoloModeFromStore = useUiPrefsStore(selectIsSoloMode);
    const homeRoute = getPreferredModeRoute(canAccessSolo && isSoloModeFromStore);
    const canShowDevMenu = useIsUserAdmin();
    const { user, isLoading: isUserLoading } = useSelfUserState();
    const isCollapsed = useSidebarStore(selectIsSidebarCollapsed);
    const setIsCollapsed = useSidebarStore(selectSetIsSidebarCollapsed);
    const items = getNavElements(SIDEBAR_SECTIONS, homeRoute).map(({ labelKey, href, Icon }) => ({
        to: href,
        label: t(labelKey),
        icon: <Icon />,
        isActive: isNavigationRouteActive(pathname, href),
    }));

    return (
        <Box
            display={{ initial: 'none', md: 'block' }}
            width={isCollapsed ? DESKTOP_RAIL_WIDTH : DESKTOP_SIDEBAR_WIDTH}
            flexShrink="0"
            className={styles.root}
        >
            <Sidebar
                aria-label={t('navigation.main')}
                collapse={{
                    isCollapsed,
                    onToggle: () => setIsCollapsed(!isCollapsed),
                    collapseLabel: t('navigation.collapse'),
                    expandLabel: t('navigation.expand'),
                }}
                logo={
                    <SidebarRailTooltip content={PROJECT_NAME}>
                        <Link to={homeRoute}>
                            <BrandLockup isMarkOnly={isCollapsed} />
                        </Link>
                    </SidebarRailTooltip>
                }
                items={items}
                footer={
                    <SidebarProfileRow
                        to={ROUTES.SETTINGS}
                        avatar={
                            <Avatar
                                name={user?.displayName}
                                src={user?.picture}
                                seed={user?.id}
                                size={32}
                                isLoading={isUserLoading}
                                decorative
                            />
                        }
                        name={user?.displayName ?? ''}
                        meta={t('navigation.account')}
                    />
                }
            >
                {canShowDevMenu && (
                    <Box mt="2">
                        {isCollapsed ? <DevMenu isInSidebarRail /> : <DevMenu isShowLabel />}
                    </Box>
                )}
            </Sidebar>
        </Box>
    );
};

export { AppSidebar };
