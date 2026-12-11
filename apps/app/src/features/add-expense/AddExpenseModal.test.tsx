import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { Group, SelfUser } from 'api/chipin.types';
import { EXPENSE_SPLIT_MODES } from 'constants/chipin';
import { LS_KEY_EXPENSE_MORE_OPTIONS } from 'constants/localstorage';
import { currencyRatesKeys, EMPTY_CURRENCY_RATES } from 'entities/currency-rates';
import { ledgerOnlineMutationKeys } from 'entities/ledger';
import type { SelfUser as DomainSelfUser } from 'entities/users';
import {
    clearExpenseFormTip,
    getExpenseFormTip,
    LocalStorage,
    setExpenseFormTip,
} from 'helpers/localStorage';
import { currencyCode, fromUnits } from 'shared/money';
import { useAuthStore } from 'store/authStore';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { useOnboardingStore } from 'store/onboardingStore';
import { APP_MODES, useUiPrefsStore } from 'store/ui-prefs';
import { seedGroupsList } from 'test/groupsList';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';
import { seedSelfUser } from 'test/selfUserSeed';

import { AddExpenseModal } from './AddExpenseModal';

import 'i18n/index';

// KB EXP-067: the personal invite of the no-friend state (the Friends page flow).
const invite = vi.hoisted(() => ({
    isNativeShareSupported: false,
    onShare: vi.fn(() => Promise.resolve()),
    onCopyLink: vi.fn(() => Promise.resolve()),
}));

vi.mock('hooks/pwaHooks', async importOriginal => ({
    ...(await importOriginal<typeof import('hooks/pwaHooks')>()),
    useFriendInvite: () => ({
        inviteLink: 'https://chipin.one/friends/join/invite-token-user',
        isNativeShareSupported: invite.isNativeShareSupported,
        copyError: null,
        isCopied: false,
        qr: { caption: 'friends:invite.qrCaption' },
        shareContent: { title: 'friends:invite.shareTitle', text: 'friends:invite.shareText' },
        onShare: invite.onShare,
        onCopyLink: invite.onCopyLink,
    }),
}));

// Rates already loaded: the currency picker does not request them.
const ratesClient = () => {
    const client = createTestQueryClient();

    client.setQueryData(currencyRatesKeys.all, EMPTY_CURRENCY_RATES);
    return client;
};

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
    name: 'Weekend Trip',
    inviteToken: 'invite-token',
    description: null,
    creator,
    members: [{ user: creator, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: 'https://cdn.example.com/group.webp',
    simplifyDebts: true,
    type: 'OTHER',
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: {
        items: [],
        nextCursor: null,
    },
} satisfies Group;

beforeEach(() => {
    vi.clearAllMocks();
    invite.isNativeShareSupported = false;
    useUiPrefsStore.setState({ appMode: APP_MODES.GROUP, lastGroupId: group.id });
    useExpenseModalStore.getState().reset();
    useAuthStore.setState({ status: 'authenticated' });
    seedGroupsList([group]);
    useExpenseModalStore.getState().open();
    useOnboardingStore.getState().reset();
});

test('does not render a single-member notice in the modal', () => {
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByText(/invite.*members/i)).toBeNull();
});

test('#1025 EXP-064 opens with no error and a dimmed primary that a calm hint explains', () => {
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

    // Nothing is announced on open: no alert, an empty status, no aria-invalid.
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Enter an amount greater than zero.')).toBeNull();
    const amountInput = screen.getByRole('textbox', { name: 'Amount' });
    expect(amountInput.getAttribute('aria-invalid')).toBeNull();
    // The primary is dimmed but focusable (never native disabled) and described by the hint.
    const primary = screen.getByRole('button', { name: 'Add expense' });
    expect(primary).toHaveProperty('disabled', false);
    expect(primary.getAttribute('aria-disabled')).toBe('true');
    const hint = screen.getByText('Enter an amount to add the expense');
    expect(primary.getAttribute('aria-describedby')).toBe(hint.id);
    expect(hint.closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
});

test('#1025 EXP-064 a valid amount enables the primary and removes the hint', () => {
    seedGroupsList([tripGroup]);
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

    enterAmount('10');

    const primary = screen.getByRole('button', { name: 'Add expense' });
    expect(primary.getAttribute('aria-disabled')).toBeNull();
    expect(primary.getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText('Enter an amount to add the expense')).toBeNull();
});

test('#1123 opening Add expense focuses no text field: the keyboard opens on a tap', async () => {
    const user = userEvent.setup();
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );
    const amountInput = screen.getByRole('textbox', { name: 'Amount' });
    const dialog = screen.getByRole('dialog');

    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).not.toBe(amountInput);
    expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
    expect(document.activeElement).not.toBeInstanceOf(HTMLTextAreaElement);

    // The user's tap focuses the field.
    await user.click(amountInput);
    expect(document.activeElement).toBe(amountInput);
});

test('#1025 EXP-064 a press on the dimmed primary sends no request, shows the amount error and keeps the focus', async () => {
    const user = userEvent.setup();
    const client = ratesClient();
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        client,
    );
    const amountInput = screen.getByRole('textbox', { name: 'Amount' });
    const primary = screen.getByRole('button', { name: 'Add expense' });
    const scrollIntoView = vi.spyOn(amountInput, 'scrollIntoView');

    // The focus is in another field; the amount was never touched.
    await user.click(screen.getByRole('textbox', { name: 'Description' }));
    await user.click(primary);

    expect(client.getMutationCache().getAll()).toEqual([]);
    expect(useExpenseModalStore.getState().isOpened).toBe(true);
    // The one explanation: below the amount field, announced, linked; not in the status line.
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Enter an amount greater than zero.');
    expect(screen.getAllByText('Enter an amount greater than zero.')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(amountInput.getAttribute('aria-invalid')).toBe('true');
    expect(amountInput.getAttribute('aria-describedby')).toBe(
        screen.getByText('Enter an amount greater than zero.').id,
    );
    // The hint gave way to the error; the primary stays dimmed and keeps the focus (#1123: no
    // keyboard by itself), the amount is scrolled into view.
    expect(screen.queryByText('Enter an amount to add the expense')).toBeNull();
    expect(primary.getAttribute('aria-disabled')).toBe('true');
    // The dimmed primary names the amount error, so a later press is not silent.
    expect(primary.getAttribute('aria-describedby')).toBe(
        screen.getByText('Enter an amount greater than zero.').id,
    );
    expect(document.activeElement).toBe(primary);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });

    // From then on the feedback follows the input: this one-member group's next blocker shows
    // in the form-level status, and the primary stays dimmed.
    enterAmount('10');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/^Select eligible participants/);
    expect(primary.getAttribute('aria-disabled')).toBe('true');
    expect(primary.getAttribute('aria-describedby')).toBe(screen.getByRole('status').id);
});

