import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { i18n } from 'i18n';

import { BalanceText } from './BalanceText';

import 'i18n/index';

afterEach(() => i18n.changeLanguage('en'));

test('owed: the debt words, the amount and the currency code, no sign', () => {
    const { container } = render(<BalanceText owed={[{ currency: 'USD', netBalance: 45 }]} />);

    const line = screen.getByText(/^You are owed/);

    expect(line.textContent).toBe('You are owed 45 USD');
    expect(line.dataset.kind).toBe('owed');
    expect(container.textContent).not.toMatch(/[-−+]/);
});

test('owe: a negative net is shown without a minus sign', () => {
    const { container } = render(<BalanceText owe={[{ currency: 'USD', netBalance: -20.5 }]} />);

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
            owed={[
                { currency: 'USD', netBalance: 10 },
                { currency: 'EUR', netBalance: 5 },
            ]}
            owe={[{ currency: 'VND', netBalance: -123_000 }]}
        />,
    );

    expect(screen.getByText(/^You are owed/).textContent).toBe('You are owed 10 USD, 5 EUR');
    expect(screen.getByText(/^You owe/).textContent).toBe('You owe 123.00K VND');
});

test('rounds beyond two decimals with the existing amount formatter', () => {
    render(<BalanceText owed={[{ currency: 'USD', netBalance: 2.675 }]} />);

    expect(screen.getByText('2.68 USD')).toBeTruthy();
});

// Issue #727: in Russian both lines start with a capital letter.
test('the Russian lines start with a capital letter', async () => {
    await act(() => i18n.changeLanguage('ru'));

    render(
        <BalanceText
            owed={[{ currency: 'USD', netBalance: 15 }]}
            owe={[{ currency: 'EUR', netBalance: -15 }]}
        />,
    );

    expect(screen.getByText(/^Вам должны/)).toBeTruthy();
    expect(screen.getByText(/^Вы должны/)).toBeTruthy();
});
