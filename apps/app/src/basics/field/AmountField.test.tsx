import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { i18n } from 'i18n';
import { currencyCode, type Money, moneyInputText, parseMoneyInput } from 'shared/money';

import { AmountField, type AmountFieldProps } from './AmountField';

const USD = currencyCode('USD');
const JPY = currencyCode('JPY');
const KWD = currencyCode('KWD');
const renderAmount = (money: Money) => `${moneyInputText(money)} ${money.currency}`;

const moneyOf = (text: string, currency = USD): Money => {
    const money = parseMoneyInput(text, currency);
    if (!money) {
        throw new Error(`not an amount: ${text}`);
    }
    return money;
};

type ControlledProps = Partial<Omit<AmountFieldProps, 'max' | 'renderAmount'>> & {
    initialValue?: string;
    max?: Money;
    onChange?: (value: string) => void;
};

const Controlled = ({ initialValue = '', max, onChange, ...props }: ControlledProps) => {
    const [value, setValue] = useState(initialValue);
    const maxProps = max ? { max, renderAmount } : {};

    return (
        <AmountField
            label="Amount"
            currency="USD"
            {...props}
            {...maxProps}
            value={value}
            onValueChange={next => {
                setValue(next);
                onChange?.(next);
            }}
        />
    );
};

const amountInput = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Amount' });

test('#1009 uses the decimal keyboard and takes "." and "," as the separator', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(value: string) => void>();
    const { unmount } = render(<Controlled onChange={onChange} />);

    expect(amountInput().getAttribute('inputmode')).toBe('decimal');
    expect(amountInput().getAttribute('type')).toBe('text');

    await user.type(amountInput(), '12,5');
    expect(onChange).toHaveBeenLastCalledWith('12.5');
    unmount();

    render(<Controlled onChange={onChange} />);
    await user.type(amountInput(), '12.5');
    expect(onChange).toHaveBeenLastCalledWith('12.5');
});

test('#1009 keeps the fraction digits of the currency and at most 10 integer digits', async () => {
    const user = userEvent.setup();
    render(<Controlled maxFractionDigits={2} />);

    await user.type(amountInput(), '12345678901');
    expect(amountInput().value).toBe('1234567890');

    await user.type(amountInput(), '.999');
    expect(amountInput().value).toBe('1234567890.99');
});

test('#1009 shows the amount with the locale decimal separator', async () => {
    await i18n.changeLanguage('ru');
    try {
        render(<Controlled initialValue="12.5" />);

        expect(amountInput().value).toBe('12,5');
        expect(amountInput().getAttribute('placeholder')).toBe('0,00');
    } finally {
        await i18n.changeLanguage('en');
    }
});

test.each([
    ['120.00', 'lg'],
    ['123456789', 'md'],
    ['1234567890.00', 'sm'],
] as const)('#1009 the hero amount %s takes the %s font step', (value, step) => {
    render(<Controlled initialValue={value} />);

    expect(amountInput().getAttribute('data-font-step')).toBe(step);
});

test('#1009 the currency chip is a named button that opens the picker', async () => {
    const user = userEvent.setup();
    const onCurrencyClick = vi.fn();
    render(<Controlled onCurrencyClick={onCurrencyClick} />);

    const chip = screen.getByRole('button', {
        name: i18n.t('common:field.amount.currency', { code: 'USD' }),
    });
    expect(chip.textContent).toBe('USD');

    await user.click(chip);
    expect(onCurrencyClick).toHaveBeenCalledTimes(1);
});

test('#1009 without a picker the code is shown as text, not a button', () => {
    render(<Controlled />);

    expect(screen.getByText('USD')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
});

test('#1009 over the maximum the error shows while typing; within it the remaining hint', async () => {
    const user = userEvent.setup();
    render(<Controlled max={moneyOf('45')} />);

    await user.type(amountInput(), '33');
    expect(screen.queryByRole('alert')).toBeNull();
    const hint = screen.getByText(/12 USD/).closest('[id]');
    expect(hint?.textContent).toBe('Remaining after this: 12 USD');
    expect(amountInput().getAttribute('aria-describedby')).toBe(hint?.id);

    await user.type(amountInput(), '0');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe("Can't be more than 45 USD");
    expect(amountInput().getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByText(/Remaining after this/)).toBeNull();
});

test('#1025 a caller error shows only after a submit attempt; disabled reaches the chip', () => {
    const { rerender } = render(
        <AmountField
            label="Amount"
            currency="USD"
            value=""
            onValueChange={() => undefined}
            error="Enter an amount"
        />,
    );
    expect(screen.queryByRole('alert')).toBeNull();

    rerender(
        <AmountField
            label="Amount"
            currency="USD"
            value=""
            onValueChange={() => undefined}
            onCurrencyClick={() => undefined}
            error="Enter an amount"
            isSubmitAttempted
            disabled
        />,
    );

    expect(screen.getByRole('alert').textContent).toBe('Enter an amount');
    expect(amountInput()).toHaveProperty('disabled', true);
    expect(screen.getByRole('button')).toHaveProperty('disabled', true);
});

test('#1009 the inline variant is the 44 split-row box with the code after the amount', () => {
    render(<Controlled variant="inline" label="Sam share" isLabelHidden initialValue="30" />);

    const input = screen.getByRole('textbox', { name: 'Sam share' });
    expect(input.parentElement?.getAttribute('data-size')).toBe('inline');
    expect(input.hasAttribute('data-font-step')).toBe(false);
    expect(screen.getByText('USD')).toBeTruthy();
});

test('#1009 with a JPY max the field takes no fraction and the limit still applies', async () => {
    const user = userEvent.setup();
    render(<Controlled currency="JPY" max={moneyOf('5000', JPY)} />);

    await user.type(amountInput(), '1000');
    await user.type(amountInput(), '.');
    await user.type(amountInput(), ',');
    expect(amountInput().value).toBe('1000');
    expect(screen.getByText(/4000 JPY/)).toBeTruthy();

    await user.type(amountInput(), '0');
    expect(screen.getByRole('alert').textContent).toBe("Can't be more than 5000 JPY");
});

test('#1009 with a KWD max the field keeps the third fraction digit', async () => {
    const user = userEvent.setup();
    render(<Controlled currency="KWD" max={moneyOf('10', KWD)} />);

    await user.type(amountInput(), '1.2345');

    expect(amountInput().value).toBe('1.234');
});

test('#1009 with a max a pasted "1 234,56" is taken as 1234.56', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(value: string) => void>();
    render(<Controlled max={moneyOf('5000')} onChange={onChange} />);

    await user.click(amountInput());
    await user.paste('1 234,56');

    expect(onChange).toHaveBeenLastCalledWith('1234.56');
    expect(amountInput().value).toBe('1234.56');
});

test('#1009 a separator typed mid-value keeps the caret after it', async () => {
    const user = userEvent.setup();
    render(<Controlled initialValue="125" />);

    await user.type(amountInput(), ',', { initialSelectionStart: 2, initialSelectionEnd: 2 });

    expect(amountInput().value).toBe('12.5');
    expect(amountInput().selectionStart).toBe(3);
});

test('#1009 a press on the box outside the input focuses the input', () => {
    render(<Controlled />);

    const box = amountInput().parentElement;
    if (!box) {
        throw new Error('box not found');
    }
    fireEvent.pointerDown(screen.getByText('USD'));

    expect(document.activeElement).toBe(amountInput());
    expect(box.contains(document.activeElement)).toBe(true);
});
