import { PROP_COLOR } from '@chipin/tokens/theme';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';

import { EXPENSE_SPLIT_MODES, type ExpenseSplitMode } from 'constants/chipin';
import { i18n } from 'i18n';
import { currencyCode, fromUnits } from 'shared/money';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { ExpenseButtons } from '../expense-buttons/ExpenseButtons';
import { ExpensePayerCombobox } from '../expense-payer-combobox/ExpensePayerCombobox';

import { ExpenseSplitEditor } from './ExpenseSplitEditor';
import { getSplitProgressState } from './helpers';

const rowRender = vi.hoisted(() => vi.fn());

vi.mock('basics/split-editor', async importOriginal => {
    const original = await importOriginal<typeof import('basics/split-editor')>();

    return {
        ...original,
        SplitEditorRow: (props: ComponentProps<typeof original.SplitEditorRow>) => {
            rowRender(props.name);

            return <original.SplitEditorRow {...props} />;
        },
    };
});

const currentUser = { id: 'user-1', displayName: 'You', picture: null };
const friend = { id: 'user-2', displayName: 'Friend', picture: null };

const initializeDirectExpense = (skipCategory: boolean) => {
    const store = useExpenseModalStore.getState();
    store.initialize({
        context: 'friends',
        currentUser,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory,
        groups: [],
        knownFriends: [friend],
        preferredFriendId: friend.id,
    });
    store.setAmount('10');
    store.setSplitMode(EXPENSE_SPLIT_MODES.SHARES);
    store.setSplitValue(currentUser.id, '1');
    store.setSplitValue(friend.id, '0');
};

const initializeGroupExpense = (amount = '30', splitMode?: ExpenseSplitMode) => {
    const store = useExpenseModalStore.getState();
    store.initialize({
        context: 'group',
        currentUser,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [{ id: 'group-1', members: [currentUser, friend] }],
        knownFriends: [],
        defaultGroupId: 'group-1',
    });
    store.setAmount(amount);
    if (splitMode) {
        store.setSplitMode(splitMode);
    }
};

const renderSplitEditor = () =>
    render(
        <>
            <ExpenseSplitEditor />
            <ExpenseButtons onClose={vi.fn()} />
        </>,
    );

const split = (key: string, options?: Record<string, unknown>) =>
    i18n.t(`group:expenses.modal.split.${key}`, { ...options });

const progressCaption = () => {
    const id = screen.getByRole('progressbar').getAttribute('aria-describedby');
    const caption = id ? document.getElementById(id) : null;

    if (!caption) {
        throw new Error('Progress caption not found');
    }

    return caption;
};

const progressState = () =>
    screen.getByRole('progressbar').closest('[data-split-state]')?.getAttribute('data-split-state');

const row = (name: string) => {
    const list = screen.getByRole('group', { name: split('participants') });
    const title = within(list).getByText(name, { selector: 'span' });
    const element = title.closest('label, div[class*="row"]');

    if (!(element instanceof HTMLElement)) {
        throw new Error(`Row of ${name} not found`);
    }

    return element;
};

beforeEach(() => {
    rowRender.mockClear();
    useExpenseModalStore.getState().reset();
});

test('EXP-064 announces the self-only blocker once beside submit when category is skipped', () => {
    initializeDirectExpense(true);
    renderSplitEditor();
    // KB EXP-064 (#1025): nothing before a press of the primary.
    expect(screen.getByRole('status').textContent).toBe('');
    act(() => useExpenseModalStore.getState().attemptSubmit());

    expect(screen.getByRole('status').textContent).toBe(
        i18n.t('group:expenses.modal.submitFeedback.noDebt'),
    );
    expect(screen.queryByRole('alert')).toBeNull();

    act(() => {
        useExpenseModalStore.getState().setSplitValue(friend.id, '1');
    });
    expect(screen.getByRole('status').textContent).toBe('');

    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitValue(currentUser.id, '0');
        store.setPaidById(friend.id);
    });
    expect(screen.getByRole('status').textContent).toContain('creates no debt');
    expect(screen.queryByRole('alert')).toBeNull();
});

