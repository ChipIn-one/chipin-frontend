import { Container } from '@radix-ui/themes';
import { LayoutDashboardIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useSwitchAppMode } from 'hooks/useSwitchAppMode';
import { APP_MODES } from 'store/ui-prefs';

import { Button } from 'basics/buttons';
import { EmptyStatePreset } from 'components/empty-state-preset';
import { HomeTopBar } from 'components/home-top-bar';
import { InternalPageColumnsFromSm } from 'components/internal-page-layout';

const SoloPage = () => {
    const { t } = useTranslation('common');
    const switchAppMode = useSwitchAppMode();
    // While Solo features are unavailable, each placeholder leads back to the group Dashboard
    // (DSH-016), as the mode switch does: tertiary sm in the inline summary, secondary under the
    // activity spot (#1016).
    const goToDashboardAction = (variant: 'secondary' | 'tertiary') => (
        <Button
            variant={variant}
            size={variant === 'tertiary' ? 'sm' : 'md'}
            leadingIcon={<LayoutDashboardIcon />}
            onClick={() => switchAppMode(APP_MODES.GROUP)}
        >
            {t('buttons.goToDashboard')}
        </Button>
    );

    return (
        <Container size="4" pb="6">
            <HomeTopBar />
            <InternalPageColumnsFromSm
                sidePanel={
                    <EmptyStatePreset
                        name="soloInDevelopment"
                        section="summary"
                        action={goToDashboardAction('tertiary')}
                    />
                }
            >
                <EmptyStatePreset
                    name="soloInDevelopment"
                    section="activity"
                    action={goToDashboardAction('secondary')}
                />
            </InternalPageColumnsFromSm>
        </Container>
    );
};

export { SoloPage };
