import { Container } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useCanAccessSolo, useSelfUserState } from 'hooks/useSelfUser';

import { Banner } from 'basics/banner';
import { ListSections } from 'basics/list';
import { TopBar } from 'basics/top-bar';
import { OnlineOnlyGroup } from 'components/online-only';

import {
    AccountSection,
    AppSettingsSection,
    ExpensePreferencesSection,
    PrivacySecuritySection,
    RegionalSection,
    SoloPreferencesSection,
} from './components';

/** #1008: one column of grouped lists on the grey page, sections 24 apart. */
const SettingsPage = () => {
    const isLoading = !useSelfUserState().isFetched;
    const canAccessSolo = useCanAccessSolo();
    const { t } = useTranslation(['common', 'settings']);
    // §2.9: the user settings (`PATCH /users/self`) are changed only online.
    const isSettingsBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.userSettings);

    return (
        <Container size="4" pb="6">
            <TopBar variant="large" title={t('settings:title')} />
            <ListSections>
                {isSettingsBlocked && (
                    <Banner variant="info">{t('common:outbox.settingsOnlineRequired')}</Banner>
                )}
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