test('EXP-064 reports only the first cause even when the payer control is visible', () => {
    initializeDirectExpense(false);
    renderSplitEditor();
    render(<ExpensePayerCombobox />);
    act(() => useExpenseModalStore.getState().attemptSubmit());

    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getAllByText(i18n.t('group:expenses.modal.submitFeedback.noDebt'))).toHaveLength(
        1,
    );
    expect(screen.queryByRole('alert')).toBeNull();

    // The amount blocker is shown below the amount field, not in the form-level status (#966).
    act(() => useExpenseModalStore.getState().setAmount(''));
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByText(i18n.t('group:expenses.modal.submitFeedback.noDebt'))).toBeNull();
});

test.each([
    [EXPENSE_SPLIT_MODES.AMOUNTS, 'participantAmount'],
    [EXPENSE_SPLIT_MODES.PERCENT, 'participantPercent'],
    [EXPENSE_SPLIT_MODES.SHARES, 'participantShares'],
] as const)('#725 names each %s split input after its participant', (splitMode, labelKey) => {
    initializeGroupExpense('30', splitMode);
    renderSplitEditor();

    for (const participant of [currentUser, friend]) {
        const name = split(labelKey, { name: participant.displayName });

        expect(name).toContain(participant.displayName);
        expect(screen.getByRole('textbox', { name })).toBeTruthy();
    }
});

test('#1012 the split method is a radio list of the four methods in the design order', () => {
    initializeGroupExpense();
    renderSplitEditor();

    const methods = screen.getByRole('radiogroup', { name: split('method') });
    const names = within(methods)
        .getAllByRole('radio')
        .map(radio => radio.getAttribute('value'));

    expect(names).toEqual([
        EXPENSE_SPLIT_MODES.EQUAL,
        EXPENSE_SPLIT_MODES.AMOUNTS,
        EXPENSE_SPLIT_MODES.PERCENT,
        EXPENSE_SPLIT_MODES.SHARES,
    ]);
    for (const key of ['equal', 'amounts', 'percent', 'shares']) {
        expect(within(methods).getByRole('radio', { name: split(key) })).toBeTruthy();
    }
    expect(
        within(methods).getByRole<HTMLInputElement>('radio', { name: split('equal') }).checked,
    ).toBe(true);
});

test('#1012 switching the split method by click and keyboard updates the store', async () => {
    const user = userEvent.setup();
    initializeGroupExpense();
    renderSplitEditor();

    await user.click(screen.getByRole('radio', { name: split('shares') }));
    expect(useExpenseModalStore.getState().splitMode).toBe(EXPENSE_SPLIT_MODES.SHARES);

    // A tap anywhere on the method row selects it.
    await user.click(screen.getByText(split('amounts')));
    expect(useExpenseModalStore.getState().splitMode).toBe(EXPENSE_SPLIT_MODES.AMOUNTS);

    const percent = screen.getByRole<HTMLInputElement>('radio', { name: split('percent') });
    act(() => percent.focus());
    await user.keyboard(' ');
    expect(useExpenseModalStore.getState().splitMode).toBe(EXPENSE_SPLIT_MODES.PERCENT);
    expect(percent.checked).toBe(true);
});

test('EXP-010 Equally shows each share with the currency code and an include checkbox, no field', async () => {
    const user = userEvent.setup();
    initializeGroupExpense('50');
    renderSplitEditor();

    expect(row(currentUser.displayName).textContent).toContain('25 USD');
    expect(row(friend.displayName).textContent).toContain('25 USD');
    expect(row(currentUser.displayName).textContent).toContain(
        i18n.t('group:expenses.modal.currentUser'),
    );
    expect(screen.queryByRole('textbox')).toBeNull();

    const include = screen.getByRole<HTMLInputElement>('checkbox', {
        name: split('includeParticipant', { name: friend.displayName }),
    });
    expect(include.checked).toBe(true);

    // The whole row is the checkbox's label.
    await user.click(within(row(friend.displayName)).getByText(friend.displayName));
    expect(useExpenseModalStore.getState().includedParticipantIds[friend.id]).toBe(false);
    expect(row(currentUser.displayName).textContent).toContain('50 USD');
});

