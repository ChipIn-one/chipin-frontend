import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { i18n } from 'i18n';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { ExpensePayerCombobox } from './ExpensePayerCombobox';

const currentUser = { id: 'user-1', displayName: 'Alice', picture: null };
const friend = { id: 'user-2', displayName: 'Bob', picture: null };

beforeEach(() => {
    const store = useExpenseModalStore.getState();
    store.reset();
    store.initialize({
        context: 'friends',
        currentUser,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [],
        knownFriends: [friend],
        preferredFriendId: friend.id,
    });
    store.setPaidById(friend.id);
});

test('#1014 Recent is the payer, then the user; a pick sets the payer', async () => {
    const user = userEvent.setup();
    const you = i18n.t('group:expenses.modal.currentUser');
    render(
        <Theme>
            <ExpensePayerCombobox />
        </Theme>,
    );

    await user.click(
        screen.getByRole('button', { name: new RegExp(i18n.t('common:fields.paidBy')) }),
    );

    const recent = screen.getByRole('group', { name: i18n.t('common:combobox.recent') });
    // The avatars are decorative: the rows are named by the name alone.
    const recentRows = within(recent).getAllByRole('option');
    expect(recentRows).toEqual([
        within(recent).getByRole('option', { name: friend.displayName }),
        within(recent).getByRole('option', { name: you }),
    ]);
    expect(
        within(recent)
            .getByRole('option', { name: friend.displayName })
            .getAttribute('aria-selected'),
    ).toBe('true');

    await user.click(within(recent).getByRole('option', { name: you }));

    expect(useExpenseModalStore.getState().paidById).toBe(currentUser.id);
});
