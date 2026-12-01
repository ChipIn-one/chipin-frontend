import { screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';

import { currencyRatesKeys, EMPTY_CURRENCY_RATES } from 'entities/currency-rates';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';

import { ExpenseCurrencyCategoryFields } from './ExpenseCurrencyCategoryFields';

import 'i18n/index';

const currentUser = { id: 'self', displayName: 'You', picture: null };

beforeEach(() => {
    useExpenseModalStore.getState().reset();
    useExpenseModalStore.getState().initialize({
        context: 'group',
        currentUser,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [{ id: 'group', members: [currentUser] }],
        knownFriends: [],
    });
    useExpenseModalStore.setState({ mode: 'edit' });
});

test('EXP-075 an edit lists the Currency and Category rows; the EXP-074 note is not shown', () => {
    const client = createTestQueryClient();

    client.setQueryData(currencyRatesKeys.all, EMPTY_CURRENCY_RATES);
    renderWithQueryClient(<ExpenseCurrencyCategoryFields />, client);

    const currency = screen.getByRole('button', { name: /^Currency/ });

    expect(currency.textContent).toContain('USD');
    expect(currency.getAttribute('aria-describedby')).toBeNull();
    expect(screen.getByRole('button', { name: /^Category/ })).toBeTruthy();
    expect(screen.queryByText('Your default currency')).toBeNull();
});
