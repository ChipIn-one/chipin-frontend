import { Container } from '@radix-ui/themes';
import { CheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useIsDesktop } from 'hooks/common';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useCanAccessSolo, useSelfUserState } from 'hooks/useSelfUser';

import { Banner } from 'basics/banner';
import { ListSections } from 'basics/list';
import { TopBar, useTitleFocusLatch } from 'basics/top-bar';
import { SupportingPaneLayout } from 'components/internal-page-layout';
import { OnlineOnlyGroup } from 'components/online-only';

import {
    AccountSection,
    AppSettingsSection,
    DesktopSettingsForm,
    DesktopSettingsPane,
    ExpensePreferencesSection,
    PrivacySecuritySection,
    RegionalSection,
    SoloPreferencesSection,
} from './components';

import styles from './SettingsPage.module.css';

/** #1008: one column of grouped lists on the grey page, sections 24 apart. */
const SettingsPage = () => {
    const isLoading = !useSelfUserState().isFetched;
    const canAccessSolo = useCanAccessSolo();
    const { t } = useTranslation(['common', 'settings']);
    // §2.9: the user settings (`PATCH /users/self`) are changed only online.
    const isSettingsBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.userSettings);
    const isDesktop = useIsDesktop();
    // DSH-029: the title takes the focus once per opening, not again when the window crosses `lg`.
    const titleFocusLatch = useTitleFocusLatch();
    const blockedBanner = isSettingsBlocked && (
        <Banner variant="info">{t('common:outbox.settingsOnlineRequired')}</Banner>
    );

    if (isDesktop) {
        // #1235 from `lg`: the settings form in the content pane; the profile, Premium and sign
        // out in the supporting pane. The two layouts are different trees: crossing `lg` while
        // editing Display name drops the unsaved draft (accepted in review).
        return (
            <Container size="4" pb="6">
                <SupportingPaneLayout
                    pane={<DesktopSettingsPane isLoading={isLoading} />}
                    paneLabel={t('settings:desktop.paneLabel')}
                >
                    <TopBar
                        variant="large"
                        title={t('settings:title')}
                        actions={
                            <span className={styles.status}>
                                <CheckIcon className={styles.statusIcon} aria-hidden />
                                {t('settings:desktop.autosave')}
                            </span>
                        }
                        focusTitleOnOpen
                        titleFocusLatch={titleFocusLatch}
                    />
                    <div className={styles.desktopContent}>
                        {blockedBanner}
                        <DesktopSettingsForm isLoading={isLoading} />
                    </div>
                </SupportingPaneLayout>
            </Container>
        );
    }

    return (
        <Container size="4" pb="6">
            {/* Decides the open too: widening across `lg` later takes no focus (DSH-029). */}
            <TopBar variant="large" title={t('settings:title')} titleFocusLatch={titleFocusLatch} />
            <ListSections>
                {blockedBanner}
                <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                    <AccountSection isLoading={isLoading} />
                </OnlineOnlyGroup>
                <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                    <RegionalSection isLoading={isLoading} />
                </OnlineOnlyGroup>
                <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                    <ExpensePreferencesSection isLoading={isLoading} />
                </OnlineOnlyGroup>
                {canAccessSolo && (
                    <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                        <SoloPreferencesSection isLoading={isLoading} />
                    </OnlineOnlyGroup>
                )}
                <AppSettingsSection isLoading={isLoading} />
                <PrivacySecuritySection isLoading={isLoading} />
            </ListSections>
        </Container>
    );
};

export { SettingsPage };
