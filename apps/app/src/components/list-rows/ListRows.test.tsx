import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test } from 'vitest';

import { EXPENSE_CATEGORY_UI } from 'constants/category-ui';

import { List } from 'basics/list';

import { ExpenseRow, FriendRow, GroupRow, MemberRow, SettlementRow } from './index';

const FOOD = { icon: EXPENSE_CATEGORY_UI.food.icon, color: EXPENSE_CATEGORY_UI.food.color };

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
                balance={{ amount: -10, currency: 'USD' }}
            />
            <FriendRow
                user={{ id: 'user-sam', displayName: 'Sam' }}
                balance={{ amount: 30, currency: 'USD' }}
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
            balance={{ amount: 45, currency: 'USD' }}
        />,
    );

    expect(screen.getByRole('link', { name: /Lisbon trip/ }).getAttribute('href')).toBe(
        '/groups/1',
    );
    expect(toneOf('You are owed')).toBe('owed');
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
            <SettlementRow title="Sam paid Riley" amount={45} currency="USD" />
            <ExpenseRow title="Taxi" category={FOOD} total={{ amount: 40, currency: 'USD' }} />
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
                share={{ amount: 90, currency: 'USD', direction: 'lent' }}
            />
            <ExpenseRow
                title="Coffee"
                category={FOOD}
                share={{ amount: 10, currency: 'USD', direction: 'borrowed' }}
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
            balance={{ amount: 1234.5, currency: 'USD' }}
        />,
    );

    const amount = screen.getByText('You are owed').closest('[data-tone]');

    expect(amount?.textContent).toContain('1,234.5 USD');
    expect(amount?.textContent).not.toMatch(/K/);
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
        <SettlementRow title="Paid" amount={1} currency="USD" to="/p" onClick={() => undefined} />
    );

    renderRows(
        <>
            {linked}
            {both}
        </>,
    );

    expect(screen.getByText('Alex')).toBeTruthy();
});
