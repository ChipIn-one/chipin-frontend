import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { i18n } from 'i18n';
import { currencyCode, fromUnits } from 'shared/money';

import { BalanceText } from './BalanceText';

import 'i18n/index';

afterEach(() => i18n.changeLanguage('en'));

/** Exact money from ledger units (scale 4): 450_000n is 45. */
const money = (units: bigint, currency = 'USD') => fromUnits(units, currencyCode(currency));

test('owed: the debt words, the amount and the currency code, no sign', () => {
    const { container } = render(<BalanceText owed={[money(450_000n)]} />);

    const line = screen.getByText(/^You are owed/);

    expect(line.textContent).toBe('You are owed 45 USD');
    expect(line.dataset.kind).toBe('owed');
    expect(container.textContent).not.toMatch(/[-−+]/);
});

test('owe: a negative net is shown without a minus sign', () => {
    const { container } = render(<BalanceText owe={[money(-205_000n)]} />);

    const line = screen.getByText(/^You owe/);

    expect(line.textContent).toBe('You owe 20.5 USD');
    expect(line.dataset.kind).toBe('owe');
    expect(container.textContent).not.toMatch(/[-−]/);
});

test('settled: no amount, only the words', () => {
    render(<BalanceText />);

    const line = screen.getByText('Settled up');

    expect(line.dataset.kind).toBe('settled');
});

test('several currencies share one line per direction, each with its code', () => {
    render(
        <BalanceText
            owed={[money(100_000n), money(50_000n, 'EUR')]}
            owe={[money(-1_230_000_000n, 'VND')]}
        />,
    );

    expect(screen.getByText(/^You are owed/).textContent).toBe('You are owed 10 USD, 5 EUR');
    expect(screen.getByText(/^You owe/).textContent).toBe('You owe 123.00K VND');
});

test('rounds beyond two decimals with the existing amount formatter', () => {
    render(<BalanceText owed={[money(26_750n)]} />);

    expect(screen.getByText('2.68 USD')).toBeTruthy();
});

// #1191: exact digits from Money, including a JPY amount and a sub-minor debt.
test('Money entries keep their digits: JPY, two decimals and a sub-minor debt', () => {
    render(
        <BalanceText
            owed={[money(15_000_000n, 'JPY'), money(123_400n)]}
            owe={[money(-40n, 'EUR')]}
        />,
    );

    expect(screen.getByText(/^You are owed/).textContent).toBe('You are owed 1.50K JPY, 12.34 USD');
    expect(screen.getByText(/^You owe/).textContent).toBe('You owe < 0.01 EUR');
});

// Issue #727: in Russian both lines start with a capital letter.
test('the Russian lines start with a capital letter', async () => {
    await act(() => i18n.changeLanguage('ru'));

    render(<BalanceText owed={[money(150_000n)]} owe={[money(-150_000n, 'EUR')]} />);

    expect(screen.getByText(/^Вам должны/)).toBeTruthy();
    expect(screen.getByText(/^Вы должны/)).toBeTruthy();
});

test('ACT-026 labels replace the balance words and keep the kinds, amounts and codes', () => {
    render(
        <BalanceText
            owed={[money(450_000n), money(50_000n, 'EUR')]}
            owe={[money(-205_000n, 'KWD')]}
            labels={{ owed: 'You lent', owe: 'You borrowed' }}
        />,
    );

    const owed = screen.getByText(/^You lent/);
    const owe = screen.getByText(/^You borrowed/);

    expect(owed.textContent).toBe('You lent 45 USD, 5 EUR');
    expect(owed.dataset.kind).toBe('owed');
    expect(owe.textContent).toBe('You borrowed 20.5 KWD');
    expect(owe.dataset.kind).toBe('owe');
    expect(screen.queryByText(/You are owed|You owe/)).toBeNull();
});

test('#1211 shows the currency minor units: a 0.5 JPY debt as 1 JPY, KWD and BHD with 3 decimals', () => {
    render(
        <BalanceText
            owed={[money(24_690n, 'KWD'), money(4n, 'BHD')]}
            owe={[money(-5_000n, 'JPY')]}
        />,
    );

    expect(screen.getByText(/^You are owed/).textContent).toBe(
        'You are owed 2.469 KWD, < 0.001 BHD',
    );
    expect(screen.getByText(/^You owe/).textContent).toBe('You owe 1 JPY');
});
