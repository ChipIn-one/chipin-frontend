import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { EXPENSE_SPLIT_MODES } from 'constants/chipin';
import { i18n } from 'i18n';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { List } from 'basics/list';

import { ExpenseSplitSheet } from './ExpenseSplitSheet';

const currentUser = { id: 'user-1', displayName: 'You', picture: null };
const friend = { id: 'user-2', displayName: 'Friend', picture: null };
const third = { id: 'user-3', displayName: 'Sam', picture: null };

const split = (key: string, options?: Record<string, unknown>) =>
    i18n.t(`group:expenses.modal.split.${key}`, { ...options });

const initializeGroupExpense = () => {
    const store = useExpenseModalStore.getState();
    store.initialize({
        context: 'group',
        currentUser,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [{ id: 'group-1', members: [currentUser, friend, third] }],
        knownFriends: [],
        defaultGroupId: 'group-1',
    });
    store.setAmount('30');
};

const renderSplitSheet = () =>
    render(
        <List>
            <ExpenseSplitSheet />
        </List>,
    );

const splitRow = () => screen.getByRole('button', { name: new RegExp(`^${split('title')} `) });

const splitDialog = () => screen.getByRole('dialog', { name: split('title') });

beforeEach(() => {
    useExpenseModalStore.getState().reset();
    initializeGroupExpense();
});

test('#1080 the Split row shows the method and the number of people in the split', () => {
    renderSplitSheet();

    expect(splitRow().textContent).toContain(`${split('equal')}, 3`);

    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitMode(EXPENSE_SPLIT_MODES.SHARES);
        store.setParticipantIncluded(third.id, false);
    });

    expect(splitRow().textContent).toContain(`${split('shares')}, 2`);
});

test('#1080 the row opens the Split sheet with the method radios; Done closes it and focus returns to the row', async () => {
    const user = userEvent.setup();
    renderSplitSheet();

    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(splitRow());

    const dialog = splitDialog();
    const methods = within(dialog).getByRole('radiogroup', { name: split('method') });

    expect(within(methods).getAllByRole('radio')).toHaveLength(4);
    // The sheet title names the editor: no second "Split" heading inside.
    expect(within(dialog).getAllByRole('heading', { name: split('title') })).toHaveLength(1);

    await user.click(within(dialog).getByRole('button', { name: split('done') }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(splitRow());
});

test('EXP-079 the Split sheet opens with no field focused and the total pinned above Done', async () => {
    const user = userEvent.setup();
    act(() => useExpenseModalStore.getState().setSplitMode(EXPENSE_SPLIT_MODES.AMOUNTS));
    renderSplitSheet();

    await user.click(splitRow());

    const dialog = splitDialog();

    // Amounts has a field in every row, and still none takes the focus: no keyboard on open.
    expect(within(dialog).getAllByRole('textbox').length).toBeGreaterThan(0);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.tagName).not.toBe('INPUT');

    // The progress line sits in the action bar, before Done (above it on phone).
    const progress = within(dialog).getByRole('progressbar', { name: split('totalAssigned') });
    const done = within(dialog).getByRole('button', { name: split('done') });
    const bar = done.closest('[data-toast-anchor]');

    expect(bar?.contains(progress)).toBe(true);
    expect(progress.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('#1080 a change made in the sheet stays after it closes', async () => {
    const user = userEvent.setup();
    renderSplitSheet();

    await user.click(splitRow());
    await user.click(within(splitDialog()).getByRole('radio', { name: split('amounts') }));
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(useExpenseModalStore.getState().splitMode).toBe(EXPENSE_SPLIT_MODES.AMOUNTS);
    expect(splitRow().textContent).toContain(`${split('amounts')}, 3`);
});

test('#1080 after a submit attempt the row is invalid while the split is unbalanced', () => {
    renderSplitSheet();

    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitMode(EXPENSE_SPLIT_MODES.AMOUNTS);
        store.setSplitValue(currentUser.id, '5');
        store.setSplitValue(friend.id, '5');
        store.setSplitValue(third.id, '5');
    });

    // Nothing before a press of the primary (EXP-064).
    expect(splitRow().getAttribute('aria-invalid')).toBeNull();

    act(() => useExpenseModalStore.getState().attemptSubmit());
    expect(splitRow().getAttribute('aria-invalid')).toBe('true');

    act(() => useExpenseModalStore.getState().setSplitValue(third.id, '20'));
    expect(splitRow().getAttribute('aria-invalid')).toBeNull();
});

test('#1080 after a submit attempt the row is invalid while a direct expense creates no debt', () => {
    useExpenseModalStore.getState().reset();
    const store = useExpenseModalStore.getState();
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
    store.setAmount('10');
    store.setSplitMode(EXPENSE_SPLIT_MODES.AMOUNTS);
    store.setSplitValue(currentUser.id, '10');
    store.setSplitValue(friend.id, '0');
    renderSplitSheet();

    expect(splitRow().getAttribute('aria-invalid')).toBeNull();

    act(() => useExpenseModalStore.getState().attemptSubmit());
    expect(splitRow().getAttribute('aria-invalid')).toBe('true');

    act(() => {
        const next = useExpenseModalStore.getState();
        next.setSplitValue(currentUser.id, '5');
        next.setSplitValue(friend.id, '5');
    });
    expect(splitRow().getAttribute('aria-invalid')).toBeNull();
});

test('#1080 with no friend ticked the With row says Choose and is invalid after a submit attempt', () => {
    useExpenseModalStore.getState().reset();
    const store = useExpenseModalStore.getState();
    store.initialize({
        context: 'dashboard',
        currentUser,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [],
        knownFriends: [friend, third],
    });
    store.setTargetMode('friends');
    store.setAmount('10');
    useExpenseModalStore.getState().setParticipantIncluded(friend.id, false);
    render(
        <List>
            <ExpenseSplitSheet row="with" />
        </List>,
    );
    const withRow = screen.getByRole('button', {
        name: `${split('with')} ${split('withPlaceholder')}`,
    });

    expect(withRow.getAttribute('aria-invalid')).toBeNull();

    act(() => useExpenseModalStore.getState().attemptSubmit());
    expect(withRow.getAttribute('aria-invalid')).toBe('true');
});