test('EXP-011 Amounts shows the field with the currency code and no separate share', async () => {
    const user = userEvent.setup();
    initializeGroupExpense('30', EXPENSE_SPLIT_MODES.AMOUNTS);
    renderSplitEditor();

    const field = screen.getByRole<HTMLInputElement>('textbox', {
        name: split('participantAmount', { name: friend.displayName }),
    });
    await user.clear(field);
    await user.type(field, '20');

    expect(useExpenseModalStore.getState().amountShares[friend.id]).toBe('20');
    expect(row(friend.displayName).textContent).toContain('USD');
    expect(row(friend.displayName).textContent).not.toContain('20 USD');
    // Excluding a person disables the field.
    await user.click(
        screen.getByRole('checkbox', {
            name: split('includeParticipant', { name: friend.displayName }),
        }),
    );
    expect(field.disabled).toBe(true);
});

test('EXP-012 Percent shows each share and a field with the percent unit', async () => {
    const user = userEvent.setup();
    initializeGroupExpense('120', EXPENSE_SPLIT_MODES.PERCENT);
    renderSplitEditor();

    const field = screen.getByRole('textbox', {
        name: split('participantPercent', { name: currentUser.displayName }),
    });
    await user.clear(field);
    await user.type(field, '25');
    const other = screen.getByRole('textbox', {
        name: split('participantPercent', { name: friend.displayName }),
    });
    await user.clear(other);
    await user.type(other, '75');

    expect(row(currentUser.displayName).textContent).toContain('30 USD');
    expect(row(friend.displayName).textContent).toContain('90 USD');
    expect(row(friend.displayName).textContent).toContain(split('percentUnit'));
});

test('EXP-013 Shares shows each person the resulting amount beside the share field', () => {
    initializeGroupExpense('120', EXPENSE_SPLIT_MODES.SHARES);
    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitValue(currentUser.id, '2');
        store.setSplitValue(friend.id, '1');
    });
    renderSplitEditor();

    expect(row(currentUser.displayName).textContent).toContain('80 USD');
    expect(row(friend.displayName).textContent).toContain('40 USD');
    expect(row(friend.displayName).textContent).toContain(split('sharesUnit'));
    expect(progressState()).toBe('valid');
    expect(progressCaption().textContent).toBe('3 shares · 120 USD of 120 USD · fully split');
});

test('EXP-013 Shares with every share at zero asks for one share and empties the bar', () => {
    initializeGroupExpense('120', EXPENSE_SPLIT_MODES.SHARES);
    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitValue(currentUser.id, '0');
        store.setSplitValue(friend.id, '0');
    });
    renderSplitEditor();

    expect(progressState()).toBe('under');
    expect(progressCaption().textContent).toBe(split('progress.sharesNone'));
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
});

test('#1012 the progress line is valid when the amounts add up, with the currency code', () => {
    initializeGroupExpense('120');
    renderSplitEditor();

    expect(progressState()).toBe('valid');
    expect(progressCaption().textContent).toBe('120 USD of 120 USD · fully split');
    expect(screen.getByRole('progressbar', { name: split('totalAssigned') })).toBeTruthy();
});

test('#1012 the progress line shows what is left under the total, with the currency code', () => {
    initializeGroupExpense('120', EXPENSE_SPLIT_MODES.AMOUNTS);
    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitValue(currentUser.id, '100');
        store.setSplitValue(friend.id, '15');
    });
    renderSplitEditor();

    expect(progressState()).toBe('under');
    expect(progressCaption().textContent).toBe('115 USD of 120 USD · 5 USD left');
});

test('#1012 the progress line shows what is over the total, with the currency code', () => {
    initializeGroupExpense('120', EXPENSE_SPLIT_MODES.AMOUNTS);
    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitValue(currentUser.id, '100');
        store.setSplitValue(friend.id, '25');
    });
    renderSplitEditor();

    expect(progressState()).toBe('over');
    expect(progressCaption().textContent).toBe('125 USD of 120 USD · 5 USD over');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
});