test('#1025 EXP-064 before a press, a blocker the user caused is the hint under the dimmed primary', () => {
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

    // A one-member group: with an amount, the participants blocker is next.
    enterAmount('10');

    const primary = screen.getByRole('button', { name: 'Add expense' });
    const hint = screen.getByText(/^Select eligible participants/);
    expect(primary.getAttribute('aria-disabled')).toBe('true');
    expect(primary.getAttribute('aria-describedby')).toBe(hint.id);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
});

test('#1025 EXP-064 a press from the focused amount shows the error once and leaves the focus on the primary', async () => {
    const user = userEvent.setup();
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );
    const amountInput = screen.getByRole('textbox', { name: 'Amount' });
    const primary = screen.getByRole('button', { name: 'Add expense' });

    // The user taps the amount (nothing focuses it on open, #1123), then presses the primary.
    await user.click(amountInput);
    await user.click(primary);

    expect(screen.getByRole('alert').textContent).toBe('Enter an amount greater than zero.');
    expect(amountInput.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(primary);

    // A later press changes nothing: one message, the focus stays.
    await user.click(primary);
    expect(document.activeElement).toBe(primary);
    expect(screen.getAllByText('Enter an amount greater than zero.')).toHaveLength(1);
});

test('#1025 EXP-064 leaving the empty amount shows its error in place of the hints', async () => {
    const user = userEvent.setup();
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );
    const amountInput = screen.getByRole('textbox', { name: 'Amount' });

    await user.click(amountInput);
    expect(screen.queryByRole('alert')).toBeNull();
    // Leaving the amount (for the currency chip) is the blur that shows the error.
    await user.tab();

    expect(screen.getByRole('alert').textContent).toBe('Enter an amount greater than zero.');
    expect(amountInput.getAttribute('aria-invalid')).toBe('true');
    // The bar hint hides: one explanation at a time.
    expect(screen.queryByText('Enter an amount to add the expense')).toBeNull();
    const primary = screen.getByRole('button', { name: 'Add expense' });
    expect(primary.getAttribute('aria-disabled')).toBe('true');
    // The dimmed primary names the amount error, so a later press is not silent.
    expect(primary.getAttribute('aria-describedby')).toBe(
        screen.getByText('Enter an amount greater than zero.').id,
    );
});

test('#1025 EXP-064 a submit attempt is forgotten when the editor opens again', () => {
    act(() => useExpenseModalStore.getState().attemptSubmit());
    act(() => useExpenseModalStore.getState().close());
    act(() => useExpenseModalStore.getState().open());

    expect(useExpenseModalStore.getState().isSubmitAttempted).toBe(false);
});

const renderCreateModal = () =>
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

test('#1010 opens as "New expense" with one primary and the close control, no Cancel', () => {
    renderCreateModal();

    expect(screen.getByRole('dialog', { name: 'New expense' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
});

test('#1010 a clean form closes at once', async () => {
    const user = userEvent.setup();
    renderCreateModal();

    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(useExpenseModalStore.getState().isOpened).toBe(false);
});

test('#1010 a form with unsaved input asks to discard before it closes', async () => {
    const user = userEvent.setup();
    renderCreateModal();

    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '12');
    await user.click(screen.getByRole('button', { name: 'Close' }));

    // Cancel keeps the editor and its input.
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(useExpenseModalStore.getState().isOpened).toBe(true);
    expect(useExpenseModalStore.getState().amount).toBe('12');

    // Escape asks too; Discard closes.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(useExpenseModalStore.getState().isOpened).toBe(false);
});

test.each(['Escape', 'Done'] as const)(
    '#1080 %s closes only the Split sheet of a dirty form: no discard confirm, focus back on the row',
    async closeBy => {
        const user = userEvent.setup();
        renderCreateModal();

        await user.type(screen.getByRole('textbox', { name: 'Amount' }), '12');
        await user.click(screen.getByRole('button', { name: /^Split / }));
        expect(screen.getByRole('dialog', { name: 'Split' })).toBeTruthy();

        if (closeBy === 'Escape') {
            await user.keyboard('{Escape}');
        } else {
            await user.click(screen.getByRole('button', { name: 'Done' }));
        }

        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Split' })).toBeNull());
        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(screen.getByRole('dialog', { name: 'New expense' })).toBeTruthy();
        expect(useExpenseModalStore.getState().isOpened).toBe(true);
        expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Split / }));
    },
);

