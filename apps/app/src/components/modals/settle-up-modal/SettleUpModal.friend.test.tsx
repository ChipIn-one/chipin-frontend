import { PROP_COLOR } from '@chipin/tokens/theme';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import type { Balance } from 'entities/balance';
import type { SettlementDraft } from 'entities/ledger';
import { toast } from 'helpers/toast';
import { currencyCode, fromUnits, type Money } from 'shared/money';
import { getOrThrow } from 'test/getOrThrow';
import { seedSelfUser } from 'test/selfUserSeed';

import { SettleUpModal } from './SettleUpModal';

// The settle-up primary with a valid amount: "Record <amount>" (owner Q5, #1010).
const RECORD_AMOUNT = /^friends:settleUp\.recordAmount:/;

vi.mock('react-i18next', () => ({
    // The settle-up primary (#1010): "Record <amount>", the amount drawn by `Amount`.
    Trans: ({
        i18nKey,
        components,
    }: {
        i18nKey: string;
        components?: { amount?: React.ReactNode };
    }) => (
        <>
            {`${i18nKey}:`}
            {components?.amount}
        </>
    ),
    useTranslation: () => ({
        t: (key: string, options?: { name?: string; amount?: string; currency?: string }) => {
            if (options?.amount) {
                return `${key}:${options.amount} ${options.currency ?? ''}`;
            }
            return options?.name ? `${key}:${options.name}` : key;
        },
        // The AmountField shows the amount with the locale decimal separator.
        i18n: { resolvedLanguage: 'en' },
    }),
}));

// An amount written as a ledger decimal of scale 4 ("-24.5678" → -245_678n).
const money = (decimal: string, currency = 'USD'): Money => {
    const [integer = '0', fraction = ''] = decimal.split('.');

    return fromUnits(BigInt(`${integer}${fraction.padEnd(4, '0')}`), currencyCode(currency));
};

const balance = (net: string, currency = 'USD'): Balance => ({ net: money(net, currency) });

const FULL_SETTLEMENT_HINT = 'friends:settleUp.fullSettlementHint:';
// The AmountField's own captions (its `max` is the debt), drawn by the mocked `Trans`.
const REMAINING_HINT = 'field.amount.remaining:';
const OVER_DEBT_ERROR = 'field.amount.overMax:';

// The Full / Half / Other amount SegmentedControl (#1009): radio items.
const preset = (name: 'full' | 'half' | 'otherAmount') =>
    screen.getByRole('radio', { name: `friends:settleUp.${name}` });

// The "Will be settled in full" caption under the field, drawn by the mocked `Trans` (#1210).
const fullSettlementHint = () => {
    const hint = screen.queryByText(FULL_SETTLEMENT_HINT, { exact: false });
    return hint ? (hint.closest('[id]') ?? hint) : null;
};

// The "Remaining after this" hint under the field (it describes the field).
const remainingHint = () => {
    const hint = screen.getByText(REMAINING_HINT, { exact: false });
    return hint.closest('[id]') ?? hint;
};

// The amount field's currency chip: a button opening the picker of the debt currencies (#1009).
const currencyChip = () => screen.getByRole('button', { name: 'field.amount.currency' });

// With no amount that can be sent the primary keeps the plain verb ("Record payment").
const recordWithoutAmount = () =>
    screen.getByRole('button', { name: 'friends:settleUp.recordPayment' });

