import { type ReactElement, type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { EMPTY_CURRENCY_RATES, useCurrencyRatesQuery } from 'entities/currency-rates';
import { userCurrency } from 'entities/users';
import { useUserSetting } from 'hooks/useSelfUser';

import { Combobox } from 'basics/combobox';
import { PickerRow } from 'basics/list';

interface CurrencyComboboxProps {
    /** The picked currency code. */
    value: string;
    onChange: (currency: string) => void;
    /**
     * The codes to pick from; the currencies with a rate by default. A given list (the debts'
     * currencies of Settle up) has no Recent section.
     */
    codes?: readonly string[];
    /** The control that opens the picker (the `AmountField` chip); a `PickerRow` by default. */
    trigger?: ReactElement;
    /** The default picker row's label and the sheet title; "Currency" by default. */
    label?: string;
    /** The default picker row's 32 icon tile. */
    leading?: ReactNode;
    isLoading?: boolean;
    /**
     * KB USR-112 (first-run step 1): the suggested currency, listed first under "Suggested" in
     * place of Recent, then all currencies.
     */
    suggested?: string;
}

/**
 * The currency Combobox (#1014): rows are the code with the currency name after it. Recent is the
 * picked currency, then the user's default currency.
 */
const CurrencyCombobox = ({
    value,
    onChange,
    codes,
    trigger,
    label,
    leading,
    isLoading = false,
    suggested,
}: CurrencyComboboxProps) => {
    const { t } = useTranslation('currencies');
    const { data: currencyRates = EMPTY_CURRENCY_RATES } = useCurrencyRatesQuery();
    const defaultCurrency = useUserSetting(userCurrency);
    const title = label ?? t('common:fields.currency');

    const items = useMemo(
        () =>
            (codes ?? Object.keys(currencyRates.rates)).map(code => {
                const name = t(code);

                // A currency without a name of its own (BTC) reads its code once.
                return name === code
                    ? { value: code, label: code }
                    : { value: code, label: code, detail: name };
            }),
        [codes, currencyRates, t],
    );

    return (
        <Combobox
            title={title}
            trigger={
                trigger ?? (
                    <PickerRow
                        label={title}
                        leading={leading}
                        value={value ? t('codeWithName', { code: value, name: t(value) }) : ''}
                        isLoading={isLoading}
                    />
                )
            }
            items={items}
            value={value}
            onChange={onChange}
            searchLabel={t('searchPlaceholder')}
            noResultsText={query => t('noMatch', { query })}
            emptyText={t('empty')}
            recentValues={
                suggested !== undefined ? [suggested] : codes ? [] : [value, defaultCurrency]
            }
            recentLabel={suggested !== undefined ? t('suggested') : undefined}
            allLabel={t('all')}
        />
    );
};

export { CurrencyCombobox, type CurrencyComboboxProps };
