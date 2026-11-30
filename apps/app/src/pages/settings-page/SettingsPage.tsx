import { PROP_COLOR } from '@chipin/tokens/theme';
import { Callout, Container } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useCanAccessSolo, useSelfUserState } from 'hooks/useSelfUser';

import { ListSections } from 'basics/list';
import { OnlineOnlyGroup } from 'components/online-only';

import {
    AccountSection,
    AppSettingsSection,
    ExpensePreferencesSection,
    PrivacySecuritySection,
    RegionalSection,
    SettingsPageHeader,
    SoloPreferencesSection,
} from './components';

/** #1008: one column of grouped lists on the grey page, sections 24 apart. */
const SettingsPage = () => {
    const isLoading = !useSelfUserState().isFetched;
    const canAccessSolo = useCanAccessSolo();
    const { t } = useTranslation('common');
    // §2.9: the user settings (`PATCH /users/self`) are changed only online.
    const isSettingsBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.userSettings);

    return (
        <Container size="4" pb={{ initial: '9', sm: '4' }}>
            <SettingsPageHeader isLoading={isLoading} />
            <ListSections>
                {isSettingsBlocked && (
                    <Callout.Root color={PROP_COLOR.neutral} size="1" role="status">
                        <Callout.Text>{t('outbox.settingsOnlineRequired')}</Callout.Text>
                    </Callout.Root>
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
