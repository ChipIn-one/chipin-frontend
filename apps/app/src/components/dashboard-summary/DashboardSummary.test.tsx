import { Theme } from '@radix-ui/themes';
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';

import type { UserSettings } from 'api/chipin.types';
import { currencyRatesKeys } from 'entities/currency-rates';
import type { DashboardBalances } from 'entities/dashboard';
import { dashboardKeys } from 'entities/dashboard';
import { saveLocalUser } from 'helpers/localStorage';
import { currencyCode, fromUnits } from 'shared/money';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';

import { DashboardSummary } from './DashboardSummary';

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

const money = (amount: number, currency: string) =>
    fromUnits(BigInt(amount) * 10_000n, currencyCode(currency));

let balances: DashboardBalances;
let rates: Record<string, string>;

const renderSummary = (isLoading = false, hasExpenseHistory = false) => {
    const client = createTestQueryClient();

    client.setQueryData(dashboardKeys.balances(), balances);
    client.setQueryData(currencyRatesKeys.all, {
        base: 'USD',
        timestamp: 1,
        fetchedAt: 1,
        stale: false,
        rates,
    });
    return renderWithQueryClient(
        <Theme>
            <DashboardSummary isLoading={isLoading} hasExpenseHistory={hasExpenseHistory} />
        </Theme>,
        client,
    );
};

beforeEach(() => {
    saveLocalUser({ role: 'USER', settings });
    balances = [money(25, 'USD')];
    rates = { USD: '1' };
});

test('renders a confirmed summary without entering a store snapshot update loop', () => {
    expect(() => {
        renderSummary();
    }).not.toThrow();
});

test('shows one busy summary card with skeletons and no amounts while loading', () => {
    renderSummary(true);

    const card = document.querySelector('[data-skeleton-group][aria-busy="true"]');

    expect(card).toBeTruthy();
    expect(card?.querySelector('[data-balance-header-skeleton]')).toBeTruthy();
    expect(card?.textContent).not.toContain('USD');
});

test('DSH-028 shows the net as the one hero with words and the converted split (#1012)', () => {
    balances = [money(45, 'USD'), money(-20, 'USD')];

    const { container } = renderSummary();

    // #437: the label names the scope, not a bank balance.
    expect(screen.getByText('Across all groups')).toBeTruthy();
    expect(screen.queryByText('Total balance')).toBeNull();
    expect(container.querySelectorAll('[data-kind]')).toHaveLength(1);
    // #437: no "+" on the dashboard hero; the colour and the words carry the direction.
    expect(container.querySelector('[data-kind]')?.textContent).toBe('25 USD');
    expect(container.textContent).not.toContain('+');
    expect(screen.getByText("you're owed overall")).toBeTruthy();
    expect(container.textContent).not.toMatch(/-\d/);
});

test('shows a negative net without a minus sign, with its words', () => {
    balances = [money(-12, 'USD')];

    const { container } = renderSummary();

    expect(container.querySelector('[data-kind]')?.textContent).toBe('12 USD');
    expect(screen.getByText('you owe overall')).toBeTruthy();
    expect(container.textContent).not.toMatch(/-\d/);
});

test('BAL-022 keeps per-currency balances collapsed until the details are shown', () => {
    balances = [money(25, 'USD'), money(-10, 'EUR')];
    rates = { USD: '1', EUR: '2' };

    renderSummary();

    expect(screen.queryByText('10 EUR')).toBeNull();

    const toggle = screen.getByRole('button', { name: 'Show balance details' });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const details = document.getElementById('dashboard-balance-summary-details');

    expect(details).toBeTruthy();
    expect(toggle.getAttribute('aria-controls')).toBe(details?.id);
    expect(details?.textContent).toContain('You are owed 25 USD');
    expect(details?.textContent).toContain('You owe 10 EUR');
    expect(screen.getByRole('button', { name: 'Hide balance details' })).toBeTruthy();
});

test('does not render zero-value debt directions or an empty details toggle', () => {
    balances = [money(0, 'USD')];

    renderSummary();

    expect(screen.queryByText('You are owed')).toBeNull();
    expect(screen.queryByText('You owe')).toBeNull();
    expect(screen.queryByRole('button', { name: /Show balance details/ })).toBeNull();
});

test('starts collapsed again after the Dashboard summary remounts', () => {
    const firstRender = renderSummary();
    const toggle = screen.getByRole('button', { name: /Show balance details/ });

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    firstRender.unmount();
    renderSummary();

    expect(
        screen.getByRole('button', { name: /Show balance details/ }).getAttribute('aria-expanded'),
    ).toBe('false');
});

