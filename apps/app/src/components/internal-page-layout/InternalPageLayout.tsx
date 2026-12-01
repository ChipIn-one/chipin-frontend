import { Box, Flex } from '@radix-ui/themes';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import { useAddExpenseAvailability } from 'hooks/useAddExpenseAvailability';

import { AppSidebar, AppTabBar, DESKTOP_SHELL_MAX_WIDTH } from 'components/nav-bars';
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

    return (
        <>
            <Box
                className={styles.shell}
                maxWidth={DESKTOP_SHELL_MAX_WIDTH}
                mx="auto"
                py={{ lg: '4' }}
            >
                <Flex gap={{ lg: '6' }}>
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