test.each([
    ['50', '50', 'valid', '100 of 100 % · fully split'],
    ['50', '45', 'under', '95 of 100 % · 5 % left'],
    ['50', '55', 'over', '105 of 100 % · 5 % over'],
] as const)(
    'EXP-012 the Percent progress line follows the percentages (%s + %s: %s)',
    (mine, theirs, state, caption) => {
        initializeGroupExpense('120', EXPENSE_SPLIT_MODES.PERCENT);
        act(() => {
            const store = useExpenseModalStore.getState();
            store.setSplitValue(currentUser.id, mine);
            store.setSplitValue(friend.id, theirs);
        });
        renderSplitEditor();

        expect(progressState()).toBe(state);
        expect(progressCaption().textContent).toBe(caption);
    },
);

test('#1012 under and over take the danger role only after a save attempt (#1025)', () => {
    initializeGroupExpense('120', EXPENSE_SPLIT_MODES.AMOUNTS);
    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitValue(currentUser.id, '100');
        store.setSplitValue(friend.id, '15');
    });
    renderSplitEditor();
    const errorClass = () =>
        [...progressCaption().classList].some(name => name.includes('captionError'));

    expect(errorClass()).toBe(false);
    act(() => useExpenseModalStore.getState().attemptSubmit());
    expect(errorClass()).toBe(true);
});

test('#1012 with no amount the progress line is idle and still names the currency', () => {
    initializeGroupExpense('');
    renderSplitEditor();

    expect(progressState()).toBe('idle');
    expect(progressCaption().textContent).toBe('0 USD of 0 USD');
});

test('#1012 Select all is shown for a group expense and toggles every participant', async () => {
    const user = userEvent.setup();
    initializeGroupExpense();
    renderSplitEditor();

    await user.click(screen.getByRole('button', { name: split('deselectAll') }));
    expect(useExpenseModalStore.getState().includedParticipantIds[friend.id]).toBe(false);
    await user.click(screen.getByRole('button', { name: split('selectAll') }));
    expect(useExpenseModalStore.getState().includedParticipantIds[friend.id]).toBe(true);
});

