import { screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, expect, test } from 'vitest';

import { currencyRatesKeys, EMPTY_CURRENCY_RATES } from 'entities/currency-rates';
import type { Group } from 'entities/groups';
import { i18n, i18nReady } from 'i18n';
import { useAuthStore } from 'store/authStore';
import { testGroup } from 'test/groupFixtures';
import { seedGroupsList } from 'test/groupsList';
import { setupMswServer } from 'test/mswServer';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';

import { GroupsCards } from './GroupsCards';

// The real i18n instance and locale files (not a mocked `t`): an interpolation variable that the
// code and the locale string disagree on shows up here as a raw `{{…}}` placeholder.
setupMswServer();

// Settled groups created long ago: every one is auto-hidden in the list (DSH-004).
const settledGroups = (count: number): Group[] =>
    Array.from({ length: count }, (_, index) => testGroup(`settled-${index + 1}`));

const renderGroups = (groups: Group[], variant: 'list' | 'pane') => {
    seedGroupsList(groups);
    const client = createTestQueryClient();

    client.setQueryData(currencyRatesKeys.all, EMPTY_CURRENCY_RATES);
    return renderWithQueryClient(
        <MemoryRouter>
            <GroupsCards groups={groups} label="Groups" variant={variant} />
        </MemoryRouter>,
        client,
    );
};

beforeAll(async () => {
    await i18nReady;
    await i18n.loadNamespaces(['dashboard', 'activity']);
});

beforeEach(async () => {
    useAuthStore.setState({ status: 'authenticated' });
    await i18n.changeLanguage('en');
});

test.each([
    ['en', 'Settled (2)'],
    ['ru', 'Рассчитано (2)'],
])('DSH-004 the settled toggle counts the settled groups (%s)', async (language, label) => {
    await i18n.changeLanguage(language);
    renderGroups(settledGroups(2), 'list');

    expect(screen.getByText(label)).toBeTruthy();
    expect(document.body.textContent).not.toContain('{{');
});

test.each([
    ['en', 'All groups (7)'],
    ['ru', 'Все группы (7)'],
])('DSH-031 the pane expand control counts every group (%s)', async (language, label) => {
    await i18n.changeLanguage(language);
    renderGroups(settledGroups(7), 'pane');

    expect(screen.getByRole('button', { name: label })).toBeTruthy();
});
