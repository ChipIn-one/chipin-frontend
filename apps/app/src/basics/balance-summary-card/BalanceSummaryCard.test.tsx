import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { BalanceSummaryCard } from './BalanceSummaryCard';

import 'i18n/index';

const SETTLE_UP = 'Settle up';
const GROUP_LINE = 'Lisbon trip: Sam owes you 30.00 USD';

const renderInTheme = (node: ReactNode) => render(<Theme>{node}</Theme>);

test('dashboard: label, a "+" hero with the code, its words and the neutral split', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard
            aria-label="Total balance"
            label="Total balance"
            balance={{ amount: 25, currency: 'USD' }}
            split={{ owed: 45, owing: 20, currency: 'USD' }}
        />,
    );

    const region = screen.getByRole('region', { name: 'Total balance' });
    const hero = container.querySelector('[data-kind]');

    expect(region.textContent).toContain('Total balance');
    expect(hero?.textContent).toBe('+25 USD');
    expect(hero?.getAttribute('data-kind')).toBe('owed');
    expect(screen.getByText("you're owed overall")).toBeTruthy();
    expect(screen.getByText('You are owed')).toBeTruthy();
    expect(screen.getByText('45 USD')).toBeTruthy();
    expect(screen.getByText('You owe')).toBeTruthy();
    expect(screen.getByText('20 USD')).toBeTruthy();
    // One hero amount per card.
    expect(container.querySelectorAll('[data-kind]')).toHaveLength(1);
});

test('a negative net is shown without a sign, with "you owe" words', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard balance={{ amount: -15, currency: 'EUR' }} />,
    );

    const hero = container.querySelector('[data-kind]');

    expect(hero?.textContent).toBe('15 EUR');
    expect(hero?.getAttribute('data-kind')).toBe('owe');
    expect(container.textContent).not.toMatch(/[-−+]/);
    expect(screen.getByText('you owe overall')).toBeTruthy();
});

test('settled: a zero hero in the settled role with its words', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard label="In Lisbon trip" balance={{ amount: 0, currency: 'USD' }} />,
    );

    const hero = container.querySelector('[data-kind]');

    expect(hero?.getAttribute('data-kind')).toBe('settled');
    expect(hero?.textContent).toMatch(/^0(\.00)? USD$/);
    expect(screen.getByText('settled up')).toBeTruthy();
    expect(screen.getByText('In Lisbon trip')).toBeTruthy();
});

test('DSH-023 loading: the balance header skeleton in a busy labelled group, no amounts', () => {
    const { container, rerender } = renderInTheme(
        <BalanceSummaryCard
            isLoading
            aria-label="Your balance"
            balance={{ amount: 25, currency: 'USD' }}
        />,
    );

    const group = screen.getByRole('status', { name: 'Loading balance' });

    expect(group.getAttribute('aria-busy')).toBe('true');
    expect(group.querySelector('[data-balance-header-skeleton]')).toBeTruthy();
    expect(container.querySelector('[data-kind]')).toBeNull();
    expect(group.textContent).not.toContain('USD');
    expect(container.querySelector('.rt-Skeleton')).toBeNull();
    // The card layout keeps the split row: label, hero and two split lines.
    expect(group.querySelectorAll('[data-skeleton-block]')).toHaveLength(4);

    rerender(
        <Theme>
            <BalanceSummaryCard isLoading layout="header" />
        </Theme>,
    );

    // The phone header has no split: label and hero only.
    expect(
        screen
            .getByRole('status', { name: 'Loading balance' })
            .querySelectorAll('[data-skeleton-block]'),
    ).toHaveLength(2);
});

test('friend: avatar and name, a caption override, per-group lines and one action', () => {
    renderInTheme(
        <BalanceSummaryCard
            label="Sam"
            labelLeading={<span data-testid="avatar" />}
            balance={{ amount: -15, currency: 'USD' }}
            caption="you owe, across both groups"
            action={<button type="button">{SETTLE_UP}</button>}
        >
            <span>{GROUP_LINE}</span>
        </BalanceSummaryCard>,
    );

    expect(screen.getByTestId('avatar')).toBeTruthy();
    expect(screen.getByText('Sam')).toBeTruthy();
    expect(screen.getByText('you owe, across both groups')).toBeTruthy();
    expect(screen.queryByText('you owe overall')).toBeNull();
    expect(screen.getByText(GROUP_LINE)).toBeTruthy();
    expect(screen.getByRole('button', { name: SETTLE_UP })).toBeTruthy();
});

test('header: hero and caption beside the action, without the label and the split', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard
            layout="header"
            label="In Lisbon trip"
            balance={{ amount: 45, currency: 'USD' }}
            split={{ owed: 55, owing: 10, currency: 'USD' }}
            action={<button type="button">{SETTLE_UP}</button>}
        />,
    );

    expect(container.querySelector('[data-kind]')?.textContent).toBe('+45 USD');
    expect(screen.getByText("you're owed overall")).toBeTruthy();
    expect(screen.queryByText('In Lisbon trip')).toBeNull();
    expect(screen.queryByText('55 USD')).toBeNull();
    expect(screen.getByRole('button', { name: SETTLE_UP })).toBeTruthy();
});

test('without a hero only the split is shown (a dashboard net of zero)', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard split={{ owed: 20, owing: 20, currency: 'USD' }} />,
    );

    expect(container.querySelector('[data-kind]')).toBeNull();
    expect(screen.getByText('You are owed')).toBeTruthy();
    expect(screen.getByText('You owe')).toBeTruthy();
});
