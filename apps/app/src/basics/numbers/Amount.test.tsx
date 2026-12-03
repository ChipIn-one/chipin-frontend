import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { currencyCode, fromUnits } from 'shared/money';

import { Amount } from './index';

const money = (units: bigint, currency: string) => fromUnits(units, currencyCode(currency));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

test('passes the formatted amount callback value as a native number', () => {
    const onClick = vi.fn();

    render(<Amount value="12.5" tokenCode="USD" precision={2} onClick={onClick} />);

    fireEvent.click(screen.getByText('12.5 USD'));

    expect(onClick).toHaveBeenCalledWith({ amountString: '12.50', bigAmount: 12.5 });
});

test('renders zero instead of treating it as missing', () => {
    render(<Amount value={0} tokenCode="USD" precision={2} />);

    expect(screen.getByText('0 USD')).toBeTruthy();
});

test('renders a negative monetary value as its absolute magnitude', () => {
    render(<Amount value={-12.5} tokenCode="USD" precision={2} />);

    expect(screen.getByText('12.5 USD')).toBeTruthy();
    expect(screen.queryByText('-12.5 USD')).toBeNull();
});

test('preserves a negative source value in the click callback', () => {
    const onClick = vi.fn();

    render(<Amount value={-12.5} tokenCode="USD" precision={2} onClick={onClick} />);

    fireEvent.click(screen.getByText('12.5 USD'));

    expect(onClick).toHaveBeenCalledWith({ amountString: '12.50', bigAmount: -12.5 });
});

test('rounds a negative monetary value HALF_UP before displaying its magnitude', () => {
    render(<Amount value={-2.675} tokenCode="USD" precision={2} />);

    expect(screen.getByText('2.68 USD')).toBeTruthy();
});

test('renders a negative too-small monetary value with the existing less-than prefix', () => {
    render(<Amount value={-0.0001} tokenCode="USD" precision={2} />);

    expect(screen.getByText('< 0.01 USD')).toBeTruthy();
});

test('renders a negative KMB monetary value as a positive magnitude', () => {
    render(<Amount value={-2675} tokenCode="USD" type="summary" precision={2} />);

    expect(screen.getByText('2.68K USD')).toBeTruthy();
});

test('renders the less-than prefix for a too-small positive value', () => {
    render(<Amount value={0.0001} tokenCode="USD" precision={2} />);

    expect(screen.getByText('< 0.01 USD')).toBeTruthy();
});

test.each([null, undefined, 'not-a-number', Number.NaN, Number.POSITIVE_INFINITY] as const)(
    'renders a dash for invalid or absent value %s',
    value => {
        render(<Amount value={value} tokenCode="USD" precision={2} />);

        expect(screen.getByText('—')).toBeTruthy();
    },
);

test('renders the integer validation message for a fractional integer amount', () => {
    render(<Amount value={12.5} tokenCode="USD" type="integer" />);

    expect(screen.getByText('amount.notInteger')).toBeTruthy();
});

test.each([
    [125_000n, 'USD', 2, 12.5, '12.5 USD'],
    [855_000n, 'USD', 2, 85.5, '85.5 USD'],
    [26_750n, 'USD', 2, 2.675, '2.68 USD'],
    [12_345n, 'KWD', 3, 1.2345, '1.235 KWD'],
    [5_000n, 'JPY', 0, 0.5, '1 JPY'],
    [4_000n, 'JPY', 0, 0.4, '< 1 JPY'],
    [50n, 'USD', 2, 0.005, '0.01 USD'],
    [49n, 'USD', 2, 0.0049, '< 0.01 USD'],
    [-125_000n, 'USD', 2, -12.5, '12.5 USD'],
] as const)(
    '#1190 renders money %s %s at precision %s like the number %s: %s',
    (units, currency, precision, value, expected) => {
        const { container: fromMoney } = render(
            <Amount money={money(units, currency)} tokenCode={currency} precision={precision} />,
        );
        const { container: fromValue } = render(
            <Amount value={value} tokenCode={currency} precision={precision} />,
        );

        expect(fromMoney.textContent).toBe(expected);
        expect(fromValue.textContent).toBe(expected);
    },
);

test('#1190 keeps the sign of money when isAbsolute is off', () => {
    const { container } = render(
        <Amount money={money(-125_000n, 'USD')} tokenCode="USD" precision={2} isAbsolute={false} />,
    );

    expect(container.textContent).toBe('-12.5 USD');
});

test.each([
    [12_345_000n, 'JPY', 0, '1.24K JPY'],
    [-26_750_000n, 'USD', 2, '2.68K USD'],
    [9_999_950_000n, 'JPY', 0, '1.00M JPY'],
] as const)('#1190 shortens summary money %s %s to %s', (units, currency, precision, expected) => {
    const { container } = render(
        <Amount
            money={money(units, currency)}
            tokenCode={currency}
            precision={precision}
            type="summary"
        />,
    );

    expect(container.textContent).toBe(expected);
});

test('#1190 passes no number in the click callback on the money path', () => {
    const onClick = vi.fn();

    render(
        <Amount money={money(125_000n, 'USD')} tokenCode="USD" precision={2} onClick={onClick} />,
    );

    fireEvent.click(screen.getByText('12.5 USD'));

    expect(onClick).toHaveBeenCalledWith({ amountString: '12.50' });
    expect(onClick.mock.calls[0]?.[0]?.bigAmount).toBeUndefined();
});

test('#1190 renders the integer validation message for fractional money', () => {
    render(<Amount money={money(125_000n, 'USD')} tokenCode="USD" type="integer" />);

    expect(screen.getByText('amount.notInteger')).toBeTruthy();
});

test('#1190 renders whole money in integer mode', () => {
    const { container } = render(
        <Amount money={money(120_000n, 'USD')} tokenCode="USD" type="integer" />,
    );

    expect(container.textContent).toBe('12 USD');
});