vi.mock('helpers/toast', () => ({
    toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const currentUser = {
    id: 'user-1',
    email: 'alice@example.com',
    displayName: 'Alice',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token-user',
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '12h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
    createdAt: 1,
    updatedAt: 1,
} satisfies SelfUser;

const friend = {
    id: 'user-2',
    email: 'bob@example.com',
    displayName: 'Bob Builder',
    firstName: 'Bob',
    lastName: 'Builder',
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

beforeEach(() => {
    vi.clearAllMocks();
    seedSelfUser(currentUser);
});

test('#1010 Settle up is a Sheet titled "Settle up" with one primary and no Cancel', () => {
    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={vi.fn()}
        />,
    );

    expect(screen.getByRole('dialog', { name: 'friends:settleUp.title' })).toBeTruthy();
    expect(
        screen.getByRole('button', { name: 'friends:settleUp.recordAmount:100 USD' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'common:buttons.cancel' })).toBeNull();
    expect(screen.getByRole('button', { name: 'buttons.close' })).toBeTruthy();
});

test('provides an accessible dialog description', () => {
    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={vi.fn()}
        />,
    );

    const dialog = screen.getByRole('dialog');
    const descriptionId = dialog.getAttribute('aria-describedby');

    expect(descriptionId).not.toBeNull();
    expect(document.getElementById(descriptionId ?? '')?.textContent).toBe(
        'friends:settleUp.noMoneyMoves',
    );
});

test('renders amounts with two-digit precision and prefills the debt rounded to minor units', () => {
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-24.5678', 'BZD')]}
            initialCurrency="BZD"
            onSubmit={vi.fn()}
        />,
    );

    const amountInput = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    expect(amountInput).toHaveProperty('value', '24.57');
    expect(screen.getByText('24.57 BZD', { selector: '[data-debt-summary] *' })).toBeTruthy();
    // #1010: the primary states the amount it records.
    expect(
        screen.getByRole('button', { name: 'friends:settleUp.recordAmount:24.57 BZD' }),
    ).toBeTruthy();

    return user
        .clear(amountInput)
        .then(() => user.type(amountInput, '4'))
        .then(() => {
            expect(screen.getByText('20.57 BZD')).toBeTruthy();
            // The primary follows the amount.
            expect(
                screen.getByRole('button', { name: 'friends:settleUp.recordAmount:4 BZD' }),
            ).toBeTruthy();
        });
});

test('allows editing the prefilled amount', () => {
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-30.1234', 'EUR')]}
            initialCurrency="EUR"
            onSubmit={vi.fn()}
        />,
    );

    const amountInput = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    return user
        .click(amountInput)
        .then(() => user.click(amountInput))
        .then(() => user.keyboard('{End}{Backspace}'))
        .then(() => {
            expect(amountInput).toHaveProperty('value', '30.1');
        });
});

test('SET-003 prevents submitting more than the selected backend balance', () => {
    const onSubmit = vi.fn<(params: SettlementDraft) => Promise<void>>();
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={onSubmit}
        />,
    );

    const amountInput = screen.getByRole('textbox');

    return user
        .clear(amountInput)
        .then(() => user.type(amountInput, '100.01'))
        .then(() => {
            // No amount that can be sent: the primary keeps the plain verb, disabled.
            expect(recordWithoutAmount()).toHaveProperty('disabled', true);
        });
});

test('shows compact debt context and the remaining amount for a partial payment', () => {
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={vi.fn()}
        />,
    );

    const amountInput = screen.getByRole('textbox');

    const debtSummary = screen
        .getByText('friends:settleUp.youOwe:Bob Builder')
        .closest('[data-debt-summary]');

    expect(debtSummary?.textContent).toContain('100 USD');
    expect(screen.queryByText('friends:settleUp.you')).toBeNull();

    return user
        .clear(amountInput)
        .then(() => user.type(amountInput, '40'))
        .then(() => {
            // #1009: the field's "Remaining after this" hint replaces the remaining-debt card.
            const hint = remainingHint();

            expect(hint.textContent).toBe(`${REMAINING_HINT}60 USD`);
            expect(amountInput.getAttribute('aria-describedby')).toBe(hint.id);
            expect(screen.queryByText('friends:settleUp.debtWillBeSettled')).toBeNull();
        });
});

test('shows that the debt will be settled when the full amount is entered', () => {
    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={vi.fn()}
        />,
    );

    const settledStatus = screen.getByText('friends:settleUp.debtWillBeSettled');

    expect(settledStatus.getAttribute('data-accent-color')).toBe(PROP_COLOR.success);
    expect(settledStatus.parentElement?.querySelector('svg')).not.toBeNull();
});

