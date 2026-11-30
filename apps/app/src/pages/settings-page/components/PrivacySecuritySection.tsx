import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Box, Text } from '@radix-ui/themes';
import { LogOutIcon, type LucideIcon, MonitorSmartphoneIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { resolveApiErrorMessageFromError } from 'helpers/errors';
import { toast } from 'helpers/toast';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useAuthStore } from 'store/authStore';

import { List, ListRow, ListRowSkeleton, ListSection, SectionHeader } from 'basics/list';
import { useSignOutConfirm } from 'components/sign-out-confirm';

interface Props {
    isLoading: boolean;
}

/** The 40 neutral icon tile of an action row. */
const RowIcon = ({ icon: Icon }: { icon: LucideIcon }) => (
    <Avatar
        size="3"
        radius="medium"
        variant="soft"
        color={PROP_COLOR.neutral}
        fallback={<Icon size={20} aria-hidden="true" />}
    />
);

const PrivacySecuritySection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const logoutOtherDevices = useAuthStore(s => s.logoutOtherDevices);
    const { requestSignOut, dialog: signOutDialog } = useSignOutConfirm();
    const [isLoggingOutOtherDevices, setIsLoggingOutOtherDevices] = useState(false);
    // §2.9: an action row, so the flag is read here instead of an `<OnlineOnly>` wrapper.
    const isLogoutOtherDevicesBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.logoutOtherDevices);

    const onLogoutOtherDevices = () => {
        if (isLoggingOutOtherDevices || isLogoutOtherDevicesBlocked) {
            return;
        }
        setIsLoggingOutOtherDevices(true);

        logoutOtherDevices()
            .then(() => {
                toast.success(t('toasts:settings.logoutOtherDevicesSuccess'));
            })
            .catch((error: unknown) => {
                toast.error(
                    resolveApiErrorMessageFromError(error, t('toasts:common.requestFailed')),
                );
            })
            .finally(() => {
                setIsLoggingOutOtherDevices(false);
            });
    };

    return (
        <ListSection>
            <SectionHeader as="h2" title={t('security.title')} />
            <List dividerInset="leading">
                {isLoading ? (
                    <>
                        <ListRowSkeleton />
                        <ListRowSkeleton />
                    </>
                ) : (
                    <>
                        <ListRow
                            as="button"
                            leading={<RowIcon icon={MonitorSmartphoneIcon} />}
                            title={t('security.logoutOtherDevicesTitle')}
                            description={
                                isLogoutOtherDevicesBlocked
                                    ? t('common:outbox.onlineRequired')
                                    : t(
                                          isLoggingOutOtherDevices
                                              ? 'security.logoutOtherDevicesLoading'
                                              : 'security.logoutOtherDevicesDescription',
                                      )
                            }
                            disabled={isLoggingOutOtherDevices || isLogoutOtherDevicesBlocked}
                            aria-busy={isLoggingOutOtherDevices}
                            onClick={onLogoutOtherDevices}
                        />
                        <ListRow
                            as="button"
                            leading={<RowIcon icon={LogOutIcon} />}
                            title={t('security.signOutTitle')}
                            description={t('security.signOutDescription')}
                            onClick={requestSignOut}
                        />
                    </>
                )}
            </List>
            <Box px="4" pt="2">
                <Text as="p" size="1" color={PROP_COLOR.neutral}>
                    {t('security.description')}
                </Text>
            </Box>
            {signOutDialog}
        </ListSection>
    );
};

export { PrivacySecuritySection };