test('#1012 a direct expense has no Select all and no include checkbox for locked people', () => {
    initializeDirectExpense(false);
    renderSplitEditor();

    expect(screen.queryByRole('button', { name: split('selectAll') })).toBeNull();
    expect(screen.queryByRole('button', { name: split('deselectAll') })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
});

test('#1012 rerenders only the participant whose split value changed', () => {
    initializeGroupExpense('50', EXPENSE_SPLIT_MODES.PERCENT);
    render(<ExpenseSplitEditor />);

    expect(rowRender).toHaveBeenCalledTimes(2);

    act(() => {
        useExpenseModalStore.getState().setSplitValue(currentUser.id, '60');
    });

    expect(rowRender).toHaveBeenCalledTimes(3);
    expect(rowRender).toHaveBeenLastCalledWith(currentUser.displayName);
});

const thirdFriend = { id: 'user-3', displayName: 'Third', picture: null };

const initializeDirectNotReady = (splitMode: ExpenseSplitMode) => {
    // An edit of a direct expense opens without a preferred friend (expenseModalEditMapping), so a
    // third person can end up included: nothing is assigned then.
    const store = useExpenseModalStore.getState();
    store.initialize({
        context: 'friends',
        currentUser,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [],
        knownFriends: [friend, thirdFriend],
    });
    store.setAmount('30');
    store.setSplitMode(splitMode);
    useExpenseModalStore.setState({
        includedParticipantIds: {
            [currentUser.id]: true,
            [friend.id]: true,
            [thirdFriend.id]: true,
        },
        percentShares: { [currentUser.id]: '34', [friend.id]: '33', [thirdFriend.id]: '33' },
        shareWeights: { [currentUser.id]: '0', [friend.id]: '0', [thirdFriend.id]: '0' },
    });
};

test.each([EXPENSE_SPLIT_MODES.PERCENT, EXPENSE_SPLIT_MODES.SHARES, EXPENSE_SPLIT_MODES.EQUAL])(
    '#1012 a direct expense that is not ready shows the idle line in %s, never fully split',
    splitMode => {
        initializeDirectNotReady(splitMode);
        renderSplitEditor();

        expect(progressState()).toBe('idle');
        expect(progressCaption().textContent).toContain('0 USD of 30 USD');
        expect(progressCaption().textContent).not.toContain('fully split');
        expect(progressCaption().textContent).not.toContain(split('progress.sharesNone'));
        expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
    },
);

test('#1012 the over bar turns danger only after a save attempt (#1025)', () => {
    initializeGroupExpense('120', EXPENSE_SPLIT_MODES.AMOUNTS);
    act(() => {
        const store = useExpenseModalStore.getState();
        store.setSplitValue(currentUser.id, '100');
        store.setSplitValue(friend.id, '25');
    });
    renderSplitEditor();
    const color = () => screen.getByRole('progressbar').getAttribute('data-accent-color');

    expect(color()).toBe(PROP_COLOR.accent);
    act(() => useExpenseModalStore.getState().attemptSubmit());
    expect(color()).toBe(PROP_COLOR.danger);
});

test('#1012 the caption shows the same remainder as the Amounts blocker message', () => {
    initializeGroupExpense('1', EXPENSE_SPLIT_MODES.AMOUNTS);
    act(() => {
        useExpenseModalStore.setState({
            amountShares: { [currentUser.id]: '0.4955', [friend.id]: '0.5' },
        });
        useExpenseModalStore.getState().attemptSubmit();
    });
    renderSplitEditor();

    expect(progressCaption().textContent).toBe('0.9955 USD of 1 USD · 0.0045 USD left');
    expect(screen.getByRole('status').textContent).toContain('0.0045 USD');
});

const usd = (units: bigint) => fromUnits(units, currencyCode('USD'));

// #1191: a split that floats would sum to 0.30000000000000004 or a 0.01 that floats would lose.
test.each([
    {
        amount: '0.3',
        shares: ['0.1', '0.2'],
        state: 'valid',
        caption: '0.3 USD of 0.3 USD · fully split',
        status: null,
    },
    {
        amount: '0.31',
        shares: ['0.1', '0.2'],
        state: 'under',
        caption: '0.3 USD of 0.31 USD · 0.01 USD left',
        status: '0.01 USD',
    },
    {
        amount: '0.3',
        shares: ['0.11', '0.2'],
        state: 'over',
        caption: '0.31 USD of 0.3 USD · 0.01 USD over',
        status: '0.01 USD',
    },
] as const)(
    '#1191 the Amounts caption and blocker show exact digits: $shares of $amount',
    ({ amount, shares, state, caption, status }) => {
        initializeGroupExpense(amount, EXPENSE_SPLIT_MODES.AMOUNTS);
        act(() => {
            useExpenseModalStore.setState({
                amountShares: { [currentUser.id]: shares[0], [friend.id]: shares[1] },
            });
            useExpenseModalStore.getState().attemptSubmit();
        });
        renderSplitEditor();

        expect(progressState()).toBe(state);
        expect(progressCaption().textContent).toBe(caption);
        expect(document.body.textContent).not.toMatch(/0000000|e-/);

        if (status) {
            expect(screen.getByRole('status').textContent).toContain(status);
        }
    },
);

test.each([
    { shareCount: 3, totalAmount: 1_200_000n, isReady: true, status: 'under', expected: 'valid' },
    { shareCount: 3, totalAmount: 0n, isReady: true, status: 'exact', expected: 'idle' },
    { shareCount: 0, totalAmount: 1_200_000n, isReady: true, status: 'under', expected: 'under' },
    { shareCount: 3, totalAmount: 1_200_000n, isReady: false, status: 'under', expected: 'idle' },
] as const)(
    'EXP-013 the Shares state does not depend on the money status: $shareCount shares, $totalAmount, ready $isReady -> $expected',
    ({ shareCount, totalAmount, isReady, status, expected }) => {
        expect(
            getSplitProgressState({
                splitMode: EXPENSE_SPLIT_MODES.SHARES,
                status,
                percentStatus: 'exact',
                isReady,
                totalExactAmount: usd(totalAmount),
                assignedExactAmount: usd(0n),
                shareCount,
            }),
        ).toBe(expected);
    },
);
