// #1015: DS Tabs (underline over Radix Tabs): named tab list, one selected tab, keyboard arrows.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';

import styles from './Tabs.module.css';

const LABELS = { expenses: 'Expenses', balances: 'Balances', settings: 'Settings' } as const;
const PANELS = {
    expenses: 'Expense list',
    balances: 'Balance list',
    settings: 'Group settings',
} as const;

const renderTabs = (sticky = false) =>
    render(
        <Tabs defaultValue="expenses">
            <TabsList aria-label="Group sections" sticky={sticky}>
                <TabsTrigger value="expenses">{LABELS.expenses}</TabsTrigger>
                <TabsTrigger value="balances">{LABELS.balances}</TabsTrigger>
                <TabsTrigger value="settings">{LABELS.settings}</TabsTrigger>
            </TabsList>
            <TabsContent value="expenses">{PANELS.expenses}</TabsContent>
            <TabsContent value="balances">{PANELS.balances}</TabsContent>
            <TabsContent value="settings">{PANELS.settings}</TabsContent>
        </Tabs>,
    );

test('a named tab list; the active tab is selected and names its panel', () => {
    renderTabs();

    const list = screen.getByRole('tablist', { name: 'Group sections' });
    const expenses = screen.getByRole('tab', { name: 'Expenses' });

    expect(list.className).toContain(styles.list);
    expect(list.hasAttribute('data-sticky')).toBe(false);
    expect(expenses.getAttribute('aria-selected')).toBe('true');
    expect(expenses.className).toContain(styles.trigger);
    expect(screen.getByRole('tabpanel', { name: 'Expenses' }).textContent).toBe('Expense list');
});

test('the arrow keys move between tabs and select them', async () => {
    const user = userEvent.setup();
    renderTabs();

    await user.click(screen.getByRole('tab', { name: 'Expenses' }));
    await user.keyboard('{ArrowRight}');

    const balances = screen.getByRole('tab', { name: 'Balances' });

    expect(document.activeElement).toBe(balances);
    expect(balances.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel', { name: 'Balances' }).textContent).toBe('Balance list');

    await user.keyboard('{ArrowLeft}');

    expect(screen.getByRole('tab', { name: 'Expenses' }).getAttribute('aria-selected')).toBe(
        'true',
    );
});

test('sticky marks the list to stick under the top bar', () => {
    renderTabs(true);

    expect(screen.getByRole('tablist').hasAttribute('data-sticky')).toBe(true);
});
