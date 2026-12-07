import { render } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { currencyCode, fromUnits } from 'shared/money';

import { Amount } from './Amount';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

test('keeps a custom prefix inside the non-wrapping amount', () => {
    const { container } = render(
        <Amount
            value={12.5}
            tokenCode="USD"
            symbol=""
            precision={2}
            type="summary"
            customPrefix="~"
        />,
    );

    expect(container.textContent).toBe('~12.5 USD');
    // One root element holds the prefix and the amount (its `nowrap` lives in the CSS Module).
    expect(container.childElementCount).toBe(1);
    expect(container.firstElementChild?.textContent).toBe('~12.5 USD');
});

test('hides a custom prefix when the tiny-amount indicator is present', () => {
    const { container } = render(
        <Amount
            value={0.004}
            tokenCode="USD"
            symbol=""
            precision={2}
            type="summary"
            customPrefix="~"
        />,
    );

    expect(container.textContent).toBe('< 0.01 USD');
    expect(container.textContent).not.toContain('~');
});

test('preserves tiny-amount formatting without a custom prefix', () => {
    const { container } = render(
        <Amount value={0.004} tokenCode="USD" symbol="" precision={2} type="summary" />,
    );

    expect(container.textContent).toBe('< 0.01 USD');
});

test('#1190 renders money with a custom prefix like the number path', () => {
    const { container } = render(
        <Amount
            money={fromUnits(125_000n, currencyCode('USD'))}
            tokenCode="USD"
            symbol=""
            precision={2}
            type="summary"
            customPrefix="~"
        />,
    );

    expect(container.textContent).toBe('~12.5 USD');
});

test('#1190 shows 0.005 USD as 0.01 without the tiny-amount indicator', () => {
    const { container } = render(
        <Amount
            money={fromUnits(50n, currencyCode('USD'))}
            tokenCode="USD"
            symbol=""
            precision={2}
            type="summary"
            customPrefix="~"
        />,
    );

    expect(container.textContent).toBe('~0.01 USD');
});

// #1211: without a precision, money shows the currency minor units, half-up.
test.each([
    { units: 24_690n, currency: 'KWD', type: 'default', text: '2.469 KWD' },
    { units: 12_345n, currency: 'KWD', type: 'summary', text: '1.235 KWD' },
    { units: 5_000n, currency: 'JPY', type: 'default', text: '1 JPY' },
    { units: 5_000n, currency: 'JPY', type: 'summary', text: '1 JPY' },
    { units: 26_750n, currency: 'USD', type: 'default', text: '2.68 USD' },
    { units: 4n, currency: 'KWD', type: 'summary', text: '< 0.001 KWD' },
    { units: 4_000n, currency: 'JPY', type: 'summary', text: '< 1 JPY' },
    { units: 40n, currency: 'USD', type: 'summary', text: '< 0.01 USD' },
    { units: 12_345_678n, currency: 'KWD', type: 'summary', text: '1.23K KWD' },
] as const)(
    '#1211 $type money of $units $currency defaults to its minor units: "$text"',
    ({ units, currency, type, text }) => {
        const { container } = render(
            <Amount
                money={fromUnits(units, currencyCode(currency))}
                tokenCode={currency}
                symbol=""
                type={type}
            />,
        );

        expect(container.textContent).toBe(text);
    },
);

test('#1211 an explicit precision still wins over the minor units (exact displays)', () => {
    const { container } = render(
        <Amount
            money={fromUnits(12_345n, currencyCode('JPY'))}
            tokenCode="JPY"
            symbol=""
            precision={4}
        />,
    );

    expect(container.textContent).toBe('1.2345 JPY');
});

test('#1211 the value path keeps its automatic precision', () => {
    const { container } = render(<Amount value={1.2345} tokenCode="KWD" symbol="" />);

    expect(container.textContent).toBe('1.2345 KWD');
});