test('DSH-012 hides a resolved zero Total balance without groups', () => {
    balances = [money(0, 'USD')];

    renderSummary();

    expect(screen.queryByText('Across all groups')).toBeNull();
    expect(screen.queryByText('All settled')).toBeNull();
});

test('DSH-012 shows All settled for a zero balance when groups exist', () => {
    balances = [money(0, 'USD')];

    renderSummary(false, true);

    expect(screen.queryByText('Across all groups')).toBeNull();
    expect(screen.getByText('All settled')).toBeTruthy();
    // DSH-022: next to money it is one inline line without a picture.
    expect(screen.queryByText('Nothing to settle right now.')).toBeNull();
    expect(
        screen
            .getByText('All settled')
            .closest('[data-empty-state]')
            ?.getAttribute('data-empty-state'),
    ).toBe('inline');
});

test('DSH-012 opposing balances that net to zero show a neutral zero hero, never settled', () => {
    balances = [money(20, 'USD'), money(-40, 'EUR')];
    rates = { USD: '1', EUR: '2' };

    const { container } = renderSummary();
    const hero = container.querySelector('[data-hero]');

    expect(screen.getByText('Across all groups')).toBeTruthy();
    // #437: the EUR debt was converted, so the zero net is approximate.
    expect(hero?.textContent).toBe('~0 USD');
    expect(hero?.getAttribute('data-kind')).toBe('settled');
    expect(screen.getByText('debts cancel out overall')).toBeTruthy();
    expect(screen.queryByText('settled up')).toBeNull();
    expect(screen.queryByText('All settled')).toBeNull();
    // The split and the details toggle stay.
    expect(screen.getByText('You owe')).toBeTruthy();
    expect(screen.getByText('You are owed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show balance details' })).toBeTruthy();
});

test('DSH-028 the split shows visible direction labels with amounts in the debt tones', () => {
    balances = [money(71, 'USD'), money(-9050, 'USD')];

    const { container } = renderSummary();
    const owed = container.querySelector('[data-split="owed"]');
    const owing = container.querySelector('[data-split="owing"]');

    expect(screen.getByText('You are owed')).toBeTruthy();
    expect(screen.getByText('You owe')).toBeTruthy();
    expect(owed?.textContent).toBe('71 USD');
    expect(owed?.getAttribute('data-tone')).toBe('owed');
    expect(owing?.textContent).toBe('9.05K USD');
    expect(owing?.getAttribute('data-tone')).toBe('owe');
    expect(container.querySelector('[data-hero]')?.textContent).toBe('8.98K USD');
    expect(screen.getByText('you owe overall')).toBeTruthy();
});

test('DSH-028 the details toggle is one native button with its expanded state, not nested', () => {
    balances = [money(25, 'USD'), money(-10, 'EUR')];
    rates = { USD: '1', EUR: '2' };

    const { container } = renderSummary();
    // getByRole fails on more than one button: the toggle is the only control in the card.
    const toggle = screen.getByRole('button');

    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.querySelector('button')).toBeNull();
    expect(container.querySelector('section')?.closest('button')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
});

test('#1012 debts in currencies without a rate show their balances, not a "0 USD" split', () => {
    balances = [money(10, 'EUR'), money(-5, 'GBP')];
    rates = { USD: '1' };

    const { container } = renderSummary();

    expect(screen.queryByText('Across all groups')).toBeNull();
    expect(container.querySelector('[data-hero]')).toBeNull();
    expect(container.textContent).not.toContain('0 USD');
    expect(screen.queryByRole('button', { name: /balance details/ })).toBeNull();

    const details = document.getElementById('dashboard-balance-summary-details');

    expect(details?.textContent).toContain('You are owed 10 EUR');
    expect(details?.textContent).toContain('You owe 5 GBP');
});

test('DSH-012 a debt without a rate shows the per-currency balances, never a settled zero hero', () => {
    balances = [money(20, 'USD'), money(-20, 'USD'), money(-500, 'JPY')];
    rates = { USD: '1' };

    const { container } = renderSummary();

    expect(container.querySelector('[data-hero]')).toBeNull();
    expect(container.textContent).not.toMatch(/(?<![\d.])0 USD/);
    expect(screen.queryByText('settled up')).toBeNull();
    expect(screen.queryByText('debts cancel out overall')).toBeNull();
    expect(screen.queryByRole('button', { name: /balance details/ })).toBeNull();

    const details = document.getElementById('dashboard-balance-summary-details');

    expect(details?.textContent).toContain('You are owed 20 USD');
    expect(details?.textContent).toContain('You owe 20 USD');
    expect(details?.textContent).toContain('500 JPY');
});

