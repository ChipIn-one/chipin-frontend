import { Theme } from '@radix-ui/themes';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { currencyRatesKeys } from 'entities/currency-rates';
import { i18n } from 'i18n';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';

import { CurrencyCombobox } from './CurrencyCombobox';

const renderCombobox = (props: { value: string; codes?: string[] }) => {
    const client = createTestQueryClient();
    const onChange = vi.fn();

    client.setQueryData(currencyRatesKeys.all, {
        base: 'USD',
        timestamp: 1,
        fetchedAt: 1,
        stale: false,
        rates: { USD: '1', EUR: '0.9', GBP: '0.8' },
    });
    renderWithQueryClient(
        <Theme>
            <CurrencyCombobox {...props} onChange={onChange} />
        </Theme>,
        client,
    );

    return { onChange };
};

test('#1014 the picker row shows the code and name; rows are the code with the name after it', async () => {
    const user = userEvent.setup();
    renderCombobox({ value: 'EUR' });

    await user.click(screen.getByRole('button', { name: /EUR - Euro/ }));

    expect(
        screen.getByRole('combobox', { name: i18n.t('currencies:searchPlaceholder') }),
    ).toBeTruthy();
    // Recent: the picked currency, then the user's default currency (USD without a user).
    const recent = screen.getByRole('group', { name: i18n.t('common:combobox.recent') });
    expect(
        within(recent)
            .getAllByRole('option')
            .map(option => option.textContent),
    ).toEqual(['EUREuro', 'USDUS Dollar']);
    expect(screen.getByRole('group', { name: i18n.t('currencies:all') })).toBeTruthy();
});

test('#1014 a given list of codes has no Recent section', async () => {
    const user = userEvent.setup();
    const { onChange } = renderCombobox({ value: 'USD', codes: ['USD', 'GBP'] });

    await user.click(screen.getByRole('button', { name: /USD - US Dollar/ }));

    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([
        'USDUS Dollar',
        'GBPBritish Pound',
    ]);

    await user.click(screen.getByRole('option', { name: /GBP/ }));
    expect(onChange).toHaveBeenCalledWith('GBP');
});

test('#1014 a currency named by its code reads the code once; an empty list says so', async () => {
    const user = userEvent.setup();
    renderCombobox({ value: 'BTC', codes: ['BTC'] });

    await user.click(screen.getByRole('button', { name: /BTC/ }));
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['BTC']);
});

test('#1014 no currencies: the empty line, not a blank sheet', async () => {
    const user = userEvent.setup();
    renderCombobox({ value: 'USD', codes: [] });

    await user.click(screen.getByRole('button', { name: /USD/ }));
    expect(screen.getByRole('status').textContent).toBe(i18n.t('currencies:empty'));
});
