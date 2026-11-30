import { Container, Flex } from '@radix-ui/themes';
import { LayoutDashboardIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useSwitchAppMode } from 'hooks/useSwitchAppMode';
import { APP_MODES } from 'store/ui-prefs';

import { Button } from 'basics/buttons';
import { SoloInDevelopmentEmptyState } from 'basics/empty-states';
import { DashboardHeader } from 'components/dashboard-summary';
import { InternalPageColumnsFromSm } from 'components/internal-page-layout';

const SoloPage = () => {
    const { t } = useTranslation('common');
    const switchAppMode = useSwitchAppMode();
    // While Solo features are unavailable, each placeholder leads back to the group Dashboard
    // (DSH-016), as the mode switch does.
    const goToDashboardAction = (
        <Button
            variant="secondary"
            size="sm"
            leadingIcon={<LayoutDashboardIcon />}
            onClick={() => switchAppMode(APP_MODES.GROUP)}
        >
            {t('buttons.goToDashboard')}
        </Button>
    );

    return (
        <Container size="4" pb={{ initial: '9', sm: '6' }}>
            <InternalPageColumnsFromSm
                sidePanel={
                    <Flex direction="column" gap="4">
                        <DashboardHeader />

                        <SoloInDevelopmentEmptyState
                            section="summary"
                            action={goToDashboardAction}
                        />
                    </Flex>
                }
            >
                <SoloInDevelopmentEmptyState section="activity" action={goToDashboardAction} />
            </InternalPageColumnsFromSm>
        </Container>
    );
};

export { SoloPage };