test('#481 the debt summary and the Full prefill agree for a 0-decimal currency', () => {
    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-10.4', 'JPY')]}
            initialCurrency="JPY"
            onSubmit={vi.fn()}
        />,
    );

    const debtSummary = screen
        .getByText('friends:settleUp.youOwe:Bob Builder')
        .closest('[data-debt-summary]');

    expect(screen.getByRole('textbox')).toHaveProperty('value', '10');
    expect(debtSummary?.textContent).toContain('10 JPY');
    expect(debtSummary?.textContent).not.toMatch(/10[.,]\d/);
});

test('updates the amount, context, and remaining debt when the currency changes', () => {
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-100', 'USD'), balance('-30', 'EUR')]}
            initialCurrency="USD"
            onSubmit={vi.fn()}
        />,
    );

    return user
        .click(currencyChip())
        .then(() => user.click(screen.getByRole('option', { name: /^EUR/ })))
        .then(() => {
            expect(screen.getByRole('textbox')).toHaveProperty('value', '30');
            expect(
                screen
                    .getByText('friends:settleUp.youOwe:Bob Builder')
                    .closest('[data-debt-summary]')?.textContent,
            ).toContain('30 EUR');
            expect(screen.getByText('friends:settleUp.debtWillBeSettled')).toBeTruthy();
        });
});

test('submits a partial payment through the provided action and closes after success', () => {
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockResolvedValue(undefined);
    const onOpenChange = vi.fn<(isOpen: boolean) => void>();
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={onOpenChange}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={onSubmit}
        />,
    );

    const amountInput = screen.getByRole('textbox');

    return user
        .clear(amountInput)
        .then(() => user.type(amountInput, '40'))
        .then(() => user.click(screen.getByRole('button', { name: RECORD_AMOUNT })))
        .then(() => {
            expect(onSubmit).toHaveBeenCalledWith({
                fromUserId: currentUser.id,
                toUserId: friend.id,
                amount: money('40'),
            });
            expect(onOpenChange).toHaveBeenCalledWith(false);
        });
});

test('closes and shows success when the backend mutation succeeds', () => {
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockResolvedValue(undefined);
    const onOpenChange = vi.fn<(isOpen: boolean) => void>();
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={onOpenChange}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={onSubmit}
        />,
    );

    return user.click(screen.getByRole('button', { name: RECORD_AMOUNT })).then(() => {
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(toast.success).toHaveBeenCalledWith('toasts:settlement.created');
        expect(toast.warning).not.toHaveBeenCalled();
    });
});

test('keeps the modal open when the provided action rejects', () => {
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockRejectedValue(new Error('Settlement failed'));
    const onOpenChange = vi.fn<(isOpen: boolean) => void>();
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={onOpenChange}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={onSubmit}
        />,
    );

    return user.click(screen.getByRole('button', { name: RECORD_AMOUNT })).then(() => {
        expect(onSubmit).toHaveBeenCalledOnce();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(toast.error).toHaveBeenCalledWith('toasts:common.requestFailed');
    });
});

const renderFriendSettleUp = (
    onSubmit = vi.fn<(params: SettlementDraft) => Promise<void>>(),
    balances = [balance('-24.5678', 'BZD')],
) =>
    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={balances}
            initialCurrency={getOrThrow(balances, 0).net.currency}
            onSubmit={onSubmit}
        />,
    );

test('#1123 opening Settle up focuses no text field: the keyboard opens on a tap', async () => {
    renderFriendSettleUp();

    const dialog = screen.getByRole('dialog');
    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).not.toBe(input);
    expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
    expect(document.activeElement).not.toBeInstanceOf(HTMLTextAreaElement);
});

