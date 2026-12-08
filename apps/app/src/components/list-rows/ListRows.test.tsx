import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test } from 'vitest';

import { EXPENSE_CATEGORY_UI } from 'constants/category-ui';
import { currencyCode, fromUnits } from 'shared/money';

import { List } from 'basics/list';

import { ExpenseRow, FriendRow, GroupRow, MemberRow, SettlementRow } from './index';

const READY_AMOUNT = '~71 USD';

const FOOD = { icon: EXPENSE_CATEGORY_UI.food.icon, color: EXPENSE_CATEGORY_UI.food.color };

/** Exact money from ledger units (scale 4): 450_000n is 45. */
const money = (units: bigint, currency = 'USD') => fromUnits(units, currencyCode(currency));

const renderRows = (ui: React.ReactElement) =>
    render(
        <MemoryRouter>
            <List dividerInset="leading">{ui}</List>
        </MemoryRouter>,
        { wrapper: Theme },
    );

const toneOf = (word: string) =>
    screen.getByText(word).closest('[data-tone]')?.getAttribute('data-tone');

test('a friend row shows the viewer’s debt in its debt colour with words, no minus sign', () => {
    renderRows(
        <>
            <FriendRow
                user={{ id: 'user-riley', displayName: 'Riley' }}
                balance={{ amount: money(-100_000n), currency: 'USD' }}
            />
            <FriendRow
                user={{ id: 'user-sam', displayName: 'Sam' }}
                balance={{ amount: money(300_000n), currency: 'USD' }}
            />
        </>,
    );

    expect(toneOf('You owe')).toBe('owing');
    expect(toneOf('You are owed')).toBe('owed');
    expect(screen.getByText('Riley').closest('[data-tone]')).toBeNull();
    expect(document.body.textContent).not.toContain('-10');
});

test('a group row is a link named by the group, with the viewer’s balance', () => {
    renderRows(
        <GroupRow
            to="/groups/1"
            group={{ id: 'group-1', name: 'Lisbon trip', coverUrl: null }}
            description="4 members"
            balance={{ amount: money(450_000n), currency: 'USD' }}
        />,
    );

    expect(screen.getByRole('link', { name: /Lisbon trip/ }).getAttribute('href')).toBe(
        '/groups/1',
    );
    expect(toneOf('You are owed')).toBe('owed');
});

test('DSH-031 a group row with `amount` and `to` is one link showing that amount, not `balance`', () => {
    renderRows(
        <GroupRow
            to="/groups/1"
            group={{ id: 'group-1', name: 'Lisbon trip', coverUrl: null }}
            balance={{ amount: money(450_000n), currency: 'USD' }}
            amount={<span data-testid="ready-amount">{READY_AMOUNT}</span>}
        />,
    );

    const links = screen.getAllByRole('link');

    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/groups/1');
    expect(links[0]?.contains(screen.getByTestId('ready-amount'))).toBe(true);
    expect(screen.queryByText('You are owed')).toBeNull();
    expect(document.body.textContent).not.toContain('45');
});

test('a member row has the neutral "Owner" and "You" badge presets (#1013)', () => {
    renderRows(<MemberRow user={{ id: 'user-alex', displayName: 'Alex' }} isOwner isCurrentUser />);

    expect(screen.getByText('Owner').dataset.variant).toBe('neutral');
    expect(screen.getByText('You').dataset.variant).toBe('neutral');
});

test('a member row has no role badge for a member who is not the owner', () => {
    renderRows(<MemberRow user={{ id: 'user-alex', displayName: 'Alex' }} />);

    expect(screen.queryByText('Owner')).toBeNull();
    expect(screen.queryByText('You')).toBeNull();
});

test('a payment and an expense without the viewer use text colours, not debt colours', () => {
    renderRows(
        <>
            <SettlementRow title="Sam paid Riley" amount={money(450_000n)} currency="USD" />
            <ExpenseRow
                title="Taxi"
                category={FOOD}
                total={{ amount: money(400_000n), currency: 'USD' }}
            />
        </>,
    );

    expect(toneOf('payment')).toBe('neutral');
    expect(document.querySelectorAll('[data-tone="neutral"]')).toHaveLength(2);
    expect(document.querySelector('[data-tone="owed"], [data-tone="owing"]')).toBeNull();
});

test('an expense row with the viewer’s share says lent or borrowed in the debt colour', () => {
    renderRows(
        <>
            <ExpenseRow
                title="Dinner"
                category={FOOD}
                share={{ amount: money(900_000n), currency: 'USD', direction: 'lent' }}
            />
            <ExpenseRow
                title="Coffee"
                category={FOOD}
                share={{ amount: money(100_000n), currency: 'USD', direction: 'borrowed' }}
            />
        </>,
    );

    expect(toneOf('You lent')).toBe('owed');
    expect(toneOf('You borrowed')).toBe('owing');
});

