import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { GROUP_CARD_FILTER_BUCKETS, GROUP_NET_CONVERSION_STATES } from 'constants/groups';
import { currencyCode, fromUnits } from 'shared/money';
import type { GroupCardViewModel } from 'store/groupsSelectors';

import { GroupNetRow } from './GroupNetRow';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: { count?: number }) =>
            params?.count === undefined ? key : `${key}:${params.count}`,
    }),
}));

const creator = {
    id: 'user-1',
    email: 'alice@example.com',
    displayName: 'Alice',
    firstName: 'Alice',
    lastName: null,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const group = {
    id: 'group-1',
    name: 'Flat 12B',
    inviteToken: 'invite-token',
    description: null,
    creator,
    members: [{ user: creator, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    type: 'OTHER',
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

/** Exact money from ledger units (scale 4): 100_000n is 10. */
const money = (units: bigint, currency = 'USD') => fromUnits(units, currencyCode(currency));

const createModel = (overrides: Partial<GroupCardViewModel> = {}): GroupCardViewModel => ({
    group,
    isSettled: false,
    activeCurrencyCount: 1,
    sourceCurrencyBalance: money(100_000n),
    netAmount: money(100_000n),
    netCurrency: 'USD',
    conversionState: GROUP_NET_CONVERSION_STATES.SAME_CURRENCY,
    filterBucket: GROUP_CARD_FILTER_BUCKETS.OWED,
    latestActivityAt: 1,
    isAutoHidden: false,
    ...overrides,
});

const renderRow = (model: GroupCardViewModel) =>
    render(
        <MemoryRouter>
            <GroupNetRow model={model} />
        </MemoryRouter>,
    );

const amountOf = (row: HTMLElement) => row.querySelector('[data-tone]');
// The direction words: their own tone inside the row amount.
const wordOf = (row: HTMLElement) => amountOf(row)?.querySelector('[data-tone]');

test('DSH-031 the row is one link to the group with its name and owed net in words', () => {
    renderRow(createModel());

    const row = screen.getByRole('link');

    expect(row.getAttribute('href')).toBe(`/group/${group.id}`);
    expect(row.textContent).toContain('Flat 12B');
    expect(amountOf(row)?.getAttribute('data-tone')).toBe('owed');
    expect(row.textContent).toContain('balances.youAreOwed');
    expect(row.textContent).not.toContain('-');
});

test('DSH-031 DSH-001 an owing net is in the owing tone with its words, a converted one has ~', () => {
    renderRow(
        createModel({
            netAmount: money(-1_250_000n),
            sourceCurrencyBalance: money(-1_000_000n, 'EUR'),
            conversionState: GROUP_NET_CONVERSION_STATES.CONVERTED,
            filterBucket: GROUP_CARD_FILTER_BUCKETS.OWES,
        }),
    );

    const row = screen.getByRole('link');

    expect(amountOf(row)?.getAttribute('data-tone')).toBe('owing');
    expect(row.textContent).toContain('balances.youOwe');
    expect(wordOf(row)?.getAttribute('data-tone')).toBe('owe');
    expect(row.textContent).toContain('~');
    // DSH-001: no minus sign on an owing net; the colour and the words carry the direction.
    expect(row.textContent).not.toMatch(/[-−]/);
    // DSH-001: the one other source currency is the second line.
    expect(row.textContent).toContain('EUR');
});

test('DSH-031 DSH-001 an unavailable net shows N/A; several currencies show their count', () => {
    renderRow(
        createModel({
            netAmount: null,
            activeCurrencyCount: 2,
            conversionState: GROUP_NET_CONVERSION_STATES.UNAVAILABLE,
        }),
    );

    const row = screen.getByRole('link');

    expect(row.textContent).toContain('groupsCard.unavailable');
    expect(row.textContent).toContain('groupsCard.currencies:2');
});

test('DSH-031 DSH-002 a settled group shows Settled and no zero amount', () => {
    renderRow(
        createModel({
            isSettled: true,
            netAmount: money(0n),
            sourceCurrencyBalance: null,
            filterBucket: GROUP_CARD_FILTER_BUCKETS.SETTLED,
        }),
    );

    const row = screen.getByRole('link');

    expect(amountOf(row)?.getAttribute('data-tone')).toBe('settled');
    expect(row.textContent).toContain('groupsCard.settled');
    expect(amountOf(row)?.textContent).toBe('groupsCard.settled');
});

test('DSH-001 DSH-031 an N/A net keeps a neutral amount and its direction words in the debt colour', () => {
    renderRow(
        createModel({
            netAmount: null,
            activeCurrencyCount: 1,
            sourceCurrencyBalance: money(-1_000_000n, 'EUR'),
            conversionState: GROUP_NET_CONVERSION_STATES.UNAVAILABLE,
            filterBucket: GROUP_CARD_FILTER_BUCKETS.UNAVAILABLE,
        }),
    );

    const row = screen.getByRole('link');
    const word = wordOf(row);

    expect(amountOf(row)?.getAttribute('data-tone')).toBe('settled');
    expect(row.textContent).toContain('groupsCard.unavailable');
    expect(word?.textContent).toBe('balances.youOwe');
    expect(word?.getAttribute('data-tone')).toBe('owe');
});

test('DSH-031 the direction words are lowercase, as on the group card', () => {
    renderRow(createModel());

    expect(wordOf(screen.getByRole('link'))?.className).toMatch(/word/);
});
