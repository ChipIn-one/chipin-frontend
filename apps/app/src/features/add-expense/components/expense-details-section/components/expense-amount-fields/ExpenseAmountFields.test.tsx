import { Theme } from '@radix-ui/themes';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { currencyRatesKeys } from 'entities/currency-rates';
import { i18n } from 'i18n';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';

import { ExpenseAmountFields } from './ExpenseAmountFields';

const currentUser = { id: 'self', displayName: 'You', picture: null };
const friend = { id: 'friend', displayName: 'Friend', picture: null };

const initialize = (currency: string) => {
    useExpenseModalStore.getState().reset();
    useExpenseModalStore.getState().initialize({
        context: 'group',
        currentUser,
        defaultCurrency: currency,
        defaultCategory: 'food',
        skipCategory: false,
        groups: [{ id: 'group', members: [currentUser, friend] }],
        knownFriends: [],
    });
};

const renderFields = () => render(<ExpenseAmountFields />);

const amountInput = () => screen.getByPlaceholderText('0.00');

beforeEach(() => initialize('USD'));

test('EXP-064 limits the total to the currency minor units: JPY "100.50" is not enterable', () => {
    initialize('JPY');
    renderFields();

    fireEvent.change(amountInput(), { target: { value: '100' } });
    fireEvent.change(amountInput(), { target: { value: '100.5' } });
    fireEvent.change(amountInput(), { target: { value: '100.50' } });

    expect(useExpenseModalStore.getState().amount).toBe('100');
});

test('EXP-064 accepts KWD thousandths and USD cents only', () => {
    initialize('KWD');
    const { unmount } = renderFields();
    fireEvent.change(amountInput(), { target: { value: '1.235' } });
    expect(useExpenseModalStore.getState().amount).toBe('1.235');
    unmount();

    initialize('USD');
    renderFields();
    fireEvent.change(amountInput(), { target: { value: '1.25' } });
    fireEvent.change(amountInput(), { target: { value: '1.255' } });
    expect(useExpenseModalStore.getState().amount).toBe('1.25');
});

test('EXP-064 keeps a USD total on a switch to JPY and still lets it be erased', () => {
    renderFields();
    fireEvent.change(amountInput(), { target: { value: '100.50' } });
    useExpenseModalStore.getState().setCurrency('JPY');

    expect(useExpenseModalStore.getState().amount).toBe('100.50');
    fireEvent.change(amountInput(), { target: { value: '100.5' } });
    fireEvent.change(amountInput(), { target: { value: '100.' } });
    expect(useExpenseModalStore.getState().amount).toBe('100.');
});

test('#725 #1009 names the amount and description inputs with visible labels', () => {
    renderFields();

    const amount = screen.getByRole('textbox', { name: i18n.t('common:fields.amount') });
    const description = screen.getByRole('textbox', {
        name: i18n.t('common:fields.description'),
    });

    expect(amount).toBe(amountInput());
    expect(screen.getByLabelText(i18n.t('common:fields.amount'))).toBe(amount);
    expect(description).toBe(
        screen.getByPlaceholderText(i18n.t('group:expenses.modal.fields.descriptionPlaceholder')),
    );
    expect(screen.getByText(i18n.t('common:fields.description')).tagName).toBe('LABEL');
    expect(amount.getAttribute('inputmode')).toBe('decimal');
});

test('#1009 the amount hero always shows the expense currency code', () => {
    initialize('EUR');
    renderFields();

    expect(screen.getByText('EUR')).toBeTruthy();
});

test.each([
    ['100.', ['100.']],
    ['100.50', ['100.50', '100.5', '100.']],
])(
    '#706 EXP-064 a USD total %s switched to JPY can still be edited around its separator',
    (_, typed) => {
        renderFields();
        for (const value of typed) {
            fireEvent.change(amountInput(), { target: { value } });
        }
        act(() => useExpenseModalStore.getState().setCurrency('JPY'));

        fireEvent.change(amountInput(), { target: { value: '10.' } });
        expect(useExpenseModalStore.getState().amount).toBe('10.');
        fireEvent.change(amountInput(), { target: { value: '510.' } });
        expect(useExpenseModalStore.getState().amount).toBe('510.');
        fireEvent.change(amountInput(), { target: { value: '510.5' } });
        expect(useExpenseModalStore.getState().amount).toBe('510.');
        fireEvent.change(amountInput(), { target: { value: '200' } });
        expect(useExpenseModalStore.getState().amount).toBe('200');
        // Once the separator is gone, a JPY total does not take it back (#706).
        fireEvent.change(amountInput(), { target: { value: '200.' } });
        expect(useExpenseModalStore.getState().amount).toBe('200');
    },
);