test('a balance of a thousand or more shows the whole amount, not a K abbreviation', () => {
    renderRows(
        <FriendRow
            user={{ id: 'user-sam', displayName: 'Sam' }}
            balance={{ amount: money(12_345_000n), currency: 'USD' }}
        />,
    );

    const amount = screen.getByText('You are owed').closest('[data-tone]');

    expect(amount?.textContent).toContain('1,234.5 USD');
    expect(amount?.textContent).not.toMatch(/K/);
});

// #1191: the rows render Money with the digits the number path showed.
test('Money amounts keep their digits in every row: two decimals, JPY and a sub-minor debt', () => {
    renderRows(
        <>
            <FriendRow
                user={{ id: 'user-sam', displayName: 'Sam' }}
                balance={{ amount: money(-123_400n), currency: 'USD' }}
            />
            <SettlementRow title="Riley paid" amount={money(15_000_000n, 'JPY')} currency="JPY" />
            <ExpenseRow
                title="Tea"
                category={FOOD}
                share={{ amount: money(40n, 'EUR'), currency: 'EUR', direction: 'lent' }}
            />
            <ExpenseRow
                title="Bus"
                category={FOOD}
                total={{ amount: money(26_750n), currency: 'USD' }}
            />
        </>,
    );

    const textOf = (word: string) => screen.getByText(word).closest('[data-tone]')?.textContent;

    expect(textOf('You owe')).toContain('12.34 USD');
    expect(document.body.textContent).not.toContain('-12.34');
    expect(textOf('payment')).toContain('1,500 JPY');
    expect(textOf('You lent')).toContain('< 0.01 EUR');
    expect(document.body.textContent).toContain('2.68 USD');
});

// #1211: rows show the currency minor units, half-up: KWD 3 decimals, JPY none.
test('#1211 expense and settlement rows show KWD with 3 decimals and JPY with none', () => {
    renderRows(
        <>
            <SettlementRow title="Riley paid" amount={money(12_345n, 'KWD')} currency="KWD" />
            <ExpenseRow
                title="Dinner"
                category={FOOD}
                share={{ amount: money(12_345n, 'KWD'), currency: 'KWD', direction: 'lent' }}
            />
            <ExpenseRow
                title="Sushi"
                category={FOOD}
                total={{ amount: money(24_690n, 'KWD'), currency: 'KWD' }}
            />
            <FriendRow
                user={{ id: 'user-sam', displayName: 'Sam' }}
                balance={{ amount: money(-5_000n, 'JPY'), currency: 'JPY' }}
            />
        </>,
    );

    const textOf = (word: string) => screen.getByText(word).closest('[data-tone]')?.textContent;

    expect(textOf('payment')).toContain('1.235 KWD');
    expect(textOf('You lent')).toContain('1.235 KWD');
    expect(document.body.textContent).toContain('2.469 KWD');
    expect(textOf('You owe')).toContain('1 JPY');
    expect(textOf('You owe')).not.toContain('0.5');
});

test('#1211 a debt below one minor unit shows "< 0.001 KWD" and "< 1 JPY"', () => {
    renderRows(
        <>
            <FriendRow
                user={{ id: 'user-sam', displayName: 'Sam' }}
                balance={{ amount: money(-4n, 'KWD'), currency: 'KWD' }}
            />
            <FriendRow
                user={{ id: 'user-riley', displayName: 'Riley' }}
                balance={{ amount: money(4_000n, 'JPY'), currency: 'JPY' }}
            />
        </>,
    );

    const textOf = (word: string) => screen.getByText(word).closest('[data-tone]')?.textContent;

    expect(textOf('You owe')).toContain('< 0.001 KWD');
    expect(textOf('You are owed')).toContain('< 1 JPY');
});

// The rule is in the types (checked by `typecheck`); the rows still render.
test('a recipe with controls takes no target, and no recipe takes both targets', () => {
    const control = <button type="button" aria-label="Remove" />;
    const linked = (
        // @ts-expect-error -- a row with a trailing control is static: no `to`
        <MemberRow
            user={{ id: 'user-alex', displayName: 'Alex' }}
            to="/members/alex"
            trailing={control}
        />
    );
    const both = (
        // @ts-expect-error -- a recipe goes to a route or runs an action, never both
        <SettlementRow
            title="Paid"
            amount={money(10_000n)}
            currency="USD"
            to="/p"
            onClick={() => undefined}
        />
    );

    renderRows(
        <>
            {linked}
            {both}
        </>,
    );

    expect(screen.getByText('Alex')).toBeTruthy();
});