test('#1010 an edit asks to discard only once its input changed', async () => {
    useExpenseModalStore.setState({
        mode: 'edit',
        isOpened: true,
        amount: '10',
        description: 'Taxi',
    });
    const user = userEvent.setup();
    const view = renderWithQueryClient(
        <MemoryRouter initialEntries={['/activity']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

    act(() => {
        useExpenseModalStore.setState({ description: 'Taxi home' });
    });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    act(() => {
        useExpenseModalStore.setState({ description: 'Taxi' });
    });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(useExpenseModalStore.getState().isOpened).toBe(false);
    view.unmount();
});

test('uses the edit title and Save action in edit mode', () => {
    useExpenseModalStore.setState({ mode: 'edit', isOpened: true });

    renderWithQueryClient(
        <MemoryRouter initialEntries={['/activity']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

    expect(screen.getByText('Edit expense')).not.toBeNull();
    // KB EXP-064 (#1025): dimmed but not disabled while the amount is missing; the hint names Save.
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveProperty('disabled', false);
    expect(save.getAttribute('aria-disabled')).toBe('true');
    expect(save.getAttribute('aria-describedby')).toBe(
        screen.getByText('Enter an amount to save').id,
    );
});

// Spec 03 §4.3 (03-14b): the form has no date field (removed in #327), so an edit never changes
// the date and the update patch has no `date`.
test('EXP-064 the edit form shows no date field: the date of an expense is read-only', () => {
    useExpenseModalStore.setState({ mode: 'edit', isOpened: true, date: 1_717_200_000 });

    renderWithQueryClient(
        <MemoryRouter initialEntries={['/activity']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

    const dialog = screen.getByRole('dialog');

    expect(screen.getByText('Edit expense')).not.toBeNull();
    expect(screen.queryByLabelText('Date')).toBeNull();
    expect(dialog.querySelector('input[type="datetime-local"], input[type="date"]')).toBeNull();
});

const member = { ...creator, id: 'user-2', email: 'bob@example.com', displayName: 'Bob' };

// #718: a group of two (an expense needs two participants) with a currency, and a newer group the
// list shows first.
const tripGroup = {
    ...group,
    members: [
        { user: creator, balancesByCurrency: {} },
        { user: member, balancesByCurrency: {} },
    ],
    lastUsedCurrency: 'USD',
} satisfies Group;
const newerGroup = { ...tripGroup, id: 'group-2', name: 'Flat', updatedAt: 2 } satisfies Group;

const renderAt = (path: string) =>
    renderWithQueryClient(
        <MemoryRouter initialEntries={[path]}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

/** The groups list resolves; the query notifies its observers on a later task. */
const receiveGroupsList = async (groups: Parameters<typeof seedGroupsList>[0]) => {
    await act(async () => {
        seedGroupsList(groups);
        await new Promise(resolve => {
            setTimeout(resolve, 0);
        });
    });
};

const enterAmount = (value: string) => {
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value } });
};

const submitButton = () => screen.getByRole('button', { name: 'Add expense' });

// #718: Add expense opened before `GET /groups` resolved.
test('EXP-063 a group page opened before the groups list loads uses that group once it arrives', async () => {
    seedGroupsList([]);
    renderAt('/group/group-1');

    expect(useExpenseModalStore.getState().groupId).toBe('');

    await receiveGroupsList([newerGroup, tripGroup]);
    enterAmount('10');

    const state = useExpenseModalStore.getState();

    expect(state.targetMode).toBe('group');
    expect(state.groupId).toBe(tripGroup.id);
    expect(submitButton()).toHaveProperty('disabled', false);
});

test('EXP-063 a group page whose group is not in the loaded list picks no other group', async () => {
    useUiPrefsStore.setState({ lastGroupId: newerGroup.id });
    seedGroupsList([]);
    renderAt('/group/group-9');

    await receiveGroupsList([newerGroup, tripGroup]);

    expect(useExpenseModalStore.getState().groupId).toBe('');
});

test('EXP-063 a group picked on the dashboard after the groups list arrived has its members', async () => {
    const interaction = userEvent.setup();

    useUiPrefsStore.setState({ lastGroupId: null });
    seedKnownUsers([createKnownUser('user-5')]);
    seedGroupsList([]);
    renderAt('/');

    expect(useExpenseModalStore.getState().targetMode).toBe('friends');

    await receiveGroupsList([newerGroup, tripGroup]);
    await interaction.click(screen.getByRole('radio', { name: 'Group' }));
    await interaction.click(screen.getByRole('button', { name: /Group/ }));
    await interaction.click(screen.getByText(tripGroup.name));
    enterAmount('10');

    const state = useExpenseModalStore.getState();

    expect(state.groupId).toBe(tripGroup.id);
    expect(state.paidById).not.toBe('');
    expect(submitButton()).toHaveProperty('disabled', false);
});

test('EXP-063 a friend target the user chose before the groups list arrived is kept', async () => {
    const interaction = userEvent.setup();

    useUiPrefsStore.setState({ lastGroupId: null });
    seedKnownUsers([createKnownUser('user-5')]);
    seedGroupsList([]);
    renderAt('/');

    await interaction.click(screen.getByRole('radio', { name: 'Friends' }));
    await receiveGroupsList([newerGroup, tripGroup]);

    const state = useExpenseModalStore.getState();

    expect(state.targetMode).toBe('friends');
    expect(state.groupId).toBe('');
});

test('EXP-063 an edit-expense modal is not reinitialized when the groups list arrives', async () => {
    seedGroupsList([]);
    useExpenseModalStore.setState({
        mode: 'edit',
        isOpened: true,
        targetMode: 'group',
        groupId: '',
        description: 'Dinner',
    });
    renderAt('/group/group-1');

    await receiveGroupsList([tripGroup]);

    const state = useExpenseModalStore.getState();

    expect(state.mode).toBe('edit');
    expect(state.groupId).toBe('');
    expect(state.description).toBe('Dinner');
});

// KB EXP-067: a dashboard direct expense before any mutual known user.
const selfUser = {
    ...creator,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token-user',
    settings: {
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
    },
} satisfies SelfUser;

const noFriendTitle = 'No friends for a direct expense yet';
const groupFallbackName = 'Split in a group instead';

const openDirectWithoutFriend = async (groups: Parameters<typeof seedGroupsList>[0]) => {
    const interaction = userEvent.setup();

    useUiPrefsStore.setState({ lastGroupId: null });
    seedSelfUser(selfUser);
    seedKnownUsers([]);
    seedGroupsList(groups);
    const view = renderAt('/');

    // KB EXP-076: no Friends switch without a mutual known user; EXP-067 covers a direct expense
    // whose last known user is gone (a restored draft, a friend removed while open).
    act(() => {
        useExpenseModalStore.getState().setTargetMode('friends');
    });
    return { interaction, view };
};

test('EXP-067 no friend: the empty state replaces the payer, the split and the submit', async () => {
    await openDirectWithoutFriend([group]);

    expect(screen.getByText(noFriendTitle)).not.toBeNull();
    expect(
        screen.getByText(/once a person you invite accepts the invite and you are both friends/),
    ).not.toBeNull();
    expect(screen.queryByText('Paid by')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Split / })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
    // #1010: the close control is the exit; no Cancel next to it.
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).not.toBeNull();
    // EXP-064: the empty state is the one explanation.
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByText('Enter an amount greater than zero.')).toBeNull();
    // A one-member group cannot take the expense: no group fallback.
    expect(screen.queryByRole('button', { name: groupFallbackName })).toBeNull();
});

test.each([
    [false, 'onCopyLink'],
    [true, 'onShare'],
] as const)(
    'EXP-067 the invite action (native share %s) uses %s and creates nothing',
    async (isNativeShareSupported, method) => {
        invite.isNativeShareSupported = isNativeShareSupported;
        const { interaction, view } = await openDirectWithoutFriend([]);

        await interaction.click(screen.getByRole('button', { name: 'Invite a friend' }));

        expect(invite[method]).toHaveBeenCalledTimes(1);
        expect(invite[method === 'onShare' ? 'onCopyLink' : 'onShare']).not.toHaveBeenCalled();
        expect(view.client.getMutationCache().getAll()).toHaveLength(0);

        const state = useExpenseModalStore.getState();

        expect(state.isOpened).toBe(true);
        expect(state.targetMode).toBe('friends');
        expect(state.source.knownFriends).toEqual([]);
    },
);

test('EXP-067 the group fallback switches the editor to an eligible group', async () => {
    // A one-member group and a group of two (`newerGroup`).
    const { interaction } = await openDirectWithoutFriend([group, newerGroup]);

    await interaction.click(screen.getByRole('button', { name: groupFallbackName }));

    const state = useExpenseModalStore.getState();

    expect(state.targetMode).toBe('group');
    expect(state.groupId).toBe(newerGroup.id);
    expect(screen.queryByText(noFriendTitle)).toBeNull();
    expect(screen.getByRole('button', { name: /^Split / })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Add expense' })).not.toBeNull();
});

test('EXP-067 a known friend arriving while open makes the direct expense usable', async () => {
    await openDirectWithoutFriend([]);
    fireEvent.change(screen.getByPlaceholderText('e.g. Hotel booking, dinner...'), {
        target: { value: 'Dinner' },
    });
    enterAmount('10');

    await act(async () => {
        seedKnownUsers([createKnownUser('user-5')]);
        await new Promise(resolve => {
            setTimeout(resolve, 0);
        });
    });

    const state = useExpenseModalStore.getState();

    expect(screen.queryByText(noFriendTitle)).toBeNull();
    expect(state.targetMode).toBe('friends');
    expect(state.selectedFriendId).toBe('user-5');
    expect(state.paidById).toBe(selfUser.id);
    expect(state.description).toBe('Dinner');
    expect(state.amount).toBe('10');
    expect(submitButton()).toHaveProperty('disabled', false);
});

// #1080 (owner option B): a direct expense names its friend in a "With" row that opens the Split
// sheet, where the include checkbox picks the friend.
const withRow = () => screen.getByRole('button', { name: /^With / });

const openDirectWithFriends = async () => {
    const interaction = userEvent.setup();

    useUiPrefsStore.setState({ lastGroupId: null });
    seedSelfUser(selfUser);
    seedKnownUsers([createKnownUser('user-5'), createKnownUser('user-6')]);
    seedGroupsList([group]);
    renderAt('/');
    await interaction.click(screen.getByRole('radio', { name: 'Friends' }));

    return interaction;
};

const includedFriendNames = () => {
    const state = useExpenseModalStore.getState();

    return state.source.knownFriends
        .filter(friend => state.includedParticipantIds[friend.id] !== false)
        .map(friend => friend.displayName);
};

test('#1080 Friends mode shows the picked friend in the With row without opening the sheet', async () => {
    await openDirectWithFriends();

    const [friendName] = includedFriendNames();

    expect(includedFriendNames()).toHaveLength(1);
    expect(friendName).toBeDefined();
    expect(withRow().textContent).toContain(friendName);
    expect(screen.queryByRole('dialog', { name: 'Split' })).toBeNull();
});

test('#1080 the With row opens the Split sheet; a friend changed there shows after Done', async () => {
    const interaction = await openDirectWithFriends();
    const [picked] = includedFriendNames();
    const other = picked === 'Friend user-5' ? 'Friend user-6' : 'Friend user-5';

    await interaction.click(withRow());
    const sheet = screen.getByRole('dialog', { name: 'Split' });

    await interaction.click(
        within(sheet).getByRole('checkbox', { name: `Include ${String(picked)} in split` }),
    );
    await interaction.click(
        within(sheet).getByRole('checkbox', { name: `Include ${other} in split` }),
    );
    await interaction.click(within(sheet).getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Split' })).toBeNull());
    expect(withRow().textContent).toContain(other);
    expect(document.activeElement).toBe(withRow());
});

test('#1080 Group mode has no With row', async () => {
    await openDirectWithFriends();
    const interaction = userEvent.setup();

    await interaction.click(screen.getByRole('radio', { name: 'Group' }));

    expect(screen.queryByRole('button', { name: /^With / })).toBeNull();
});

const selfWithCurrency = (
    lastSelectedCurrency: string | null,
    defaultCurrency = 'GBP',
): DomainSelfUser => ({
    id: creator.id,
    email: creator.email,
    displayName: creator.displayName,
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite',
    settings: {
        defaultCurrency,
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
    lastSelectedCurrency,
    createdAt: 1,
    updatedAt: 1,
});

test("EXP-072 a group expense starts with the viewer's own currency in the group, never the group's shared last used one", () => {
    seedSelfUser(selfWithCurrency(null));
    seedGroupsList([
        { ...tripGroup, lastUsedCurrency: 'KHR', lastSelectedCurrency: 'VND' },
        { ...newerGroup, lastUsedCurrency: 'KHR', lastSelectedCurrency: null },
    ]);
    renderAt('/group/group-1');

    expect(useExpenseModalStore.getState().currency).toBe('VND');

    // Another member's entry set the shared `lastUsedCurrency` of group-2: it is not the start.
    act(() => {
        useExpenseModalStore.getState().setGroupId(newerGroup.id);
    });
    // No preference of the viewer there: their default currency.
    expect(useExpenseModalStore.getState().currency).toBe('GBP');
});

test("EXP-072 a direct expense starts with the viewer's own currency with the friend, never the pair's shared last used one", () => {
    useUiPrefsStore.setState({ lastGroupId: null });
    seedGroupsList([]);
    seedKnownUsers([
        createKnownUser('user-5', [], { lastUsedCurrency: 'KHR', lastSelectedCurrency: 'THB' }),
        createKnownUser('user-6', [], { lastUsedCurrency: 'KHR', lastSelectedCurrency: null }),
    ]);
    renderAt('/');

    const state = useExpenseModalStore.getState();

    expect(state.targetMode).toBe('friends');
    expect(state.selectedFriendId).toBe('user-5');
    expect(state.currency).toBe('THB');
});

test('EXP-073 a currency the user picked is kept when the groups list refreshes with newer preferences', async () => {
    seedGroupsList([tripGroup]);
    renderAt('/group/group-1');

    act(() => {
        useExpenseModalStore.getState().setCurrency('JPY');
    });
    await receiveGroupsList([
        { ...newerGroup, lastSelectedCurrency: 'EUR' },
        { ...tripGroup, lastSelectedCurrency: 'VND' },
    ]);

    expect(useExpenseModalStore.getState().currency).toBe('JPY');
});

test('EXP-073 reopened after a VND create in a group whose list still has the old USD preference, the refreshed list brings VND', async () => {
    // The create reloaded the self user (overall VND); the groups list has not answered yet.
    seedSelfUser(selfWithCurrency('VND'));
    seedGroupsList([{ ...tripGroup, lastSelectedCurrency: 'USD' }]);
    renderAt('/group/group-1');

    expect(useExpenseModalStore.getState().currency).toBe('USD');

    // The list answers with the same groups and the new preference of the group.
    await receiveGroupsList([{ ...tripGroup, lastSelectedCurrency: 'VND' }]);

    const state = useExpenseModalStore.getState();

    expect(state.groupId).toBe(tripGroup.id);
    expect(state.currency).toBe('VND');
    expect(state.isCurrencyManuallyEdited).toBe(false);
});

test('EXP-073 a preference that arrives late for an unchanged target replaces only an untouched currency', async () => {
    seedSelfUser(selfWithCurrency(null));
    seedGroupsList([tripGroup]);
    renderAt('/group/group-1');

    expect(useExpenseModalStore.getState().currency).toBe('GBP');

    await act(async () => {
        seedSelfUser(selfWithCurrency('EUR'));
        await new Promise(resolve => {
            setTimeout(resolve, 0);
        });
    });
    expect(useExpenseModalStore.getState().currency).toBe('EUR');

    act(() => {
        useExpenseModalStore.getState().setCurrency('JPY');
    });
    await receiveGroupsList([{ ...tripGroup, lastSelectedCurrency: 'VND' }]);
    expect(useExpenseModalStore.getState().currency).toBe('JPY');
});

// #1010 an edit of a direct expense: the form opened from the saved entry (Dinner, 12 USD, equal).
const friendParticipant = { id: 'user-2', displayName: 'Bob', picture: null };
const selfParticipant = { id: creator.id, displayName: creator.displayName, picture: null };

const openEdit = () => {
    useExpenseModalStore.getState().reset();
    useExpenseModalStore.getState().initializeEdit({
        mode: 'edit',
        source: {
            context: 'friends',
            currentUser: selfParticipant,
            defaultCurrency: 'USD',
            defaultCategory: 'food',
            skipCategory: false,
            groups: [],
            knownFriends: [friendParticipant],
        },
        targetMode: 'friends',
        groupId: '',
        selectedFriendId: friendParticipant.id,
        description: 'Dinner',
        amount: '12',
        currency: 'USD',
        category: 'food',
        paidById: selfParticipant.id,
        splitMode: EXPENSE_SPLIT_MODES.EQUAL,
        percentShares: { [selfParticipant.id]: '50', [friendParticipant.id]: '50' },
        amountShares: { [selfParticipant.id]: '0', [friendParticipant.id]: '0' },
        shareWeights: { [selfParticipant.id]: '1', [friendParticipant.id]: '1' },
        includedParticipantIds: { [selfParticipant.id]: true, [friendParticipant.id]: true },
        isPercentManuallyEdited: false,
        editContext: {
            entryId: 'entry-1',
            original: {
                description: 'Dinner',
                amount: fromUnits(120_000n, currencyCode('USD')),
                payerId: selfParticipant.id,
                participantIds: [selfParticipant.id, friendParticipant.id],
                currency: 'USD',
                category: 'food',
                subcategory: null,
                sharingMode: { type: 'AUTO' },
            },
        },
    });
};

const renderEdit = () =>
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/activity']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

const closeAsks = async (user: ReturnType<typeof userEvent.setup>): Promise<boolean> => {
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const isAsking = screen.queryByRole('alertdialog', { name: 'Discard changes?' }) !== null;
    if (isAsking) {
        await user.click(screen.getByRole('button', { name: 'Cancel' }));
    }
    return isAsking;
};

test('#1010 an unchanged edit closes at once; changing only the payer asks to discard', async () => {
    openEdit();
    const user = userEvent.setup();
    renderEdit();

    act(() => {
        useExpenseModalStore.getState().setPaidById(friendParticipant.id);
    });
    expect(await closeAsks(user)).toBe(true);

    act(() => {
        useExpenseModalStore.getState().setPaidById(selfParticipant.id);
    });
    expect(await closeAsks(user)).toBe(false);
    expect(useExpenseModalStore.getState().isOpened).toBe(false);
});

test('#1010 an edit changing only the split asks to discard', async () => {
    openEdit();
    const user = userEvent.setup();
    renderEdit();

    act(() => {
        useExpenseModalStore.getState().setSplitMode(EXPENSE_SPLIT_MODES.SHARES);
        useExpenseModalStore.setState({
            shareWeights: { [selfParticipant.id]: '1', [friendParticipant.id]: '2' },
        });
    });

    expect(await closeAsks(user)).toBe(true);
});

test('#1010 a restored edit draft that differs from the saved expense asks to discard', async () => {
    openEdit();
    // An app reload saved the edit draft with its source (expenseDraftReload) and restores it.
    const { isOpened: _isOpened, ...fields } = useExpenseModalStore.getState();
    useExpenseModalStore.getState().reset();
    useExpenseModalStore.getState().restoreDraft({ ...fields, description: 'Late dinner' });
    const user = userEvent.setup();
    renderEdit();

    expect(await closeAsks(user)).toBe(true);
});

test('#1010 an edit with an invalid amount asks to discard, and Discard closes', async () => {
    openEdit();
    const user = userEvent.setup();
    renderEdit();

    act(() => {
        useExpenseModalStore.getState().setAmount('abc');
    });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Discard' }));

    expect(useExpenseModalStore.getState().isOpened).toBe(false);
});

test('#1010 while a create is saving the close control is disabled and Escape does not ask', async () => {
    const client = ratesClient();
    // A create in flight: the mutation never settles in this test.
    void client
        .getMutationCache()
        .build(client, {
            mutationKey: ledgerOnlineMutationKeys.createEntry,
            mutationFn: () => new Promise<void>(() => undefined),
        })
        .execute(undefined);
    const user = userEvent.setup();
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        client,
    );
    act(() => {
        useExpenseModalStore.getState().setAmount('12');
    });

    expect(screen.getByRole('button', { name: 'Close' })).toHaveProperty('disabled', true);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(useExpenseModalStore.getState().isOpened).toBe(true);
});

test('#1010 an edit made invalid by an unbalanced exact split asks to discard', async () => {
    openEdit();
    const user = userEvent.setup();
    renderEdit();

    act(() => {
        useExpenseModalStore.getState().setSplitMode(EXPENSE_SPLIT_MODES.AMOUNTS);
        useExpenseModalStore.setState({
            amountShares: { [selfParticipant.id]: '5', [friendParticipant.id]: '5' },
        });
    });

    expect(await closeAsks(user)).toBe(true);
});

test('#1010 an edit made invalid by unticking the friend asks to discard', async () => {
    openEdit();
    const user = userEvent.setup();
    renderEdit();

    act(() => {
        useExpenseModalStore.setState({
            includedParticipantIds: { [selfParticipant.id]: true, [friendParticipant.id]: false },
        });
    });

    expect(await closeAsks(user)).toBe(true);
});

// KB EXP-075 (#1069, board 3 b and c): the short new-expense form and its More options.
const moreOptionsRow = () => screen.getByRole('button', { name: /^(More|Fewer) options/ });

const openShortForm = () => {
    LocalStorage.remove(LS_KEY_EXPENSE_MORE_OPTIONS);
    seedGroupsList([tripGroup]);
    return renderAt('/group/group-1');
};

test('EXP-075 a new expense opens in the short view: amount, description, Paid by, Split and More options', () => {
    openShortForm();

    expect(screen.getByRole('textbox', { name: 'Amount' })).toBeTruthy();
    // The currency sits in the amount field as its chip; there is no Currency row.
    const currencyButtons = screen.getAllByRole('button', { name: /^Currency/ });
    expect(currencyButtons).toHaveLength(1);
    expect(currencyButtons[0]?.textContent).toContain('USD');
    expect(screen.getByRole('textbox', { name: 'Description' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Paid by/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Split/ }).textContent).toContain('Equally, 2');
    const more = moreOptionsRow();
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(more.textContent).toContain('More options');
    expect(more.textContent).toContain('Category, date');
    // Category and Date wait behind More options.
    expect(screen.queryByRole('button', { name: /^Category/ })).toBeNull();
    expect(screen.queryByLabelText('Date')).toBeNull();
});

test('EXP-075 More options reveals Category and Date in place and Fewer options folds them', async () => {
    const user = userEvent.setup();
    openShortForm();

    await user.click(moreOptionsRow());

    const more = moreOptionsRow();
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(more.textContent).toContain('Fewer options');
    expect(more.textContent).not.toContain('Category, date');
    expect(screen.getByRole('button', { name: /^Category/ })).toBeTruthy();
    expect(screen.getByLabelText('Date')).toBeTruthy();
    // aria-controls names the region that holds both revealed options.
    const region = document.getElementById(more.getAttribute('aria-controls') ?? '');
    expect(region?.hidden).toBe(false);
    expect(region?.contains(screen.getByRole('button', { name: /^Category/ }))).toBe(true);
    expect(region?.contains(screen.getByLabelText('Date'))).toBe(true);

    await user.click(more);

    expect(moreOptionsRow().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: /^Category/ })).toBeNull();
    expect(screen.queryByLabelText('Date')).toBeNull();
});

test('EXP-075 EXP-064 toggling keeps the entered values and shows no validation feedback', async () => {
    const user = userEvent.setup();
    openShortForm();
    const amountInput = screen.getByRole('textbox', { name: 'Amount' });

    // The user tapped the empty amount: the press must not count as leaving it.
    await user.click(amountInput);
    await user.click(moreOptionsRow());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(amountInput.getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');

    enterAmount('12');
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), {
        target: { value: 'Taxi' },
    });
    const before = useExpenseModalStore.getState();

    await user.click(moreOptionsRow());
    await user.click(moreOptionsRow());

    const after = useExpenseModalStore.getState();
    expect(after.amount).toBe('12');
    expect(after.description).toBe('Taxi');
    expect(after.category).toBe(before.category);
    expect(after.date).toBe(before.date);
    expect(after.isSubmitAttempted).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
});

