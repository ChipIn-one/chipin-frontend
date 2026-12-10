import { Theme } from '@radix-ui/themes';
import { screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';

import type { UserSettings } from 'api/chipin.types';
import { currencyRatesKeys } from 'entities/currency-rates';
import { saveLocalUser } from 'helpers/localStorage';
import { groupBalances, groupUser, testGroup } from 'test/groupFixtures';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';

import { GroupSummary } from './GroupSummary';

import 'i18n/index';

const settings = {
    defaultCurrency: 'USD',
    defaultCategory: 'food',
    timeFormat: '24h',
    language: 'en',
    theme: 'system',
    simplifyDebts: true,
    skipCategory: false,
    soloModeByDefault: false,
    saveGroupExpensesToSolo: false,
    sex: 'male',
} satisfies UserSettings;

let rates: Record<string, string>;

/** A group whose other members carry these nets with the viewer (positive: owed to the viewer). */
const groupWith = (...nets: Readonly<Record<string, number>>[]) => {
    const group = testGroup('lisbon', { name: 'Lisbon trip' });

    return {
        ...group,
        members: nets.map((memberNets, index) => ({
            user: groupUser(`member-${index}`),
            balancesByCurrency: groupBalances(memberNets),
        })),
    };
};

const renderSummary = (
    group: ReturnType<typeof groupWith>,
    variant: 'card' | 'header' | 'pane' = 'card',
) => {
    const client = createTestQueryClient();

    client.setQueryData(currencyRatesKeys.all, {
        base: 'USD',
        timestamp: 1,
        fetchedAt: 1,
        stale: false,
        rates,
    });

    return renderWithQueryClient(
        <Theme>
            <GroupSummary group={group} isLoading={false} variant={variant} />
        </Theme>,
        client,
    );
};

const heroOf = (container: HTMLElement) => container.querySelector('[data-hero]');
/** The BalanceText lines (each line is one sentence over several elements). */
const linesOf = (container: HTMLElement) =>
    Array.from(
        container.querySelectorAll('[data-kind]:not([data-hero])'),
        line => line.textContent,
    );

beforeEach(() => {
    saveLocalUser({ role: 'USER', settings });
    rates = { USD: '1', EUR: '0.5' };
});

test('settled: the settled hero only when the viewer has no debt at all', () => {
    const { container } = renderSummary(groupWith({}));

    expect(heroOf(container)?.getAttribute('data-kind')).toBe('settled');
    expect(screen.getByText('settled up')).toBeTruthy();
    expect(linesOf(container)).toEqual([]);
});

test('owed: a "+" hero with the split and the per-currency balances', () => {
    const { container } = renderSummary(groupWith({ USD: 30 }, { USD: -10 }));

    expect(screen.getByRole('region', { name: 'Your balance in Lisbon trip' })).toBeTruthy();
    expect(screen.getByText('In Lisbon trip')).toBeTruthy();
    expect(heroOf(container)?.textContent).toBe('+20 USD');
    expect(screen.getByText("you're owed overall")).toBeTruthy();
    expect(linesOf(container)).toContain('You are owed 30 USD');
    expect(linesOf(container)).toContain('You owe 10 USD');
});

test('owe: the hero without a sign, in the owing kind', () => {
    const { container } = renderSummary(groupWith({ EUR: -10 }));

    expect(heroOf(container)?.getAttribute('data-kind')).toBe('owe');
    expect(heroOf(container)?.textContent).not.toMatch(/[-−+]/);
    expect(screen.getByText('you owe overall')).toBeTruthy();
    expect(linesOf(container)).toContain('You owe 10 EUR');
});

test('DSH-012: debts that net to zero show no hero, never "settled up"', () => {
    const { container } = renderSummary(groupWith({ USD: 10 }, { USD: -10 }));

    expect(heroOf(container)).toBeNull();
    expect(screen.queryByText('settled up')).toBeNull();
    expect(linesOf(container)).toContain('You are owed 10 USD');
    expect(linesOf(container)).toContain('You owe 10 USD');
});

test('a currency without a rate is never shown as settled', () => {
    rates = { USD: '1' };

    const { container } = renderSummary(groupWith({ GBP: 25 }));

    expect(heroOf(container)).toBeNull();
    expect(screen.queryByText('settled up')).toBeNull();
    expect(container.textContent).not.toContain('0 USD');
    expect(linesOf(container)).toContain('You are owed 25 GBP');
});

test('header: hero and caption only, the balances when there is no hero', () => {
    const owed = renderSummary(groupWith({ USD: 30 }, { USD: -10 }), 'header');

    expect(heroOf(owed.container)?.textContent).toBe('+20 USD');
    expect(screen.queryByText('In Lisbon trip')).toBeNull();
    expect(linesOf(owed.container)).toEqual([]);

    owed.unmount();
    rates = { USD: '1' };

    const unconverted = renderSummary(groupWith({ GBP: 25 }), 'header');

    expect(heroOf(unconverted.container)).toBeNull();
    expect(linesOf(unconverted.container)).toEqual(['You are owed 25 GBP']);
});

test('header: with a currency without a rate, the hero keeps the per-currency lines under it', () => {
    rates = { USD: '1' };

    const { container } = renderSummary(groupWith({ USD: 10 }, { GBP: -5 }), 'header');

    expect(heroOf(container)?.textContent).toBe('+10 USD');
    expect(linesOf(container)).toContain('You are owed 10 USD');
    expect(linesOf(container)).toContain('You owe 5 GBP');
});

test('GRP-064 pane (#1235): "Your balance" and the hero, without the owed/owing split', () => {
    const { container } = renderSummary(groupWith({ USD: 30 }, { USD: -10 }), 'pane');

    expect(screen.getByRole('region', { name: 'Your balance in Lisbon trip' })).toBeTruthy();
    expect(screen.getByText('Your balance')).toBeTruthy();
    expect(screen.queryByText('In Lisbon trip')).toBeNull();
    expect(heroOf(container)?.textContent).toBe('+20 USD');
    expect(container.querySelector('[data-split]')).toBeNull();
    expect(linesOf(container)).toEqual([]);
});

test('GRP-064 pane: the per-currency lines stay when the hero cannot tell the whole balance', () => {
    rates = { USD: '1' };

    const { container } = renderSummary(groupWith({ USD: 10 }, { GBP: -5 }), 'pane');

    expect(heroOf(container)?.textContent).toBe('+10 USD');
    expect(container.querySelector('[data-split]')).toBeNull();
    expect(linesOf(container)).toContain('You are owed 10 USD');
    expect(linesOf(container)).toContain('You owe 5 GBP');
});
