import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { Banner } from 'basics/banner';
import { List, ListRow, ListRowSkeleton, ListSection, RowSwitch, SectionHeader } from 'basics/list';

interface Props {
    isLoading: boolean;
}

/** The notification settings are not built yet: every switch shows its planned default, disabled. */
const NOTIFICATION_ROWS = [
    { key: 'push', isOn: true },
    { key: 'email', isOn: false },
    { key: 'expenseReminders', isOn: true },
    { key: 'weeklySummary', isOn: false },
] as const;

const NotificationsSection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');

    return (
        <ListSection>
            <SectionHeader as="h2" title={t('notifications.title')} />
            <Box pb="3">
                <Banner variant="info" role="none">
                    {t('notifications.workInProgress')}
                </Banner>
            </Box>
            <List>
                {NOTIFICATION_ROWS.map(({ key, isOn }) =>
                    isLoading ? (
                        <ListRowSkeleton key={key} hasLeading={false} />
                    ) : (
                        <ListRow
                            key={key}
                            as="label"
                            titleWeight="regular"
                            title={t(`notifications.${key}Title`)}
                            description={t(`notifications.${key}Description`)}
                            isDisabled
                            trailing={<RowSwitch checked={isOn} />}
                        />
                    ),
                )}
            </List>
            <Box px="4" pt="2">
                <Text as="p" size="1" color={PROP_COLOR.neutral}>
                    {t('notifications.description')}
                </Text>
            </Box>
        </ListSection>
    );
};

export { NotificationsSection };
