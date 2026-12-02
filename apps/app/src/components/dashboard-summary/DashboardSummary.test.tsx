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

test('shows the net as the one hero with words and the converted split (#1012)', () => {
    balances = [money(45, 'USD'), money(-20, 'USD')];

    const { container } = renderSummary();

    expect(screen.getByText('Total balance')).toBeTruthy();
    expect(container.querySelectorAll('[data-kind]')).toHaveLength(1);
    expect(container.querySelector('[data-kind]')?.textContent).toBe('+25 USD');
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

    expect(screen.queryByText('Total balance')).toBeNull();
    expect(screen.queryByText('All settled')).toBeNull();
});

test('DSH-012 shows All settled for a zero balance when groups exist', () => {
    balances = [money(0, 'USD')];

    renderSummary(false, true);

    expect(screen.queryByText('Total balance')).toBeNull();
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

test('DSH-012 preserves debt detail when opposing balances net to zero', () => {
    balances = [money(20, 'USD'), money(-40, 'EUR')];
    rates = { USD: '1', EUR: '2' };

    renderSummary();

    expect(screen.queryByText('Total balance')).toBeNull();
    expect(document.querySelector('[data-kind]')).toBeNull();
    expect(screen.getByText('You owe')).toBeTruthy();
    expect(screen.getByText('You are owed')).toBeTruthy();
});

test('#1012 debts in currencies without a rate show their balances, not a "0 USD" split', () => {
    balances = [money(10, 'EUR'), money(-5, 'GBP')];
    rates = { USD: '1' };

    const { container } = renderSummary();

    expect(screen.queryByText('Total balance')).toBeNull();
    expect(container.querySelector('[data-hero]')).toBeNull();
    expect(container.textContent).not.toContain('0 USD');
    expect(screen.queryByRole('button', { name: /balance details/ })).toBeNull();

    const details = document.getElementById('dashboard-balance-summary-details');

    expect(details?.textContent).toContain('You are owed 10 EUR');
    expect(details?.textContent).toContain('You owe 5 GBP');
});
