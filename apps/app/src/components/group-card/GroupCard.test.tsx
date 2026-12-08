import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { GROUP_CARD_FILTER_BUCKETS, GROUP_NET_CONVERSION_STATES } from 'constants/groups';
import { currencyCode, fromUnits } from 'shared/money';
import type { GroupCardViewModel } from 'store/groupsSelectors';

import { GroupCard } from './GroupCard';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: { count?: number }) =>
            params?.count === undefined ? key : `${key}:${params.count}`,
    }),
}));

class LoadedTestImage {
    complete = true;
    naturalWidth = 1;
    src = '';

    addEventListener(): void {}

    removeEventListener(): void {}
}

beforeEach(() => {
    vi.stubGlobal('Image', LoadedTestImage);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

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
    name: 'Vietnam',
    inviteToken: 'invite-token',
    description: null,
    creator,
    members: [{ user: creator, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: 'https://cdn.example.com/group-cover.webp',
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

const renderCard = (model: GroupCardViewModel = createModel(), isSelected = false) =>
    render(
        <MemoryRouter>
            <GroupCard model={model} isSelected={isSelected} />
        </MemoryRouter>,
    );

test('uses the group cover only for the avatar, decorative next to the visible name', async () => {
    const { container } = renderCard();

    await waitFor(() =>
        expect(container.querySelectorAll(`img[src="${group.coverUrl}"]`)).toHaveLength(1),
    );
    // #1013: the name is the card text, so the cover adds no second name to the link.
    expect(screen.queryByRole('img', { name: group.name })).toBeNull();
    expect(container.querySelector(`img[src="${group.coverUrl}"]`)?.getAttribute('alt')).toBe('');
});

test('shows the same dense selection outline for the card', () => {
    renderCard(createModel(), true);
    // The whole card is the link (#1012 Card); the 2px outline lives in GroupCard.module.css.
    const card = screen.getByRole('link');

    expect(card.getAttribute('data-selected')).toBe('true');
    expect(card.getAttribute('aria-current')).toBe('page');
});

test('renders the card without cover layers when the API cover is null', () => {
    const groupWithoutCover = { ...group, coverUrl: null } satisfies Group;
    const { container } = renderCard(createModel({ group: groupWithoutCover }));

    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(group.name)).toBeTruthy();
});

test('DSH-001 shows approximate marker only when conversion was used', () => {
    const sameCurrency = renderCard(
        createModel({
            netAmount: money(125_000n),
            conversionState: GROUP_NET_CONVERSION_STATES.SAME_CURRENCY,
        }),
    );

    expect(sameCurrency.container.textContent).not.toContain('~');
    sameCurrency.unmount();

    const converted = renderCard(
        createModel({
            netAmount: money(125_000n),
            conversionState: GROUP_NET_CONVERSION_STATES.CONVERTED,
        }),
    );

    const amount = converted.container.querySelector('span[dir="ltr"]')?.parentElement;

    expect(amount?.textContent).toBe('~12.5 USD');
    // One Amount root holds the prefix and the value (its `nowrap` lives in the CSS Module).
    expect(amount?.tagName).toBe('SPAN');
});

test('DSH-001 prioritizes the tiny-amount indicator over approximation', () => {
    const converted = renderCard(
        createModel({
            netAmount: money(40n),
            conversionState: GROUP_NET_CONVERSION_STATES.CONVERTED,
        }),
    );

    const amount = converted.container.querySelector('span[dir="ltr"]')?.parentElement;

    expect(amount?.textContent).toBe('< 0.01 USD');
    expect(amount?.textContent).not.toContain('~');
    // One Amount root holds the prefix and the value (its `nowrap` lives in the CSS Module).
    expect(amount?.tagName).toBe('SPAN');
});

test('DSH-001 shows N/A when a required rate is unavailable', () => {
    renderCard(
        createModel({
            netAmount: null,
            conversionState: GROUP_NET_CONVERSION_STATES.UNAVAILABLE,
            filterBucket: GROUP_CARD_FILTER_BUCKETS.UNAVAILABLE,
        }),
    );

    expect(screen.getByText('groupsCard.unavailable')).toBeTruthy();
    expect(screen.getByRole('link').textContent).not.toContain('~');
});

test('DSH-001 announces source direction when conversion is unavailable', () => {
    renderCard(
        createModel({
            netAmount: null,
            sourceCurrencyBalance: money(-80_000n, 'EUR'),
            netCurrency: 'USD',
            conversionState: GROUP_NET_CONVERSION_STATES.UNAVAILABLE,
            filterBucket: GROUP_CARD_FILTER_BUCKETS.UNAVAILABLE,
        }),
    );

    expect(screen.getByText('groupsCard.unavailable')).toBeTruthy();
    expect(screen.getByRole('link', { name: /balances\.youOwe/ })).toBeTruthy();
});

test('DSH-001 shows a source-currency badge only for one non-default currency', () => {
    const oneCurrency = renderCard(
        createModel({
            sourceCurrencyBalance: money(11_900_000_000n, 'VND'),
            conversionState: GROUP_NET_CONVERSION_STATES.CONVERTED,
        }),
    );

    expect(oneCurrency.container.textContent).toContain('1.19M VND');
    oneCurrency.unmount();

    const defaultCurrency = renderCard(createModel());

    expect(defaultCurrency.container.textContent).not.toContain('groupsCard.currencies');
});

test('DSH-001 summarizes multiple active currencies with a count badge', () => {
    renderCard(
        createModel({
            activeCurrencyCount: 2,
            sourceCurrencyBalance: null,
        }),
    );

    expect(screen.getByText('groupsCard.currencies:2')).toBeTruthy();
});

test('DSH-001 displays debt magnitude without a minus sign and uses summary formatting', () => {
    const rendered = renderCard(
        createModel({
            netAmount: money(-11_900_000_000n),
            filterBucket: GROUP_CARD_FILTER_BUCKETS.OWES,
        }),
    );

    expect(rendered.container.textContent).toContain('1.19M USD');
    expect(rendered.container.textContent).not.toContain('-1.19M');
});

test('DSH-001 keeps tiny non-zero amounts and exposes debt direction without color', () => {
    const positive = renderCard(
        createModel({
            netAmount: money(40n),
            filterBucket: GROUP_CARD_FILTER_BUCKETS.OWED,
        }),
    );

    expect(positive.container.textContent).toContain('< 0.01 USD');
    expect(screen.getByRole('link', { name: /balances\.youAreOwed/ })).toBeTruthy();
    positive.unmount();

    const negative = renderCard(
        createModel({
            netAmount: money(-40n),
            filterBucket: GROUP_CARD_FILTER_BUCKETS.OWES,
        }),
    );

    expect(negative.container.textContent).toContain('< 0.01 USD');
    expect(screen.getByRole('link', { name: /balances\.youOwe/ })).toBeTruthy();
    expect(negative.container.textContent).not.toContain('-0.01');
});

test('DSH-002 shows only the settled badge for groups without non-zero obligations', () => {
    const rendered = renderCard(
        createModel({
            isSettled: true,
            activeCurrencyCount: 0,
            sourceCurrencyBalance: null,
            netAmount: money(0n),
            filterBucket: GROUP_CARD_FILTER_BUCKETS.SETTLED,
        }),
    );

    expect(screen.getByText('groupsCard.settled')).toBeTruthy();
    expect(rendered.container.textContent).not.toContain('0 USD');
});

// #1191: the card shows the Money net and the source badge with the digits of the number path.
test('a Money net keeps its digits: two decimals, a rounded half and JPY', () => {
    const twoDecimals = renderCard(createModel({ netAmount: money(123_400n) }));

    expect(twoDecimals.container.textContent).toContain('12.34 USD');
    twoDecimals.unmount();

    const half = renderCard(createModel({ netAmount: money(-26_750n) }));

    expect(half.container.textContent).toContain('2.68 USD');
    expect(half.container.textContent).not.toContain('-');
    half.unmount();

    const yen = renderCard(
        createModel({
            netAmount: money(15_000_000n, 'JPY'),
            netCurrency: 'JPY',
            sourceCurrencyBalance: money(15_000_000n, 'JPY'),
        }),
    );

    expect(yen.container.textContent).toContain('1.50K JPY');
});

test('#1211 the net and the source badge show the currency minor units: JPY none, KWD 3', () => {
    const yen = renderCard(
        createModel({
            netAmount: money(-5_000n, 'JPY'),
            netCurrency: 'JPY',
            sourceCurrencyBalance: money(-5_000n, 'JPY'),
        }),
    );

    expect(yen.container.textContent).toContain('1 JPY');
    expect(yen.container.textContent).not.toContain('0.5');
    yen.unmount();

    const dinar = renderCard(createModel({ netAmount: money(24_690n, 'KWD'), netCurrency: 'KWD' }));

    expect(dinar.container.textContent).toContain('2.469 KWD');
    dinar.unmount();

    // A non-default source currency is shown in its badge with its own minor units.
    const badge = renderCard(createModel({ sourceCurrencyBalance: money(12_345n, 'KWD') }));

    expect(badge.container.textContent).toContain('1.235 KWD');
});

test('DSH-001 shows the direction words visibly under the net, in the net debt tone', () => {
    const owed = renderCard(createModel({ netAmount: money(710_000n) }));

    expect(screen.getByText('balances.youAreOwed')).toBeTruthy();
    expect(owed.container.querySelector('[data-tone]')?.getAttribute('data-tone')).toBe('owed');
    owed.unmount();

    const owe = renderCard(
        createModel({
            netAmount: money(-90_500_000n),
            filterBucket: GROUP_CARD_FILTER_BUCKETS.OWES,
        }),
    );

    expect(screen.getByText('balances.youOwe')).toBeTruthy();
    expect(owe.container.querySelector('[data-tone]')?.getAttribute('data-tone')).toBe('owe');
    expect(owe.container.querySelector('[data-tone]')?.textContent).toBe('9.05K USD');
});

test('DSH-001 a neutral zero net shows no direction words and the neutral tone', () => {
    const rendered = renderCard(
        createModel({
            netAmount: money(0n),
            activeCurrencyCount: 2,
            sourceCurrencyBalance: null,
            filterBucket: GROUP_CARD_FILTER_BUCKETS.SETTLED,
        }),
    );

    expect(rendered.container.querySelector('[data-tone]')?.getAttribute('data-tone')).toBe(
        'settled',
    );
    expect(screen.queryByText('balances.youOwe')).toBeNull();
    expect(screen.queryByText('balances.youAreOwed')).toBeNull();
});

test('DSH-001 the row has a decorative trailing chevron and stays one link', () => {
    const { container } = renderCard();

    expect(screen.getAllByRole('link')).toHaveLength(1);
    const chevron = container.querySelector('svg[data-chevron]');

    expect(chevron).toBeTruthy();
    expect(chevron?.getAttribute('aria-hidden')).toBe('true');
});
