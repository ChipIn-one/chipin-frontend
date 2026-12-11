import { Box, Flex } from '@radix-ui/themes';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import { useAddExpenseAvailability } from 'hooks/useAddExpenseAvailability';
import { selectIsSidebarCollapsed, useSidebarStore } from 'store/ui-prefs';

import {
    AppSidebar,
    AppTabBar,
    DESKTOP_RAIL_SHELL_MAX_WIDTH,
    DESKTOP_SHELL_MAX_WIDTH,
} from 'components/nav-bars';
import { OfflineBanner } from 'components/offline-banner';

import styles from './InternalPageLayout.module.css';

interface Props {
    children: ReactNode;
    /** The outbox badge, banner and sheet (03-16a part B), passed in by the app layer. */
    outbox?: ReactNode;
}

const InternalPageLayout = ({ children, outbox }: Props) => {
    const { pathname } = useLocation();
    // The phone FAB shows exactly when Add Expense is available (AddExpenseButton).
    const { isVisible: isFabVisible } = useAddExpenseAvailability(pathname);
    // KB DSH-029, DSH-033: with the rail the shell is narrower by what the navigation gave back,
    // so the page keeps its widths (content 640, pane 360) and stays centred.
    const isSidebarCollapsed = useSidebarStore(selectIsSidebarCollapsed);

    return (
        <>
            <Box
                className={styles.shell}
                maxWidth={
                    isSidebarCollapsed ? DESKTOP_RAIL_SHELL_MAX_WIDTH : DESKTOP_SHELL_MAX_WIDTH
                }
                mx="auto"
                py={{ md: '4' }}
            >
                <Flex gap={{ md: '6' }}>
                    <AppSidebar />

                    <Box
                        className={styles.content}
                        data-fab-clearance={isFabVisible}
                        flexGrow="1"
                        minWidth="0"
                    >
                        <OfflineBanner />
                        {outbox}
                        {children}
                    </Box>
                </Flex>
            </Box>

            <AppTabBar />
        </>
    );
};

export { InternalPageLayout };
