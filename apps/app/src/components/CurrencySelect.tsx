import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { EMPTY_CURRENCY_RATES, useCurrencyRatesQuery } from 'entities/currency-rates';

import { PickerRow } from 'basics/list';
import type { SearchSelectProps } from 'components/search-select';
import { SearchSelect } from 'components/search-select';

type Props = Pick<
    SearchSelectProps,
    'contentMaxWidth' | 'contentMinWidth' | 'contentWidth' | 'onChange' | 'triggerWidth'
> & {
    currency?: string;
    isLoading?: boolean;
    triggerElement?: SearchSelectProps['triggerElement'];
    /** The default picker row's label; "Currency" by default. */
    label?: ReactNode;
    /** The default picker row's 32 icon tile. */
    leading?: ReactNode;
};

const CurrencySelect = ({
    onChange,
    isLoading = false,
    currency,
    triggerElement,
    label,
    leading,
    triggerWidth,
    contentWidth,
    contentMinWidth,
    contentMaxWidth,
}: Props) => {
    const { data: currencyRates = EMPTY_CURRENCY_RATES } = useCurrencyRatesQuery();
    const availableCurrencies = useMemo(() => Object.keys(currencyRates.rates), [currencyRates]);
    const defaultCurrency = currencyRates.base;

    const { t } = useTranslation('currencies');
    const [internalCurrency, setInternalCurrency] = useState(currency ?? defaultCurrency ?? '');

    const selectedCurrency =
        currency || internalCurrency || defaultCurrency || availableCurrencies[0] || '';

    const items = useMemo(
        () =>
            availableCurrencies.map(code => ({
                value: code,
                label: `${t(code)}`,
                searchFields: [code, t(code)],
            })),
        [availableCurrencies, t],
    );

    const selectedCurrencyLabel = selectedCurrency ? `${t(selectedCurrency)}` : selectedCurrency;

    // #1008: a picker row (label, value, chevron); put it in a `List`.
    const defaultTriggerElement = (
        <PickerRow
            label={label ?? t('common:fields.currency')}
            leading={leading}
            value={selectedCurrencyLabel}
            isLoading={isLoading}
        />
    );

    const onCurrencyChange = (nextValue: string) => {
        if (currency === undefined) {
            setInternalCurrency(nextValue);
        }

        onChange?.(nextValue);
    };

    return (
        <SearchSelect
            items={items}
            value={selectedCurrency}
            searchPlaceholder={t('searchPlaceholder')}
            emptyText={t('searchEmpty')}
            triggerElement={triggerElement ?? defaultTriggerElement}
            triggerWidth={triggerWidth}
            contentWidth={contentWidth}
            contentMinWidth={contentMinWidth}
            contentMaxWidth={contentMaxWidth}
            onChange={onCurrencyChange}
        />
    );
};

export { CurrencySelect };