test('DSH-028 a summary hero and split under 0.01 show "< 0.01", never 0', () => {
    // 0.003 USD owed and 0.002 USD owing: a net of 0.001 USD.
    balances = [fromUnits(30n, currencyCode('USD')), fromUnits(-20n, currencyCode('USD'))];

    const { container } = renderSummary();

    expect(container.querySelector('[data-hero]')?.textContent).toBe('< 0.01 USD');
    expect(screen.getByText("you're owed overall")).toBeTruthy();
    expect(container.querySelector('[data-split="owed"]')?.textContent).toBe('< 0.01 USD');
    expect(container.querySelector('[data-split="owing"]')?.textContent).toBe('< 0.01 USD');
    expect(container.textContent).not.toMatch(/(?<![\d.])0 USD/);
});

const heroText = (container: HTMLElement) => container.querySelector('[data-hero]')?.textContent;
const splitText = (container: HTMLElement, side: 'owed' | 'owing') =>
    container.querySelector(`[data-split="${side}"]`)?.textContent;

test('DSH-028 same-currency debts show no "~" anywhere (#437)', () => {
    balances = [money(45, 'USD'), money(-20, 'USD')];

    const { container } = renderSummary();

    expect(heroText(container)).toBe('25 USD');
    expect(splitText(container, 'owed')).toBe('45 USD');
    expect(splitText(container, 'owing')).toBe('20 USD');
    expect(container.textContent).not.toContain('~');
});

test('DSH-028 a converted owing debt marks the hero and the owing split only (#437)', () => {
    // -10 EUR at 1 USD = 2 EUR is -5 USD.
    balances = [money(25, 'USD'), money(-10, 'EUR')];
    rates = { USD: '1', EUR: '2' };

    const { container } = renderSummary();

    expect(heroText(container)).toBe('~20 USD');
    expect(container.textContent).not.toContain('+');
    expect(splitText(container, 'owed')).toBe('25 USD');
    expect(splitText(container, 'owing')).toBe('~5 USD');
});

test('DSH-028 a converted owed debt marks the hero and the owed split only (#437)', () => {
    balances = [money(18_000, 'EUR'), money(-30, 'USD')];
    rates = { USD: '1', EUR: '2' };

    const { container } = renderSummary();

    // An owed hero: `~` and no "+", in one amount.
    expect(heroText(container)).toBe('~8.97K USD');
    expect(screen.getByText("you're owed overall")).toBeTruthy();
    expect(container.querySelectorAll('[data-hero] > span')).toHaveLength(1);
    expect(splitText(container, 'owed')).toBe('~9.00K USD');
    expect(splitText(container, 'owing')).toBe('30 USD');
});

test('DSH-028 an owing hero with conversion shows "~" only, the split no sign (#437)', () => {
    balances = [money(5, 'USD'), money(-40, 'EUR')];
    rates = { USD: '1', EUR: '2' };

    const { container } = renderSummary();

    expect(heroText(container)).toBe('~15 USD');
    expect(screen.getByText('you owe overall')).toBeTruthy();
    expect(splitText(container, 'owed')).toBe('5 USD');
    expect(splitText(container, 'owing')).toBe('~20 USD');
    // Direction is the colour, never a sign on the split.
    expect(splitText(container, 'owed')).not.toMatch(/[+\-\u2212]/);
    expect(splitText(container, 'owing')).not.toMatch(/[+\-\u2212]/);
});

test('DSH-028 a converted amount under 0.01 keeps "< 0.01" without "~" (#437)', () => {
    // 0.006 EUR at 1 USD = 2 EUR is 0.003 USD owed; 0.002 USD owing; a net of 0.001 USD.
    balances = [fromUnits(60n, currencyCode('EUR')), fromUnits(-20n, currencyCode('USD'))];
    rates = { USD: '1', EUR: '2' };

    const { container } = renderSummary();

    expect(heroText(container)).toBe('< 0.01 USD');
    expect(splitText(container, 'owed')).toBe('< 0.01 USD');
    expect(splitText(container, 'owing')).toBe('< 0.01 USD');
    expect(container.textContent).not.toContain('~');
});
