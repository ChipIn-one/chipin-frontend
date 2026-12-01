import { Box, Container, Flex } from '@radix-ui/themes';
import { LogInIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import { PROJECT_NAME } from 'constants/chipin';
import { ROUTES } from 'constants/routes';
import { getHasDesktopSidebar, getIsInviteJoinRoute, getPreferredModeRoute } from 'helpers/routes';
import { SITE_PATHS } from 'helpers/sitePaths';
import { useCanAccessSolo, useIsUserAdmin } from 'hooks/useSelfUser';
import { selectIsAuthResolved, selectIsLoggedIn } from 'store/authSelectors';
import { useAuthStore } from 'store/authStore';
import { selectIsSoloMode, useUiPrefsStore } from 'store/ui-prefs';

import { Button } from 'basics/buttons';
import { ModeLogotype } from 'components/mode-logotype';

import { DevMenu } from './DevMenu';
import { SignInEntry } from './modals/auth-modal';

import styles from './Header.module.css';

const Header = () => {
    const { isAuthResolved, isLoggedIn } = useAuthStore(
        useShallow(state => ({
            isAuthResolved: selectIsAuthResolved(state),
            isLoggedIn: selectIsLoggedIn(state),
        })),
    );
    const canAccessSolo = useCanAccessSolo();
    const canShowDevMenu = useIsUserAdmin();
    const isSoloModeFromStore = useUiPrefsStore(selectIsSoloMode);
    const isSoloMode = canAccessSolo && isSoloModeFromStore;
    const location = useLocation();
    const { t } = useTranslation();

    if (!isAuthResolved) {
        return null;
    }

    // Signed in, the app pages carry their own TopBar and the tab bar or sidebar (#1015): no
    // header. The other signed-in pages (join, not found) keep the logo link; below `sm` only the
    // join pages, which have no other way back to the app (#971).
    if (isLoggedIn && getHasDesktopSidebar(location.pathname)) {
        return null;
    }

    const isHeaderHiddenOnPhone = isLoggedIn && !getIsInviteJoinRoute(location.pathname);
    // Signed out, the logo leads to the site: a plain link, never a router navigation (§2.1).
    const siteHomeHref = SITE_PATHS.home();
    const logo = (
        <ModeLogotype isSoloMode={isLoggedIn && isSoloMode} isModeBadgeVisible={isLoggedIn} />
    );
    // The sign-in page itself needs no sign-in button.
    const isLoginPage = location.pathname === ROUTES.LOGIN;

    return (
        <Box
            className={styles.root}
            display={isHeaderHiddenOnPhone ? { initial: 'none', sm: 'block' } : undefined}
        >
            <Container size="4" p="4">
                <Flex justify="between" align="center">
                    {isLoggedIn ? (
                        <Link
                            className={styles.logo}
                            to={getPreferredModeRoute(isSoloMode)}
                            aria-label={PROJECT_NAME}
                        >
                            {logo}
                        </Link>
                    ) : (
                        <a className={styles.logo} href={siteHomeHref} aria-label={PROJECT_NAME}>
                            {logo}
                        </a>
                    )}

                    <Flex gap="4" align="center">
                        {isLoggedIn && canShowDevMenu && <DevMenu />}
                        {!isLoggedIn && !isLoginPage && (
                            <SignInEntry>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    leadingIcon={<LogInIcon aria-hidden="true" />}
                                >
                                    {t('header.signIn')}
                                </Button>
                            </SignInEntry>
                        )}
                    </Flex>
                </Flex>
            </Container>
        </Box>
    );
};

export { Header };