test('EXP-075 the open or closed choice is remembered on the device', async () => {
    const user = userEvent.setup();
    const view = openShortForm();

    await user.click(moreOptionsRow());
    expect(LocalStorage.get(LS_KEY_EXPENSE_MORE_OPTIONS, false)).toBe(true);
    view.unmount();

    renderAt('/group/group-1');
    expect(moreOptionsRow().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^Category/ })).toBeTruthy();

    await user.click(moreOptionsRow());
    expect(LocalStorage.get(LS_KEY_EXPENSE_MORE_OPTIONS, true)).toBe(false);
});

test('EXP-075 an edit shows every option and no More options row', () => {
    LocalStorage.remove(LS_KEY_EXPENSE_MORE_OPTIONS);
    useExpenseModalStore.setState({ mode: 'edit', isOpened: true });

    renderAt('/activity');

    expect(screen.queryByRole('button', { name: /^(More|Fewer) options/ })).toBeNull();
    // The amount chip and the Currency picker row.
    expect(screen.getAllByRole('button', { name: /^Currency/ })).toHaveLength(2);
    expect(screen.getByRole('button', { name: /^Category/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Paid by/ })).toBeTruthy();
});

test('EXP-064 the short view opens with no validation feedback', () => {
    openShortForm();

    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Amount' }).getAttribute('aria-invalid')).toBeNull();
    expect(moreOptionsRow().getAttribute('aria-expanded')).toBe('false');
    expect(submitButton()).toHaveProperty('disabled', false);
});

