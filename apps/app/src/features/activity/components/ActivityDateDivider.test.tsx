import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { i18n } from 'i18n';
import { currencyCode, fromUnits } from 'shared/money';

import { ActivityDateDivider } from './ActivityDateDivider';

import 'i18n/index';

afterEach(() => i18n.changeLanguage('en'));

/** Exact money from ledger units (scale 4): 12_300n is 1.23. */
const money = (units: bigint, currency = 'USD') => fromUnits(units, currencyCode(currency));

const CREATED_AT = 1_785_328_628;

const BALANCE_WORDS = /You are owed|You owe|Settled up/;

test('ACT-026 a positive day total reads "You lent" with the amount and currency', () => {
    const { container } = render(
        <ActivityDateDivider createdAt={CREATED_AT} summary={[money(12_300n, 'KWD')]} />,
    );

    const line = screen.getByText(/^You lent/);

    expect(line.textContent).toBe('You lent 1.23 KWD');
    expect(line.dataset.kind).toBe('owed');
    expect(container.textContent).not.toMatch(BALANCE_WORDS);
});

test('ACT-026 a negative day total reads "You borrowed" without a minus sign', () => {
    const { container } = render(
        <ActivityDateDivider createdAt={CREATED_AT} summary={[money(-205_000n)]} />,
    );

    const line = screen.getByText(/^You borrowed/);

    expect(line.textContent).toBe('You borrowed 20.5 USD');
    expect(line.dataset.kind).toBe('owe');
    expect(container.textContent).not.toMatch(/[-−]/);
    expect(container.textContent).not.toMatch(BALANCE_WORDS);
});

test('ACT-026 mixed currencies render a lent line and a borrowed line', () => {
    const { container } = render(
        <ActivityDateDivider
            createdAt={CREATED_AT}
            summary={[money(100_000n), money(50_000n, 'EUR'), money(-12_300n, 'KWD')]}
        />,
    );

    expect(screen.getByText(/^You lent/).textContent).toBe('You lent 10 USD, 5 EUR');
    expect(screen.getByText(/^You borrowed/).textContent).toBe('You borrowed 1.23 KWD');
    expect(container.textContent).not.toMatch(BALANCE_WORDS);
});

test('ACT-026 an empty day total renders only the date, no amount', () => {
    const { container } = render(<ActivityDateDivider createdAt={CREATED_AT} summary={[]} />);

    expect(container.querySelector('[data-kind]')).toBeNull();
    expect(container.textContent).not.toMatch(/You lent|You borrowed/);
    expect(container.textContent).not.toMatch(BALANCE_WORDS);
});

test('ACT-026 the Russian header uses the lent and borrowed words', async () => {
    await act(() => i18n.changeLanguage('ru'));

    render(
        <ActivityDateDivider
            createdAt={CREATED_AT}
            summary={[money(12_300n, 'KWD'), money(-205_000n)]}
        />,
    );

    expect(screen.getByText(/^Вы одолжили/)).toBeTruthy();
    expect(screen.getByText(/^Вы заняли/)).toBeTruthy();
    expect(screen.queryByText(/^Вам должны|^Вы должны/)).toBeNull();
});
