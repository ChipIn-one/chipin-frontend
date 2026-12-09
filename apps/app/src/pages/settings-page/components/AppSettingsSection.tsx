import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Code, Flex, Text } from '@radix-ui/themes';
import { type LucideIcon, MonitorIcon, MoonIcon, RefreshCwIcon, SunIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ThemeName } from 'api/chipin.types';
import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { APP_VERSION } from 'constants/version';
import { userTheme } from 'entities/users';
import { updateServiceWorker } from 'helpers/appUpdate';
import { useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';
import { usePwaStore } from 'store/pwaStore';

import { Button } from 'basics/buttons';
import { List, ListRow, ListRowSkeleton, ListSection, SectionHeader } from 'basics/list';
import { SegmentedControl } from 'basics/SegmentedControl';
import { InstallAppRow } from 'components/install-app';
import { OnlineOnlyGroup } from 'components/online-only';

import styles from './AppSettingsSection.module.css';

interface Props {
    isLoading: boolean;
}

/** #316: the icon hides on narrow controls (see the CSS module); the text never wraps. */
const ThemeOptionLabel = ({ icon: Icon, text }: { icon: LucideIcon; text: string }) => (
    <Flex align="center" justify="center" gap="1" minWidth="0">
        <Icon size={14} className={styles.themeIcon} aria-hidden />
        <span className={styles.themeLabelText}>{text}</span>
    </Flex>
);

const AppSettingsSection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const isSwUpdateAvailable = usePwaStore(s => s.isSwUpdateAvailable);
    const { updateSelf } = useUpdateSelf();
    const theme = useUserSetting(userTheme);

    const onChangeTheme = (value: string) => {
        const nextTheme = value as ThemeName;

        void updateSelf({ settings: { theme: nextTheme } });
    };

    return (
        <ListSection>
            <SectionHeader as="h2" title={t('app.title')} />
            <List>
                {isLoading ? (
                    <>
                        <ListRowSkeleton hasLeading={false} />
                        <ListRowSkeleton hasLeading={false} />
                    </>
                ) : (
                    <>
                        {/* #1133 (KB USR-099): first while ChipIn can be installed here. */}
                        <InstallAppRow />
                        {/* The theme row: its title, then the full-width control under it. */}
                        <div>
                            <ListRow
                                titleWeight="regular"
                                title={t('app.themeTitle')}
                                description={t('app.themeDescription')}
                            />
                            <div className={styles.themeControlRow}>
                                <OnlineOnlyGroup action={ONLINE_ONLY_ACTIONS.userSettings}>
                                    <SegmentedControl
                                        fill
                                        className={styles.themeControl}
                                        aria-label={t('app.themeTitle')}
                                        value={theme}
                                        onValueChange={onChangeTheme}
                                        items={[
                                            {
                                                value: 'dark',
                                                label: (
                                                    <ThemeOptionLabel
                                                        icon={MoonIcon}
                                                        text={t('app.themeOptions.dark')}
                                                    />
                                                ),
                                            },
                                            {
                                                value: 'light',
                                                label: (
                                                    <ThemeOptionLabel
                                                        icon={SunIcon}
                                                        text={t('app.themeOptions.light')}
                                                    />
                                                ),
                                            },
                                            {
                                                value: 'system',
                                                label: (
                                                    <ThemeOptionLabel
                                                        icon={MonitorIcon}
                                                        text={t('app.themeOptions.system')}
                                                    />
                                                ),
                                            },
                                        ]}
                                    />
                                </OnlineOnlyGroup>
                            </div>
                        </div>
                        <ListRow
                            titleWeight="regular"
                            title={t('app.versionTitle')}
                            description={t('app.versionDescription')}
                            trailing={
                                <>
                                    <Code>{APP_VERSION}</Code>
                                    {isSwUpdateAvailable && (
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            leadingIcon={<RefreshCwIcon />}
                                            onClick={() => void updateServiceWorker(true)}
                                        >
                                            {t('app.updateButton')}
                                        </Button>
                                    )}
                                </>
                            }
                        />
                    </>
                )}
            </List>
            <Box px="4" pt="2">
                <Text as="p" size="1" color={PROP_COLOR.neutral}>
                    {t('app.description')}
                </Text>
            </Box>
        </ListSection>
    );
};

export { AppSettingsSection };
