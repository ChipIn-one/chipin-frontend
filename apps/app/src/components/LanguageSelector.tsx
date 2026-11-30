import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { matchLocale, SUPPORTED_LOCALES, type SupportedLocale } from 'helpers/locale';

import { PickerRow } from 'basics/list';
import { SearchSelect } from 'components/search-select';

interface Props {
    value: SupportedLocale;
    onChange: (locale: SupportedLocale) => void;
    isLoading?: boolean;
    /** The picker row's label; "Interface language" by default. */
    label?: ReactNode;
    /** The picker row's 32 icon tile. */
    leading?: ReactNode;
}

/** #1008: a picker row (label, the language, chevron); put it in a `List`. */
const LanguageSelector = ({ value, onChange, isLoading = false, label, leading }: Props) => {
    const { t } = useTranslation('settings');

    const items = SUPPORTED_LOCALES.map(locale => ({
        value: locale,
        label: t(`language.options.${locale}`),
        searchFields: [locale, t(`language.options.${locale}`)],
        lang: locale,
    }));

    const onValueChange = (nextValue: string) => {
        const locale = matchLocale(nextValue);

        if (locale) {
            onChange(locale);
        }
    };

    return (
        <SearchSelect
            items={items}
            value={value}
            searchPlaceholder={t('regional.languageSearchPlaceholder')}
            emptyText={t('regional.languageSearchEmpty')}
            triggerElement={
                <PickerRow
                    label={label ?? t('common:fields.interfaceLanguage')}
                    leading={leading}
                    value={t(`language.options.${value}`)}
                    isLoading={isLoading}
                />
            }
            triggerWidth="full"
            contentWidth="trigger"
            onChange={onValueChange}
        />
    );
};

export { LanguageSelector };
