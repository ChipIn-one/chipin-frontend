import { Box } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';

import { ROUTES } from 'constants/routes';
import { getPreferredModeRoute, isNavigationRouteActive } from 'helpers/routes';
import { useCanAccessSolo, useIsUserAdmin, useSelfUserState } from 'hooks/useSelfUser';
import { selectIsSoloMode, useUiPrefsStore } from 'store/ui-prefs';

import { Avatar } from 'basics/avatar';
import { BrandLockup } from 'basics/brand-lockup';
import { Sidebar, SidebarProfileRow } from 'basics/sidebar';
import { DevMenu } from 'components/DevMenu';

import { DESKTOP_SIDEBAR_WIDTH, getNavElements, SIDEBAR_SECTIONS } from './constants';

/**
 * The desktop navigation from `md` (1024, #1015, #1145): the brand lockup, the four sections, the
 * developer menu for an admin and the profile row (a link to the account settings). No
 * add-expense button: the page header holds it.
 */
const AppSidebar = () => {
    const { pathname } = useLocation();
    const { t } = useTranslation('common');
    const canAccessSolo = useCanAccessSolo();
    const isSoloModeFromStore = useUiPrefsStore(selectIsSoloMode);
    const homeRoute = getPreferredModeRoute(canAccessSolo && isSoloModeFromStore);
    const canShowDevMenu = useIsUserAdmin();
    const { user, isLoading: isUserLoading } = useSelfUserState();
    const items = getNavElements(SIDEBAR_SECTIONS, homeRoute).map(({ labelKey, href, Icon }) => ({
        to: href,
        label: t(labelKey),
        icon: <Icon />,
        isActive: isNavigationRouteActive(pathname, href),
    }));

    return (
        <Box
            display={{ initial: 'none', md: 'block' }}
            width={DESKTOP_SIDEBAR_WIDTH}
            flexShrink="0"
        >
            <Sidebar
                aria-label={t('navigation.main')}
                logo={
                    <Link to={homeRoute}>
                        <BrandLockup />
                    </Link>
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
                        <DevMenu isShowLabel />
                    </Box>
                )}
            </Sidebar>
        </Box>
    );
};

export { AppSidebar };
