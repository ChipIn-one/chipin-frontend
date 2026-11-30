import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { matchLocale, SUPPORTED_LOCALES, type SupportedLocale } from 'helpers/locale';

import { Combobox } from 'basics/combobox';
import { PickerRow } from 'basics/list';

interface Props {
    value: SupportedLocale;
    onChange: (locale: SupportedLocale) => void;
    isLoading?: boolean;
    /** The picker row's label and the sheet title; "Interface language" by default. */
    label?: string;
    /** The picker row's 32 icon tile. */
    leading?: ReactNode;
}

/**
 * #1008: a picker row (label, the language, chevron); put it in a `List`. It opens the Combobox
 * (#1014); with two languages there is no Recent section.
 */
const LanguageSelector = ({ value, onChange, isLoading = false, label, leading }: Props) => {
    const { t } = useTranslation('settings');
    const title = label ?? t('common:fields.interfaceLanguage');

    const items = SUPPORTED_LOCALES.map(locale => ({
        value: locale,
        label: t(`language.options.${locale}`),
        searchFields: [locale],
        lang: locale,
    }));

    const onValueChange = (nextValue: string) => {
        const locale = matchLocale(nextValue);

        if (locale) {
            onChange(locale);
        }
    };

    return (
        <Combobox
            title={title}
            items={items}
            value={value}
            onChange={onValueChange}
            searchLabel={t('regional.languageSearchPlaceholder')}
            noResultsText={query => t('regional.languageNoMatch', { query })}
            emptyText={t('regional.languageEmpty')}
            trigger={
                <PickerRow
                    label={title}
                    leading={leading}
                    value={t(`language.options.${value}`)}
                    isLoading={isLoading}
                />
            }
        />
    );
};

export { LanguageSelector };