test('#1009 Full is the default preset of Full, Half and Other amount; the field shows the debt', () => {
    renderFriendSettleUp();

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });
    const presets = screen.getByRole('radiogroup', { name: 'friends:settleUp.amountPresets' });

    expect(input).toHaveProperty('value', '24.57');
    expect(input.getAttribute('inputmode')).toBe('decimal');
    expect(within(presets).getAllByRole('radio')).toEqual([
        preset('full'),
        preset('half'),
        preset('otherAmount'),
    ]);
    expect(preset('full').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('friends:settleUp.debtWillBeSettled')).toBeTruthy();
    expect(screen.queryByText(REMAINING_HINT, { exact: false })).toBeNull();
});

test('#1009 Other amount focuses the field with its amount selected, so typing replaces it', async () => {
    const user = userEvent.setup();

    renderFriendSettleUp(undefined, [balance('-45')]);

    const input = screen.getByRole<HTMLInputElement>('textbox', {
        name: 'friends:settleUp.paymentAmount',
    });

    await user.click(preset('otherAmount'));
    expect(document.activeElement).toBe(input);
    expect(preset('otherAmount').getAttribute('aria-checked')).toBe('true');
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe('45'.length);

    await user.keyboard('33');
    expect(input.value).toBe('33');
    expect(remainingHint().textContent).toBe(`${REMAINING_HINT}12 USD`);
    expect(
        screen.getByRole('button', { name: 'friends:settleUp.recordAmount:33 USD' }),
    ).toBeTruthy();
});

