import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Text } from '@radix-ui/themes';
import { RotateCcwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { isUserTime24H as isTime24H, type SelfUserSettings, userLanguage } from 'entities/users';
import { matchLocale, resolveBrowserLocale, type SupportedLocale } from 'helpers/locale';
import { detectDeviceTimezone, formatUtcOffset, getAmPm24Time } from 'helpers/time';
import { useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';

import { List, ListRow, ListRowSkeleton, ListSection, RowValue, SectionHeader } from 'basics/list';
import { SegmentedControl } from 'basics/SegmentedControl';
import { LanguageSelector } from 'components/LanguageSelector';

interface Props {
    isLoading: boolean;
}

const RegionalSection = ({ isLoading }: Props) => {
    const { t } = useTranslation('settings');
    const isUserTime24H = useUserSetting(isTime24H);
    const language = useUserSetting(userLanguage);
    const { updateSelf } = useUpdateSelf();

    const detectedTimezone = detectDeviceTimezone();
    const utcOffset = formatUtcOffset(new Date().getTimezoneOffset());
    const previewTime24 = getAmPm24Time(new Date(), true);
    const previewTime12 = getAmPm24Time(new Date(), false);
    const selectedLanguage = matchLocale(language) ?? 'en';

    const onTimeFormatChange = (value: string) => {
        void updateSelf({
            settings: { timeFormat: value as SelfUserSettings['timeFormat'] },
        });
    };

    const onLanguageChange = (locale: SupportedLocale) => {
        void updateSelf({ settings: { language: locale } });
    };

    const onUseSystemLanguage = () => {
        onLanguageChange(resolveBrowserLocale());
    };

    return (
        <ListSection>
            <SectionHeader as="h2" title={t('regional.title')} />
            <List>
                {isLoading ? (
                    <>
                        <ListRowSkeleton hasLeading={false} />
                        <ListRowSkeleton hasLeading={false} />
                        <ListRowSkeleton hasLeading={false} hasDescription={false} />
                        <ListRowSkeleton hasLeading={false} hasDescription={false} />
                    </>
                ) : (
                    <>
                        <ListRow
                            titleWeight="regular"
                            title={t('regional.autoTimezone')}
                            description={t('regional.autoTimezoneHint')}
                            trailing={
                                <RowValue>
                                    {t('regional.timezoneValue', {
                                        offset: utcOffset,
                                        zone: detectedTimezone,
                                    })}
                                </RowValue>
                            }
                        />
                        <ListRow
                            titleWeight="regular"
                            title={t('regional.timeFormatTitle')}
                            description={t('regional.timeFormatDescription')}
                            trailing={
                                <SegmentedControl
                                    size="2"
                                    aria-label={t('regional.timeFormatTitle')}
                                    value={isUserTime24H ? '24h' : '12h'}
                                    onValueChange={onTimeFormatChange}
                                    items={[
                                        { value: '12h', label: previewTime12 },
                                        { value: '24h', label: previewTime24 },
                                    ]}
                                />
                            }
                        />
                        <LanguageSelector value={selectedLanguage} onChange={onLanguageChange} />
                        <ListRow
                            as="button"
                            titleWeight="regular"
                            leading={<RotateCcwIcon size={20} aria-hidden="true" />}
                            title={t('regional.resetLanguage')}
                            onClick={onUseSystemLanguage}
                        />
                    </>
                )}
            </List>
            <Box px="4" pt="2">
                <Text as="p" size="1" color={PROP_COLOR.neutral}>
                    {t('regional.description')}
                </Text>
            </Box>
        </ListSection>
    );
};

export { RegionalSection };
