import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { userSaveGroupExpensesToSolo, userSoloModeByDefault } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';

import { List, ListRow, ListRowSkeleton, ListSection, RowSwitch, SectionHeader } from 'basics/list';

interface Props {
    isLoading: boolean;
}

const SoloPreferencesSection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const soloModeByDefault = useUserSetting(userSoloModeByDefault);
    const saveGroupExpensesToSolo = useUserSetting(userSaveGroupExpensesToSolo);
    const { updateSelf } = useUpdateSelf();

    const onSoloModeByDefaultChange = (isEnabled: boolean) => {
        void updateSelf({ settings: { soloModeByDefault: isEnabled } });
    };

    const onSaveGroupExpensesToSoloChange = (isEnabled: boolean) => {
        void updateSelf({ settings: { saveGroupExpensesToSolo: isEnabled } });
    };

    return (
        <ListSection>
            <SectionHeader as="h2" title={t('solo.title')} />
            <List>
                {isLoading ? (
                    <>
                        <ListRowSkeleton hasLeading={false} />
                        <ListRowSkeleton hasLeading={false} />
                    </>
                ) : (
                    <>
                        <ListRow
                            as="label"
                            titleWeight="regular"
                            title={t('solo.soloModeTitle')}
                            description={t('solo.soloModeDescription')}
                            trailing={
                                <RowSwitch
                                    tone="solo"
                                    checked={soloModeByDefault}
                                    onCheckedChange={onSoloModeByDefaultChange}
                                />
                            }
                        />
                        <ListRow
                            as="label"
                            titleWeight="regular"
                            title={t('solo.saveGroupToSoloTitle')}
                            description={t('solo.saveGroupToSoloDescription')}
                            trailing={
                                <RowSwitch
                                    tone="solo"
                                    checked={saveGroupExpensesToSolo}
                                    onCheckedChange={onSaveGroupExpensesToSoloChange}
                                />
                            }
                        />
                    </>
                )}
            </List>
            <Box px="4" pt="2">
                <Text as="p" size="1" color={PROP_COLOR.neutral}>
                    {t('solo.description')}
                </Text>
            </Box>
        </ListSection>
    );
};

export { SoloPreferencesSection };