const amountMessage = () => i18n.t('group:expenses.modal.submitFeedback.amount');

/** The text of what describes the amount input (its hint or its error). */
const describedText = () =>
    document.getElementById(amountInput().getAttribute('aria-describedby') ?? '')?.textContent;

test('#1025 EXP-064 shows no amount error on open', () => {
    renderFields();

    // #1123: the amount field is never focused by itself on open.
    expect(document.activeElement).not.toBe(amountInput());
    expect(screen.queryByText(amountMessage())).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(amountInput().getAttribute('aria-invalid')).toBeNull();
});

test('#966 #1025 EXP-064 shows the amount error below the field once it is left, as an alert, and follows the input', () => {
    renderFields();
    fireEvent.change(amountInput(), { target: { value: '0' } });
    // Typing alone shows nothing yet.
    expect(screen.queryByText(amountMessage())).toBeNull();

    fireEvent.blur(amountInput());
    const alert = screen.getByRole('alert');
    const message = screen.getByText(amountMessage()).closest('[id]');
    if (!(message instanceof HTMLElement)) {
        throw new Error('amount message not found');
    }
    expect(alert.contains(message)).toBe(true);
    expect(amountInput().getAttribute('aria-invalid')).toBe('true');
    expect(amountInput().getAttribute('aria-describedby')).toBe(message.id);
    expect(message.compareDocumentPosition(amountInput())).toBe(Node.DOCUMENT_POSITION_PRECEDING);

    fireEvent.change(amountInput(), { target: { value: '10' } });
    expect(screen.queryByText(amountMessage())).toBeNull();
    expect(amountInput().getAttribute('aria-invalid')).toBeNull();
    // #1025: the EXP-074 currency note (the field hint) is back in the error's place.
    expect(describedText()).not.toBe(amountMessage());
    expect(describedText()).toMatch(/currency/);

    fireEvent.change(amountInput(), { target: { value: '' } });
    expect(screen.getByRole('alert').textContent).toBe(amountMessage());
});

test('#1025 EXP-064 shows the amount error after a blocked submit attempt', () => {
    renderFields();
    expect(screen.queryByRole('alert')).toBeNull();

    act(() => useExpenseModalStore.getState().attemptSubmit());

    expect(screen.getByRole('alert').textContent).toBe(amountMessage());
    expect(amountInput().getAttribute('aria-invalid')).toBe('true');
});

test('#966 EXP-064 leaves another first blocker off the amount field', () => {
    renderFields();
    act(() => {
        const store = useExpenseModalStore.getState();
        store.toggleAllParticipants();
        store.setAmount('10');
        store.attemptSubmit();
    });
    fireEvent.blur(amountInput());

    expect(screen.queryByText(i18n.t('group:expenses.modal.submitFeedback.amount'))).toBeNull();
    expect(amountInput().getAttribute('aria-invalid')).toBeNull();
    expect(describedText()).toMatch(/currency/);
});

test('#1009 the currency chip opens the currency picker and a pick sets the expense currency', async () => {
    const user = userEvent.setup();
    const client = createTestQueryClient();

    client.setQueryData(currencyRatesKeys.all, {
        base: 'USD',
        timestamp: 1,
        fetchedAt: 1,
        stale: false,
        rates: { USD: '1', EUR: '0.9' },
    });
    renderWithQueryClient(
        <Theme>
            <ExpenseAmountFields />
        </Theme>,
        client,
    );

    const chip = screen.getByRole('button', {
        name: i18n.t('common:field.amount.currency', { code: 'USD' }),
    });

    await user.click(chip);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByPlaceholderText(i18n.t('currencies:searchPlaceholder'))).toBeTruthy();

    await user.click(screen.getByRole('option', { name: new RegExp(i18n.t('currencies:EUR')) }));

    expect(useExpenseModalStore.getState().currency).toBe('EUR');
    expect(useExpenseModalStore.getState().isCurrencyManuallyEdited).toBe(true);
    const eurChip = screen.getByRole('button', {
        name: i18n.t('common:field.amount.currency', { code: 'EUR' }),
    });
    expect(document.activeElement).toBe(eurChip);
});