// KB EXP-076: direct mode only with a mutual known user.
const openOnDashboard = (friends: Parameters<typeof seedKnownUsers>[0]) => {
    useUiPrefsStore.setState({ lastGroupId: null });
    seedSelfUser(selfUser);
    seedKnownUsers(friends);
    seedGroupsList([tripGroup]);
    return renderAt('/');
};

test('EXP-076 without a known friend there is no Group / Friends switch and the editor stays in group mode', () => {
    openOnDashboard([]);

    expect(screen.queryByRole('radio', { name: 'Friends' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Group' })).toBeNull();
    expect(useExpenseModalStore.getState().targetMode).toBe('group');
    // The group picker of the dashboard editor stays.
    expect(screen.getByRole('button', { name: /^Group/ })).toBeTruthy();
});

test('EXP-076 with a known friend the switch offers Friends', () => {
    openOnDashboard([createKnownUser('user-5')]);

    expect(screen.getByRole('radio', { name: 'Friends' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Group' })).toBeTruthy();
});

test('EXP-076 a known friend arriving while open shows the switch and keeps the entered values', async () => {
    openOnDashboard([]);
    enterAmount('25');
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), {
        target: { value: 'Lunch' },
    });
    expect(screen.queryByRole('radio', { name: 'Friends' })).toBeNull();

    await act(async () => {
        seedKnownUsers([createKnownUser('user-5')]);
        await new Promise(resolve => {
            setTimeout(resolve, 0);
        });
    });

    expect(screen.getByRole('radio', { name: 'Friends' })).toBeTruthy();
    const state = useExpenseModalStore.getState();
    expect(state.targetMode).toBe('group');
    expect(state.groupId).toBe(tripGroup.id);
    expect(state.amount).toBe('25');
    expect(state.description).toBe('Lunch');
});

test('EXP-075 EXP-064 a blur from the empty amount to More options shows no amount error', () => {
    openShortForm();
    const amountInput = screen.getByRole('textbox', { name: 'Amount' });

    // A touch path that does move the focus: the row is marked, so this is not leaving the amount.
    fireEvent.blur(amountInput, { relatedTarget: moreOptionsRow() });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(amountInput.getAttribute('aria-invalid')).toBeNull();

    // Leaving the amount for any other control still shows it (EXP-064).
    fireEvent.focus(amountInput);
    fireEvent.blur(amountInput, {
        relatedTarget: screen.getByRole('textbox', { name: 'Description' }),
    });
    expect(screen.getByRole('alert').textContent).toBe('Enter an amount greater than zero.');
});

const currencyChip = () => screen.getByRole('button', { name: /^Currency: / });

test('EXP-074 on the short form the currency note describes the amount chip', () => {
    seedSelfUser(selfUser);
    openShortForm();

    const noteId = currencyChip().getAttribute('aria-describedby');
    expect(noteId).not.toBeNull();
    const note = document.getElementById(noteId ?? '');
    expect(note?.textContent).toMatch(/^Your (last selected|default) currency/);
});

test('#1025 EXP-074 the amount error takes the place of the currency note and gives it back', () => {
    seedSelfUser(selfUser);
    openShortForm();
    const amountInput = screen.getByRole('textbox', { name: 'Amount' });
    const noteText = /^Your (last selected|default) currency/;

    expect(screen.getByText(noteText)).toBeTruthy();

    fireEvent.focus(amountInput);
    fireEvent.blur(amountInput, {
        relatedTarget: screen.getByRole('textbox', { name: 'Description' }),
    });

    // One caption slot: the error replaces the note, and the chip no longer points at it.
    expect(screen.getByRole('alert').textContent).toBe('Enter an amount greater than zero.');
    expect(screen.queryByText(noteText)).toBeNull();
    expect(currencyChip().getAttribute('aria-describedby')).toBeNull();

    enterAmount('5');
    expect(screen.queryByRole('alert')).toBeNull();
    const noteId = currencyChip().getAttribute('aria-describedby');
    expect(document.getElementById(noteId ?? '')?.textContent).toMatch(noteText);
});

test('EXP-074 on the short form a manual currency pick removes the note', () => {
    seedSelfUser(selfUser);
    openShortForm();
    expect(currencyChip().getAttribute('aria-describedby')).not.toBeNull();

    act(() => {
        useExpenseModalStore.getState().setCurrency('JPY');
    });

    expect(currencyChip().getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText(/^Your (last selected|default) currency/)).toBeNull();
});

test.each([
    [
        'category',
        () => {
            const { category, setCategory } = useExpenseModalStore.getState();
            setCategory(category === 'food' ? 'other' : 'food');
        },
    ],
    ['date', () => useExpenseModalStore.getState().setDate(1_717_200_000)],
] as const)('EXP-075 a new expense with a changed %s asks to discard', async (_, change) => {
    const user = userEvent.setup();
    openShortForm();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(useExpenseModalStore.getState().isOpened).toBe(false);

    act(() => {
        useExpenseModalStore.getState().open();
    });
    act(change);
    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
});

test('EXP-075 with category selection skipped, More options holds only the date and Paid by stays', async () => {
    const user = userEvent.setup();
    seedSelfUser({ ...selfUser, settings: { ...selfUser.settings, skipCategory: true } });
    openShortForm();

    expect(screen.getByRole('button', { name: /^Paid by/ })).toBeTruthy();
    expect(moreOptionsRow().textContent).not.toContain('Category, date');
    expect(moreOptionsRow().textContent).toContain('Date');

    await user.click(moreOptionsRow());

    expect(screen.queryByRole('button', { name: /^Category/ })).toBeNull();
    expect(screen.getByLabelText('Date')).toBeTruthy();
});

// KB NET-009 (#1293, i1140 board b): "Add as new" shows every prefilled field.
const openRecreateForm = (storedChoice: boolean | null) => {
    if (storedChoice === null) {
        LocalStorage.remove(LS_KEY_EXPENSE_MORE_OPTIONS);
    } else {
        LocalStorage.set(LS_KEY_EXPENSE_MORE_OPTIONS, storedChoice);
    }
    seedGroupsList([tripGroup]);
    useExpenseModalStore.getState().openRecreate(
        {
            groupId: tripGroup.id,
            description: 'Dinner at Taberna',
            amount: fromUnits(1_200_000n, currencyCode('USD')),
            date: 1_717_200_000,
            payerId: creator.id,
            participantIds: [creator.id, member.id],
            category: 'food',
            sharingMode: { type: 'AUTO' },
        },
        'op-recreate',
    );
    return renderAt('/group/group-1');
};

test.each([
    ['no kept choice', null],
    ['a kept closed choice', false],
] as const)(
    'NET-009 "Add as new" opens with More options open and Category and Date shown (%s)',
    (_, storedChoice) => {
        openRecreateForm(storedChoice);

        const more = moreOptionsRow();
        expect(more.getAttribute('aria-expanded')).toBe('true');
        expect(more.textContent).toContain('Fewer options');
        expect(screen.getByRole('button', { name: /^Category/ })).toBeTruthy();
        expect(screen.getByLabelText('Date')).toBeTruthy();
        expect(screen.getByRole('button', { name: /^Paid by/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /^Split/ })).toBeTruthy();
        // The opening does not change the choice kept on the device.
        expect(localStorage.getItem(LS_KEY_EXPENSE_MORE_OPTIONS)).toBe(
            storedChoice === null ? null : String(storedChoice),
        );
        // NET-009 / AGENTS 22: nothing is focused on open, so no keyboard.
        expect(document.activeElement?.tagName).not.toBe('INPUT');
    },
);

test('NET-009 a recreate that starts while the short form is shown opens More options', () => {
    openShortForm();
    expect(moreOptionsRow().getAttribute('aria-expanded')).toBe('false');

    act(() => {
        useExpenseModalStore.setState({ recreatedOpId: 'op-recreate' });
    });

    expect(moreOptionsRow().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^Category/ })).toBeTruthy();
    expect(localStorage.getItem(LS_KEY_EXPENSE_MORE_OPTIONS)).toBeNull();
});

// KB USR-117..USR-119 (#140, p140-Form-Phone): the form tip, the How it works sheet and the
// helper lines of the Paid by and Split sheets.
const TIP_TITLE = 'Who paid and who shares';
const HELP_TITLE = 'Paid by and Split';

const tipTitle = () => screen.queryByText(TIP_TITLE);

const openShortFormSignedIn = () => {
    clearExpenseFormTip(selfUser.id);
    seedSelfUser(selfUser);
    return openShortForm();
};

const helpDialog = () => screen.getByRole('dialog', { name: HELP_TITLE });

test('USR-117 a new expense shows the tip under Paid by and Split, naming the defaults', () => {
    openShortFormSignedIn();

    const title = tipTitle();
    expect(title).not.toBeNull();
    expect(
        screen.getByText(
            'Set now: you paid, everyone shares equally. If it was different, change it above.',
        ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'How it works' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide tip' })).toBeTruthy();
    // Under the Paid by and Split rows.
    const split = screen.getByRole('button', { name: /^Split/ });
    expect(
        split.compareDocumentPosition(title as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Part of the form from the start: no live region, nothing focused.
    expect(title?.closest('[role="status"]')).toBeNull();
    expect(document.activeElement?.tagName).not.toBe('INPUT');
    clearExpenseFormTip(selfUser.id);
});

test('USR-117 closing the tip hides it for good on this device', async () => {
    const user = userEvent.setup();
    const view = openShortFormSignedIn();

    await user.click(screen.getByRole('button', { name: 'Hide tip' }));

    expect(tipTitle()).toBeNull();
    expect(getExpenseFormTip(selfUser.id).isDismissed).toBe(true);

    view.unmount();
    renderAt('/group/group-1');
    expect(tipTitle()).toBeNull();
    clearExpenseFormTip(selfUser.id);
});

test('USR-117 the tip is gone once three new expenses were saved on this device', () => {
    clearExpenseFormTip(selfUser.id);
    setExpenseFormTip(selfUser.id, { savedCount: 2, isDismissed: false });
    seedSelfUser(selfUser);
    const view = openShortForm();
    expect(tipTitle()).not.toBeNull();
    view.unmount();

    setExpenseFormTip(selfUser.id, { savedCount: 3, isDismissed: false });
    renderAt('/group/group-1');
    expect(tipTitle()).toBeNull();
    clearExpenseFormTip(selfUser.id);
});

test('USR-117 editing an existing expense shows no tip', () => {
    clearExpenseFormTip(selfUser.id);
    seedSelfUser(selfUser);
    openEdit();
    renderEdit();

    expect(screen.getByText('Edit expense')).toBeTruthy();
    expect(tipTitle()).toBeNull();
});

test('USR-118 How it works opens the help sheet: the picture, three terms; closing returns to the tip and keeps the values', async () => {
    const user = userEvent.setup();
    openShortFormSignedIn();
    enterAmount('42');
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), {
        target: { value: 'Taxi' },
    });

    const opener = screen.getByRole('button', { name: 'How it works' });
    await user.click(opener);

    const dialog = helpDialog();
    const scene = within(dialog).getByTestId('expense-help-scene');
    expect(scene.getAttribute('aria-hidden')).toBe('true');
    const terms = within(dialog).getAllByRole('listitem');
    expect(terms.map(term => term.textContent)).toEqual([
        '1Paid byWho paid the bill. One person for now.',
        '2SplitWho shares it, and how: equally or not.',
        '3BalancesChipIn counts who owes whom. Fewest payments.',
    ]);
    // The picture is at the top, apart from any amount.
    expect(
        scene.compareDocumentPosition(terms[0] as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(document.activeElement?.tagName).not.toBe('INPUT');

    await user.click(within(dialog).getByRole('button', { name: 'Got it' }));

    await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: HELP_TITLE })).toBeNull();
    });
    expect(document.activeElement).toBe(opener);
    expect(useExpenseModalStore.getState().amount).toBe('42');
    expect(useExpenseModalStore.getState().description).toBe('Taxi');
    clearExpenseFormTip(selfUser.id);
});

test.each([
    ['Paid by', /^Paid by/, 'Who paid the bill?'],
    ['Split', /^Split/, 'Who shares it, and how.'],
] as const)(
    'USR-119 USR-118 the %s sheet shows one helper line and an info button that opens How it works',
    async (title, row, helper) => {
        const user = userEvent.setup();
        openShortFormSignedIn();

        await user.click(screen.getByRole('button', { name: row }));

        const sheet = screen.getByRole('dialog', { name: title });
        expect(within(sheet).getByText(helper)).toBeTruthy();
        // The helper line describes the sheet; nothing takes a text field's focus on open.
        expect(sheet.getAttribute('aria-describedby')).toBe(within(sheet).getByText(helper).id);
        expect(document.activeElement?.tagName).not.toBe('INPUT');
        // No several-payers placeholder or example.
        expect(within(sheet).queryByText(/several/i)).toBeNull();

        const info = within(sheet).getByRole('button', { name: 'How it works' });
        await user.click(info);
        expect(helpDialog()).toBeTruthy();

        await user.click(within(helpDialog()).getByRole('button', { name: 'Close' }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog', { name: HELP_TITLE })).toBeNull();
        });
        // Back on the sheet it was opened from, on its info button.
        expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
        expect(document.activeElement).toBe(info);

        // Escape over the sheet closes only the help sheet.
        await user.click(info);
        expect(helpDialog()).toBeTruthy();
        await user.keyboard('{Escape}');
        await waitFor(() => {
            expect(screen.queryByRole('dialog', { name: HELP_TITLE })).toBeNull();
        });
        expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
        expect(screen.getByRole('dialog', { name: 'New expense' })).toBeTruthy();
        expect(document.activeElement).toBe(info);
        clearExpenseFormTip(selfUser.id);
    },
);

test('USR-111 a form open by itself (a reopened draft) waits while a first-run step is open', () => {
    useOnboardingStore.getState().setIsOpen(true);
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <AddExpenseModal />
        </MemoryRouter>,
        ratesClient(),
    );

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useExpenseModalStore.getState().isOpened).toBe(true);

    act(() => {
        useOnboardingStore.getState().setIsOpen(false);
    });

    expect(screen.getByRole('dialog')).toBeTruthy();
});
