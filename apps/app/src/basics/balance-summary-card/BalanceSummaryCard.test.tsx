import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { currencyCode, fromUnits } from 'shared/money';

import { BalanceSummaryCard } from './BalanceSummaryCard';

import 'i18n/index';

const SETTLE_UP = 'Settle up';
const GROUP_LINE = 'Lisbon trip: Sam owes you 30.00 USD';

/** Exact money from ledger units (scale 4): 250_000n is 25. */
const money = (units: bigint, currency = 'USD') => fromUnits(units, currencyCode(currency));

const renderInTheme = (node: ReactNode) => render(<Theme>{node}</Theme>);

test('dashboard: label, a "+" hero with the code, its words and the neutral split', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard
            aria-label="Total balance"
            label="Total balance"
            balance={{ amount: money(250000n), currency: 'USD' }}
            split={{ owed: money(450000n), owing: money(200000n), currency: 'USD' }}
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
        <BalanceSummaryCard balance={{ amount: money(-150000n, 'EUR'), currency: 'EUR' }} />,
    );

    const hero = container.querySelector('[data-kind]');

    expect(hero?.textContent).toBe('15 EUR');
    expect(hero?.getAttribute('data-kind')).toBe('owe');
    expect(container.textContent).not.toMatch(/[-−+]/);
    expect(screen.getByText('you owe overall')).toBeTruthy();
});

test('settled: a zero hero in the settled role with its words', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard
            label="In Lisbon trip"
            balance={{ amount: money(0n), currency: 'USD' }}
        />,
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
            balance={{ amount: money(250000n), currency: 'USD' }}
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
            balance={{ amount: money(-150000n), currency: 'USD' }}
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
            balance={{ amount: money(450000n), currency: 'USD' }}
            split={{ owed: money(550000n), owing: money(100000n), currency: 'USD' }}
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
        <BalanceSummaryCard
            split={{ owed: money(200000n), owing: money(200000n), currency: 'USD' }}
        />,
    );

    expect(container.querySelector('[data-kind]')).toBeNull();
    expect(screen.getByText('You are owed')).toBeTruthy();
    expect(screen.getByText('You owe')).toBeTruthy();
});

test('DSH-028 split amounts stay neutral by default and take the debt tones with splitTone="debt"', () => {
    const split = { owed: money(710000n), owing: money(0n), currency: 'USD' };
    const neutral = renderInTheme(<BalanceSummaryCard split={split} />);

    expect(neutral.container.querySelector('[data-split="owed"]')?.getAttribute('data-tone')).toBe(
        'neutral',
    );
    neutral.unmount();

    const { container } = renderInTheme(
        <BalanceSummaryCard split={{ ...split, owing: money(90500000n) }} splitTone="debt" />,
    );

    expect(container.querySelector('[data-split="owed"]')?.getAttribute('data-tone')).toBe('owed');
    expect(container.querySelector('[data-split="owing"]')?.getAttribute('data-tone')).toBe('owe');
});

test('DSH-028 a zero split amount stays neutral in the debt tone', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard
            split={{ owed: money(0n), owing: money(200000n), currency: 'USD' }}
            splitTone="debt"
        />,
    );

    expect(container.querySelector('[data-split="owed"]')?.getAttribute('data-tone')).toBe(
        'neutral',
    );
    expect(container.querySelector('[data-split="owing"]')?.getAttribute('data-tone')).toBe('owe');
});

// #1191: the Money hero and split render the same text as the number path did.
test.each([
    { units: 123_400n, currency: 'USD', hero: '+12.34 USD' },
    { units: 26_750n, currency: 'USD', hero: '+2.68 USD' },
    { units: 15_000_000n, currency: 'JPY', hero: '+1,500 JPY' },
    { units: -205_000n, currency: 'EUR', hero: '20.5 EUR' },
    { units: 40n, currency: 'USD', hero: '< 0.01 USD' },
])('a Money hero of $units ledger units shows "$hero"', ({ units, currency, hero }) => {
    const { container } = renderInTheme(
        <BalanceSummaryCard
            balance={{ amount: money(units, currency), currency }}
            split={{ owed: money(units, currency), owing: money(0n, currency), currency }}
        />,
    );

    expect(container.querySelector('[data-kind]')?.textContent).toBe(hero);
});

/** The split part under `caption`: the last match, since the hero caption may say the same. */
const splitPart = (caption: string) => {
    const matches = screen.getAllByText(caption);
    const part = matches[matches.length - 1]?.parentElement;
    if (!part) {
        throw new Error(`No split part "${caption}"`);
    }
    return part;
};

// #1211: the hero and the split show the currency minor units (the group summary and its rail).
test.each([
    { units: -5_000n, currency: 'JPY', hero: '1 JPY', split: '1 JPY' },
    { units: 24_690n, currency: 'KWD', hero: '+2.469 KWD', split: '2.469 KWD' },
    { units: 4n, currency: 'KWD', hero: '< 0.001 KWD', split: '< 0.001 KWD' },
    { units: 4_000n, currency: 'JPY', hero: '< 1 JPY', split: '< 1 JPY' },
])(
    '#1211 a $currency hero of $units ledger units shows "$hero"',
    ({ units, currency, hero, split }) => {
        const { container } = renderInTheme(
            <BalanceSummaryCard
                balance={{ amount: money(units, currency), currency }}
                split={{ owed: money(units, currency), owing: money(units, currency), currency }}
            />,
        );

        expect(container.querySelector('[data-kind]')?.textContent).toBe(hero);
        expect(within(splitPart('You are owed')).getByText(split)).toBeTruthy();
        expect(within(splitPart('You owe')).getByText(split)).toBeTruthy();
    },
);

test('#437 `approx` marks only the flagged amounts with "~"; without it there is no marker', () => {
    const props = {
        balance: { amount: money(250000n), currency: 'USD' },
        split: { owed: money(450000n), owing: money(200000n), currency: 'USD' },
    };
    const { container, unmount } = renderInTheme(<BalanceSummaryCard {...props} />);

    // Group and friend screens: unchanged, "+" and no "~".
    expect(container.querySelector('[data-hero]')?.textContent).toBe('+25 USD');
    expect(container.textContent).not.toContain('~');
    unmount();

    const marked = renderInTheme(
        <BalanceSummaryCard {...props} approx={{ hero: true, owing: true }} />,
    ).container;

    expect(marked.querySelector('[data-hero]')?.textContent).toBe('~+25 USD');
    expect(marked.querySelector('[data-split="owed"]')?.textContent).toBe('45 USD');
    expect(marked.querySelector('[data-split="owing"]')?.textContent).toBe('~20 USD');
});

test('#437 `hasOwedSign={false}` drops the "+" before an owed hero, keeping "~"', () => {
    const { container } = renderInTheme(
        <BalanceSummaryCard
            balance={{ amount: money(250000n), currency: 'USD' }}
            approx={{ hero: true }}
            hasOwedSign={false}
        />,
    );

    expect(container.querySelector('[data-hero]')?.textContent).toBe('~25 USD');
    expect(container.querySelector('[data-hero]')?.getAttribute('data-kind')).toBe('owed');
});