test('#1009 arrow keys keep the focus in the presets; Enter or Space on Other amount focuses the field', async () => {
    const user = userEvent.setup();

    renderFriendSettleUp(undefined, [balance('-45')]);

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    await user.click(preset('full'));
    expect(document.activeElement).toBe(preset('full'));
    await user.keyboard('{ArrowRight}{ArrowRight}');

    // An arrow key moves through the radio group only: the focus never jumps into the field.
    expect(document.activeElement).toBe(preset('otherAmount'));

    await user.keyboard('{Enter}');
    expect(preset('otherAmount').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(input);

    await user.click(preset('half'));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(preset('otherAmount'));
    await user.keyboard(' ');
    expect(preset('otherAmount').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(input);
});

test('#1009 Other amount picked by a click alone focuses the field', () => {
    renderFriendSettleUp(undefined, [balance('-45')]);

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    // No pointerdown or key first: the value change itself moves the focus.
    fireEvent.click(preset('otherAmount'));

    expect(preset('otherAmount').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(input);
});

test('#1009 with one currency the chip is static; with more it opens their picker and a pick resets to Full', async () => {
    const user = userEvent.setup();
    const view = renderFriendSettleUp(undefined, [balance('-45')]);

    expect(screen.queryByRole('button', { name: 'field.amount.currency' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    view.unmount();

    renderFriendSettleUp(undefined, [balance('-100', 'USD'), balance('-30', 'EUR')]);

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    // The separate currency picker row is gone: the chip is the only entry.
    expect(screen.queryByRole('combobox')).toBeNull();
    await user.click(preset('half'));
    expect(input).toHaveProperty('value', '50');

    // While the picker sheet is open the form under it is hidden from the tree: keep the chip.
    const chip = currencyChip();
    await user.click(chip);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('option', { name: /^USD/ })).toBeTruthy();
    await user.click(screen.getByRole('option', { name: /^EUR/ }));

    expect(input).toHaveProperty('value', '30');
    expect(preset('full').getAttribute('aria-checked')).toBe('true');
    expect(currencyChip().textContent).toContain('EUR');
    expect(document.activeElement).toBe(currencyChip());
});

test('#1009 typing an amount picks Other amount', async () => {
    const user = userEvent.setup();

    renderFriendSettleUp(undefined, [balance('-45')]);

    await user.click(screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' }));
    await user.keyboard('20');

    expect(preset('otherAmount').getAttribute('aria-checked')).toBe('true');
    expect(preset('full').getAttribute('aria-checked')).toBe('false');
});

test('selects the amount on tap so typing replaces it', () => {
    const user = userEvent.setup();

    renderFriendSettleUp();

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    return user
        .click(input)
        .then(() => {
            expect(input).toHaveProperty('selectionStart', 0);
            expect(input).toHaveProperty('selectionEnd', '24.57'.length);
            return user.keyboard('5');
        })
        .then(() => {
            expect(input).toHaveProperty('value', '5');
        });
});

test('keeps the caret after the user has tapped and typed into the amount', () => {
    const user = userEvent.setup();

    renderFriendSettleUp();

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    return user
        .click(input)
        .then(() => user.keyboard('40'))
        .then(() => {
            expect(input).toHaveProperty('value', '40');
            return user.click(input);
        })
        .then(() => user.keyboard('5'))
        .then(() => {
            expect(input).toHaveProperty('value', '405');
        });
});

test('selects the amount again when the field regains focus', () => {
    const user = userEvent.setup();

    renderFriendSettleUp();

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    return user
        .click(preset('half'))
        .then(() => user.click(input))
        .then(() => user.keyboard('7'))
        .then(() => {
            expect(input).toHaveProperty('value', '7');
        });
});

test('keeps the debt summary amount as plain text', () => {
    renderFriendSettleUp();

    const debtSummary = screen
        .getByText('friends:settleUp.youOwe:Bob Builder')
        .closest('[data-debt-summary]');

    expect(debtSummary?.textContent).toContain('24.57 BZD');
    expect(debtSummary?.querySelector('button')).toBeNull();
    // The only button that names the amount is the primary that records it (#1010).
    expect(screen.getAllByRole('button', { name: /24.57 BZD/ })).toEqual([
        screen.getByRole('button', { name: 'friends:settleUp.recordAmount:24.57 BZD' }),
    ]);
});

test('#1009 Full restores the full debt after a typed amount', () => {
    const user = userEvent.setup();

    renderFriendSettleUp();

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    return user
        .click(input)
        .then(() => user.keyboard('4'))
        .then(() => {
            expect(input).toHaveProperty('value', '4');
            return user.click(preset('full'));
        })
        .then(() => {
            expect(input).toHaveProperty('value', '24.57');
            expect(preset('full').getAttribute('aria-checked')).toBe('true');
            expect(screen.getByText('friends:settleUp.debtWillBeSettled')).toBeTruthy();
            expect(fullSettlementHint()?.textContent).toBe(`${FULL_SETTLEMENT_HINT}24.57 BZD`);
        });
});

test('#1009 Half submits half of the debt and shows the remaining hint', () => {
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderFriendSettleUp(onSubmit, [balance('-100', 'USD')]);

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    return user
        .click(preset('half'))
        .then(() => {
            expect(input).toHaveProperty('value', '50');
            expect(remainingHint().textContent).toBe(`${REMAINING_HINT}50 USD`);
            return user.click(screen.getByRole('button', { name: RECORD_AMOUNT }));
        })
        .then(() => {
            expect(onSubmit).toHaveBeenCalledWith({
                fromUserId: currentUser.id,
                toUserId: friend.id,
                amount: money('50'),
            });
        });
});

test('Half of a debt below one minor unit is one minor unit, which settles it in full', () => {
    const user = userEvent.setup();

    renderFriendSettleUp(undefined, [balance('-0.0003', 'BZD')]);

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    return user.click(preset('half')).then(() => {
        expect(input).toHaveProperty('value', '0.01');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(fullSettlementHint()?.textContent).toBe(`${FULL_SETTLEMENT_HINT}< 0.01 BZD`);
        expect(screen.getByRole('button', { name: RECORD_AMOUNT })).toHaveProperty(
            'disabled',
            false,
        );
    });
});

test('resets a quick-picked amount to the full debt when the currency changes', () => {
    const user = userEvent.setup();

    renderFriendSettleUp(undefined, [balance('-100', 'USD'), balance('-30', 'EUR')]);

    const input = screen.getByRole('textbox', { name: 'friends:settleUp.paymentAmount' });

    return user
        .click(preset('half'))
        .then(() => {
            expect(input).toHaveProperty('value', '50');
            return user.click(currencyChip());
        })
        .then(() => user.click(screen.getByRole('option', { name: /^EUR/ })))
        .then(() => {
            expect(input).toHaveProperty('value', '30');
            expect(preset('full').getAttribute('aria-checked')).toBe('true');
            return user.click(preset('half'));
        })
        .then(() => {
            expect(input).toHaveProperty('value', '15');
        });
});

test('submits only once while an earlier settlement request is pending', () => {
    let onResolve: (() => void) | undefined;
    const pendingRequest = new Promise<void>(resolve => {
        onResolve = resolve;
    });
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockReturnValue(pendingRequest);
    const onOpenChange = vi.fn<(isOpen: boolean) => void>();
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={onOpenChange}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={onSubmit}
        />,
    );

    const submit = screen.getByRole('button', { name: RECORD_AMOUNT });

    return user
        .click(submit)
        .then(() => {
            expect(submit.getAttribute('aria-disabled')).toBe('true');
            expect(onSubmit).toHaveBeenCalledOnce();
            return user.click(submit);
        })
        .then(() => {
            expect(onSubmit).toHaveBeenCalledOnce();
            expect(onOpenChange).not.toHaveBeenCalledWith(false);
            onResolve?.();
            return pendingRequest;
        })
        .then(() => {
            expect(onOpenChange).toHaveBeenCalledWith(false);
        });
});

test('re-enables payment after rejection so the user can retry', () => {
    let onReject: ((reason: Error) => void) | undefined;
    const pendingRequest = new Promise<void>((_resolve, reject) => {
        onReject = reject;
    });
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockReturnValueOnce(pendingRequest)
        .mockResolvedValueOnce(undefined);
    const user = userEvent.setup();

    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={vi.fn()}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={onSubmit}
        />,
    );

    const submit = screen.getByRole('button', { name: RECORD_AMOUNT });

    return user
        .click(submit)
        .then(() => {
            expect(submit.getAttribute('aria-disabled')).toBe('true');
            onReject?.(new Error('Request failed'));
            return waitFor(() => {
                expect(submit.hasAttribute('aria-disabled')).toBe(false);
            });
        })
        .then(() => user.click(submit))
        .then(() => {
            expect(onSubmit).toHaveBeenCalledTimes(2);
        });
});

const recordPayment = () => screen.getByRole('button', { name: RECORD_AMOUNT });

test('prefills the debt rounded to minor units and sends the exact debt (spec 03 §4.5)', () => {
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderFriendSettleUp(onSubmit, [balance('-3.3333')]);

    expect(screen.getByRole('textbox')).toHaveProperty('value', '3.33');
    expect(fullSettlementHint()?.textContent).toBe(`${FULL_SETTLEMENT_HINT}3.33 USD`);

    return user.click(recordPayment()).then(() => {
        expect(onSubmit).toHaveBeenCalledWith({
            fromUserId: currentUser.id,
            toUserId: friend.id,
            amount: money('3.3333'),
        });
    });
});

test('the full-settlement caption gives way to the remaining hint for a partial payment', () => {
    const user = userEvent.setup();

    renderFriendSettleUp(undefined, [balance('-3.3333')]);

    const input = screen.getByRole('textbox');
    const caption = `${FULL_SETTLEMENT_HINT}3.33 USD`;

    expect(fullSettlementHint()?.textContent).toBe(caption);
    expect(input.getAttribute('aria-describedby')).toBe(fullSettlementHint()?.id);

    return user
        .clear(input)
        .then(() => user.type(input, '3.32'))
        .then(() => {
            expect(fullSettlementHint()).toBeNull();
            expect(remainingHint().textContent).toBe(`${REMAINING_HINT}0.01 USD`);
            expect(input.getAttribute('aria-describedby')).toBe(remainingHint().id);
            return user.clear(input);
        })
        .then(() => user.type(input, '3.34'))
        .then(() => {
            // Less than one minor unit above the 3.3333 debt is the debt itself: no error.
            expect(fullSettlementHint()?.textContent).toBe(caption);
            expect(screen.queryByRole('alert')).toBeNull();
            expect(recordPayment()).toHaveProperty('disabled', false);
        });
});

test('a debt below one minor unit shows "< 0.01", prefills 0.01 and sends exactly 0.0040', () => {
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderFriendSettleUp(onSubmit, [balance('-0.0040')]);

    expect(
        screen.getByText('friends:settleUp.youOwe:Bob Builder').closest('[data-debt-summary]')
            ?.textContent,
    ).toContain('< 0.01 USD');
    expect(screen.getByRole('textbox')).toHaveProperty('value', '0.01');
    expect(fullSettlementHint()?.textContent).toBe(`${FULL_SETTLEMENT_HINT}< 0.01 USD`);

    return user.click(recordPayment()).then(() => {
        expect(onSubmit).toHaveBeenCalledWith({
            fromUserId: currentUser.id,
            toUserId: friend.id,
            amount: money('0.0040'),
        });
    });
});

test('SET-003 #1009 an input above the debt by a minor unit or more shows the error and disables the payment', () => {
    const onSubmit = vi.fn<(params: SettlementDraft) => Promise<void>>();
    const user = userEvent.setup();

    renderFriendSettleUp(onSubmit, [balance('-3.3333')]);

    const input = screen.getByRole('textbox');

    return user
        .clear(input)
        .then(() => user.type(input, '3.35'))
        .then(() => {
            expect(recordWithoutAmount()).toHaveProperty('disabled', true);
            expect(fullSettlementHint()).toBeNull();
            // Shown as you type: the limit is known (Flow-SettleUp-Phone b3).
            const alert = screen.getByRole('alert');

            expect(alert.textContent).toBe(`${OVER_DEBT_ERROR}3.33 USD`);
            expect(input.getAttribute('aria-invalid')).toBe('true');
            expect(input.getAttribute('aria-describedby')).toBe(`${input.id}-error`);
            expect(screen.queryByText(REMAINING_HINT, { exact: false })).toBeNull();
            return user.click(recordWithoutAmount());
        })
        .then(() => {
            expect(onSubmit).not.toHaveBeenCalled();
        });
});

test('the field refuses more fraction digits than the currency has, so 0.0000001 is never sent', () => {
    const onSubmit = vi.fn<(params: SettlementDraft) => Promise<void>>();
    const user = userEvent.setup();

    renderFriendSettleUp(onSubmit, [balance('-100')]);

    const input = screen.getByRole('textbox');

    return user
        .clear(input)
        .then(() => user.type(input, '0.0000001'))
        .then(() => {
            expect(input).toHaveProperty('value', '0.00');
            expect(screen.queryByRole('alert')).toBeNull();
            expect(recordWithoutAmount()).toHaveProperty('disabled', true);
            return user.click(recordWithoutAmount());
        })
        .then(() => {
            expect(onSubmit).not.toHaveBeenCalled();
        });
});

test('a JPY amount takes no fraction digits and no decimal separator (#706)', () => {
    const user = userEvent.setup();

    renderFriendSettleUp(undefined, [balance('-10.4000', 'JPY')]);

    const input = screen.getByRole('textbox');

    expect(input).toHaveProperty('value', '10');

    return user
        .clear(input)
        .then(() => user.type(input, '9.5'))
        .then(() => {
            expect(input).toHaveProperty('value', '95');
            return user.clear(input);
        })
        .then(() => user.type(input, '9,'))
        .then(() => {
            expect(input).toHaveProperty('value', '9');
            expect(recordPayment()).toHaveProperty('disabled', false);
        });
});

test('never sends the typed amount in another currency when the selected one disappears', () => {
    const onSubmit = vi.fn<(params: SettlementDraft) => Promise<void>>();
    const user = userEvent.setup();
    const props = {
        source: 'friend' as const,
        isOpened: true,
        onOpenChange: vi.fn(),
        friend,
        initialCurrency: 'USD',
        onSubmit,
    };
    const view = render(
        <SettleUpModal {...props} balances={[balance('-100'), balance('-30', 'EUR')]} />,
    );

    return user
        .clear(screen.getByRole('textbox'))
        .then(() => user.type(screen.getByRole('textbox'), '20'))
        .then(() => {
            view.rerender(<SettleUpModal {...props} balances={[balance('-30', 'EUR')]} />);

            expect(recordWithoutAmount()).toHaveProperty('disabled', true);
            return user.click(recordWithoutAmount());
        })
        .then(() => {
            expect(onSubmit).not.toHaveBeenCalled();
        });
});

test('#1010 while a payment is recorded the close control is disabled and Escape does not close', async () => {
    let onResolve: (() => void) | undefined;
    const pendingRequest = new Promise<void>(resolve => {
        onResolve = resolve;
    });
    const onOpenChange = vi.fn<(isOpen: boolean) => void>();
    const user = userEvent.setup();
    render(
        <SettleUpModal
            source="friend"
            isOpened
            onOpenChange={onOpenChange}
            friend={friend}
            balances={[balance('-100', 'USD')]}
            initialCurrency="USD"
            onSubmit={() => pendingRequest}
        />,
    );

    await user.click(screen.getByRole('button', { name: RECORD_AMOUNT }));

    expect(screen.getByRole('button', { name: 'buttons.close' })).toHaveProperty('disabled', true);
    await user.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();

    onResolve?.();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});

test('#1009 the primary is disabled while the amount is not positive', async () => {
    const onSubmit = vi.fn<(params: SettlementDraft) => Promise<void>>();
    const user = userEvent.setup();

    renderFriendSettleUp(onSubmit, [balance('-45')]);

    const input = screen.getByRole('textbox');

    await user.clear(input);
    expect(recordWithoutAmount()).toHaveProperty('disabled', true);

    await user.type(input, '0');
    expect(recordWithoutAmount()).toHaveProperty('disabled', true);
    expect(screen.queryByRole('alert')).toBeNull();

    await user.click(recordWithoutAmount());
    expect(onSubmit).not.toHaveBeenCalled();
});

test('#1009 Full of a sub-cent debt (3.3350 USD) fills 3.34 with no error and sends exactly 3.3350', async () => {
    const onSubmit = vi
        .fn<(params: SettlementDraft) => Promise<void>>()
        .mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderFriendSettleUp(onSubmit, [balance('-3.3350')]);

    const input = screen.getByRole('textbox');

    await user.click(preset('half'));
    expect(input).toHaveProperty('value', '1.67');
    expect(remainingHint().textContent).toBe(`${REMAINING_HINT}1.67 USD`);

    await user.click(preset('full'));
    expect(input).toHaveProperty('value', '3.34');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(REMAINING_HINT, { exact: false })).toBeNull();
    expect(fullSettlementHint()?.textContent).toBe(`${FULL_SETTLEMENT_HINT}3.34 USD`);

    await user.click(recordPayment());
    expect(onSubmit).toHaveBeenCalledWith({
        fromUserId: currentUser.id,
        toUserId: friend.id,
        amount: money('3.3350'),
    });
});

test.each([
    ['a zero-decimal currency', '-0.5', 'JPY', '1', '1 JPY'],
    ['a three-decimal currency', '-1.2345', 'KWD', '1.235', '1.235 KWD'],
])(
    '#1210 the full-settlement caption of %s shows the debt in minor units, as the Full prefill',
    (_, net, currency, prefill, shown) => {
        renderFriendSettleUp(undefined, [balance(net, currency)]);

        expect(screen.getByRole('textbox')).toHaveProperty('value', prefill);
        expect(fullSettlementHint()?.textContent).toBe(`${FULL_SETTLEMENT_HINT}${shown}`);
        expect(
            screen.getByText('friends:settleUp.youOwe:Bob Builder').closest('[data-debt-summary]')
                ?.textContent,
        ).toContain(shown);
    },
);
