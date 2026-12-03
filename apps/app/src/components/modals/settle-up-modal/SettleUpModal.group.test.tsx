import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import type { Group } from 'entities/groups';
import { currencyCode, fromUnits } from 'shared/money';
import { groupBalances } from 'test/groupFixtures';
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
        t: (key: string, options?: { name?: string }) =>
            options?.name ? `${key}:${options.name}` : key,
        // The AmountField shows the amount with the locale decimal separator.
        i18n: { resolvedLanguage: 'en' },
    }),
}));

// The settlement write (`useCreateSettlement`) is covered in `hooks/useLedgerMutations.test.tsx`.
const { createSettlement } = vi.hoisted(() => ({
    createSettlement: vi.fn<(params: { settlement: unknown }) => Promise<void>>(),
}));

vi.mock('hooks/useLedgerMutations', async importOriginal => ({
    ...(await importOriginal<typeof import('hooks/useLedgerMutations')>()),
    useCreateSettlement: () => ({ createSettlement, isPending: false }),
}));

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

const groupUser = {
    id: currentUser.id,
    email: currentUser.email,
    displayName: currentUser.displayName,
    picture: currentUser.picture,
    createdAt: currentUser.createdAt,
    updatedAt: currentUser.updatedAt,
};

const group: Group = {
    id: 'group-1',
    name: 'Weekend Trip',
    inviteToken: 'invite-token',
    description: null,
    creator: groupUser,
    members: [
        { user: groupUser, balancesByCurrency: {} },
        {
            user: {
                ...groupUser,
                id: 'user-2',
                displayName: 'Owed Person Full',
                firstName: 'Owed',
            },
            balancesByCurrency: groupBalances({ EUR: 25 }),
        },
        {
            user: {
                ...groupUser,
                id: 'user-3',
                displayName: 'Debtor Person Full',
                firstName: 'Debtor',
            },
            balancesByCurrency: groupBalances({
                USD: -823_226.67,
                EUR: -30.1234,
                BDT: -90,
                AFN: -6,
            }),
        },
    ],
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
};

beforeEach(() => {
    vi.clearAllMocks();
    seedSelfUser(currentUser);
});

test('disables the group settle-up trigger when every member is settled', () => {
    const settledGroup: Group = {
        ...group,
        members: group.members.map(member => ({ ...member, balancesByCurrency: {} })),
    };

    render(<SettleUpModal source="group" group={settledGroup} />);

    expect(screen.getByRole('button', { name: 'common:buttons.settleUp' })).toHaveProperty(
        'disabled',
        true,
    );
});

test('BAL-023: a settled member shows a non-interactive Settled badge, not a button', () => {
    const settledGroup: Group = {
        ...group,
        members: group.members.map(member => ({ ...member, balancesByCurrency: {} })),
    };

    render(<SettleUpModal source="group" group={settledGroup} memberId="user-2" />);

    expect(screen.getByText('group:page.balances.settledBadge')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
});

test('BAL-023: an open member flow stays open when its debt settles, then shows the badge', () => {
    const user = userEvent.setup();
    const view = render(<SettleUpModal source="group" group={group} memberId="user-2" />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() => {
            const dialog = screen.getByRole('dialog');
            const settledGroup: Group = {
                ...group,
                members: group.members.map(member => ({ ...member, balancesByCurrency: {} })),
            };

            view.rerender(<SettleUpModal source="group" group={settledGroup} memberId="user-2" />);

            expect(screen.getByRole('dialog')).toBe(dialog);
            expect(screen.queryByText('group:page.balances.settledBadge')).toBeNull();

            return user.click(screen.getByRole('button', { name: 'buttons.close' }));
        })
        .then(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
            expect(screen.getByText('group:page.balances.settledBadge')).toBeTruthy();
        });
});

test('renders the group header settle-up trigger as a secondary button', () => {
    render(<SettleUpModal source="group" group={group} />);

    const trigger = screen.getByRole('button', { name: 'common:buttons.settleUp' });

    expect(trigger.dataset.variant).toBe('secondary');
});

test('lists one row per group debt with display names and two-digit precision', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user.click(screen.getByRole('button', { name: 'common:buttons.settleUp' })).then(() => {
        const userDebtsHeading = screen.getByText('group:page.settleUp.youOwe');
        const userIsOwedHeading = screen.getByText('group:page.settleUp.owedToYou');

        expect(
            userDebtsHeading.compareDocumentPosition(userIsOwedHeading) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(screen.getAllByRole('button', { name: /Debtor Person Full/ })).toHaveLength(3);
        expect(screen.getByText('823.23K USD')).toBeTruthy();
        expect(screen.getByText('30.12 EUR')).toBeTruthy();
        expect(screen.queryByText('6 AFN')).toBeNull();
    });
});

test('uses summary formatting for the selected debt display', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() =>
            user.click(
                screen.getByRole('button', {
                    name: /Debtor Person Full.*823\.23K USD/,
                }),
            ),
        )
        .then(() => {
            expect(screen.getByText('823.23K USD')).toBeTruthy();
            expect(screen.getByRole('textbox')).toHaveProperty('value', '823226.67');
        });
});

test('toggles group debts beyond the first three rows within their section', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() => {
            const showMoreButton = screen.getByRole('button', {
                name: 'group:page.settleUp.showMore',
            });

            // The toggle is a full-width DS Button (`fullWidth`); jsdom applies no CSS Modules,
            // so its width is checked in owner QA.

            return user.click(showMoreButton);
        })
        .then(() => {
            expect(screen.getByText('6 AFN')).toBeTruthy();
            expect(screen.getAllByRole('button', { name: /Debtor/ })).toHaveLength(4);
            return user.click(screen.getByRole('button', { name: 'group:page.settleUp.showLess' }));
        })
        .then(() => {
            expect(screen.queryByText('6 AFN')).toBeNull();
            expect(screen.getAllByRole('button', { name: /Debtor/ })).toHaveLength(3);
        });
});

test('does not show an explanatory description above the group debt sections', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user.click(screen.getByRole('button', { name: 'common:buttons.settleUp' })).then(() => {
        expect(screen.queryByText('group:page.settleUp.chooseDebtDescription')).toBeNull();
    });
});

test('renders the group debt list as an accessible selection region', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user.click(screen.getByRole('button', { name: 'common:buttons.settleUp' })).then(() => {
        expect(
            screen.getByRole('region', {
                name: 'group:page.settleUp.chooseDebtTitle',
            }),
        ).toBeTruthy();
    });
});

test('#1010 keeps one scroll body for group debt selection: the Sheet body, no nested scroll area', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user.click(screen.getByRole('button', { name: 'common:buttons.settleUp' })).then(() => {
        const dialog = screen.getByRole('dialog');

        expect(dialog.querySelectorAll('[data-radix-scroll-area-viewport]')).toHaveLength(0);
    });
});

test('keeps a hidden accessible description for the group debt selection dialog', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user.click(screen.getByRole('button', { name: 'common:buttons.settleUp' })).then(() => {
        const dialog = screen.getByRole('dialog');
        const descriptionId = dialog.getAttribute('aria-describedby');

        expect(descriptionId).not.toBeNull();
        expect(document.getElementById(descriptionId ?? '')?.textContent).toBe(
            'group:page.settleUp.chooseDebtAccessibleDescription',
        );
    });
});

test('#1010 closes the group debt selection from its close control, with no Cancel next to it', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() => {
            expect(screen.queryByRole('button', { name: 'common:buttons.cancel' })).toBeNull();

            return user.click(screen.getByRole('button', { name: 'buttons.close' }));
        })
        .then(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });
});

test('uses the selected group debt currency as the initial payment currency', () => {
    createSettlement.mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() =>
            user.click(
                screen.getByRole('button', {
                    name: /Debtor Person Full.*30.12 EUR/,
                }),
            ),
        )
        .then(() => {
            expect(screen.getByRole('textbox')).toHaveProperty('value', '30.12');
            return user.click(screen.getByRole('button', { name: RECORD_AMOUNT }));
        })
        .then(() => {
            expect(createSettlement).toHaveBeenCalledWith({
                settlement: {
                    fromUserId: currentUser.id,
                    toUserId: 'user-3',
                    amount: fromUnits(301_234n, currencyCode('EUR')),
                    groupId: group.id,
                },
            });
        });
});

test('keeps the same dialog node while navigating to payment and back', () => {
    const user = userEvent.setup();
    render(<SettleUpModal source="group" group={group} />);

    return user.click(screen.getByRole('button', { name: 'common:buttons.settleUp' })).then(() => {
        const dialog = screen.getByRole('dialog');

        return user
            .click(screen.getByRole('button', { name: /Debtor Person Full.*823/ }))
            .then(() => {
                expect(screen.getByRole('dialog')).toBe(dialog);
                return user.click(screen.getByRole('button', { name: 'buttons.back' }));
            })
            .then(() => {
                expect(screen.getByRole('dialog')).toBe(dialog);
                expect(screen.getByText('group:page.settleUp.youOwe')).toBeTruthy();
                expect(screen.queryByRole('button', { name: 'buttons.back' })).toBeNull();
            });
    });
});

test('prevents submitting a group debt that disappears before payment starts', () => {
    const user = userEvent.setup();
    const view = render(<SettleUpModal source="group" group={group} />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() => user.click(screen.getByRole('button', { name: /Debtor Person Full.*823/ })))
        .then(() => {
            const dialog = screen.getByRole('dialog');
            const updatedGroup = {
                ...group,
                members: group.members.map(member => ({
                    ...member,
                    balancesByCurrency: {},
                })),
            };
            view.rerender(<SettleUpModal source="group" group={updatedGroup} />);

            expect(screen.getByRole('dialog')).toBe(dialog);
            expect(screen.queryByRole('textbox')).toBeNull();
            expect(
                screen.queryByRole('button', {
                    name: RECORD_AMOUNT,
                }),
            ).toBeNull();
            expect(screen.getByText('group:page.balances.settled')).toBeTruthy();
        });
});

test('#1009 sets the selected group debt with the Full and Half presets', () => {
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() =>
            user.click(
                screen.getByRole('button', {
                    name: /Debtor Person Full.*30.12 EUR/,
                }),
            ),
        )
        .then(() => {
            const input = screen.getByRole('textbox', {
                name: 'friends:settleUp.paymentAmount',
            });

            // The debt list is gone: the only button naming the debt is the primary (#1010).
            expect(screen.getAllByRole('button', { name: /30.12 EUR/ })).toEqual([
                screen.getByRole('button', { name: 'friends:settleUp.recordAmount:30.12 EUR' }),
            ]);

            return user
                .click(screen.getByRole('radio', { name: 'friends:settleUp.half' }))
                .then(() => {
                    expect(input).toHaveProperty('value', '15.06');
                    expect(
                        screen.getByText('field.amount.remaining:', { exact: false }),
                    ).toBeTruthy();
                    return user.click(input);
                })
                .then(() => user.keyboard('10'))
                .then(() => {
                    expect(input).toHaveProperty('value', '10');
                    return user.click(
                        screen.getByRole('radio', {
                            name: 'friends:settleUp.full',
                        }),
                    );
                })
                .then(() => {
                    expect(input).toHaveProperty('value', '30.12');
                    expect(screen.getByText('friends:settleUp.debtWillBeSettled')).toBeTruthy();
                });
        });
});

test('submits half of the selected group debt', () => {
    createSettlement.mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={group} />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() =>
            user.click(
                screen.getByRole('button', {
                    name: /Debtor Person Full.*90 BDT/,
                }),
            ),
        )
        .then(() => user.click(screen.getByRole('radio', { name: 'friends:settleUp.half' })))
        .then(() =>
            user.click(
                screen.getByRole('button', {
                    name: RECORD_AMOUNT,
                }),
            ),
        )
        .then(() => {
            expect(createSettlement).toHaveBeenCalledWith({
                settlement: {
                    fromUserId: currentUser.id,
                    toUserId: 'user-3',
                    amount: fromUnits(450_000n, currencyCode('BDT')),
                    groupId: group.id,
                },
            });
        });
});

test('keeps payment content while its already-started settlement request refreshes balances', () => {
    let onResolve: (() => void) | undefined;
    const pendingRequest = new Promise<void>(resolve => {
        onResolve = resolve;
    });
    createSettlement.mockReturnValue(pendingRequest);
    const user = userEvent.setup();

    const view = render(<SettleUpModal source="group" group={group} />);

    return user
        .click(screen.getByRole('button', { name: 'common:buttons.settleUp' }))
        .then(() =>
            user.click(
                screen.getByRole('button', {
                    name: /Debtor Person Full.*823/,
                }),
            ),
        )
        .then(() =>
            user.click(
                screen.getByRole('button', {
                    name: RECORD_AMOUNT,
                }),
            ),
        )
        .then(() => {
            expect(createSettlement).toHaveBeenCalledOnce();
            const dialog = screen.getByRole('dialog');
            const updatedGroup = {
                ...group,
                members: group.members.map(member => ({
                    ...member,
                    balancesByCurrency: {},
                })),
            };

            view.rerender(<SettleUpModal source="group" group={updatedGroup} />);

            expect(screen.getByRole('dialog')).toBe(dialog);
            expect(screen.getByRole('textbox')).toBeTruthy();
            expect(
                screen
                    .getByRole('button', {
                        name: RECORD_AMOUNT,
                    })
                    .getAttribute('aria-disabled'),
            ).toBe('true');

            onResolve?.();
            return waitFor(() => {
                expect(screen.queryByRole('dialog')).toBeNull();
            });
        });
});

test('a group debt below one minor unit is listed as "< 0.01" and settled exactly', () => {
    createSettlement.mockResolvedValue(undefined);
    const tinyDebtGroup: Group = {
        ...group,
        members: [
            { user: groupUser, balancesByCurrency: {} },
            {
                user: { ...groupUser, id: 'user-4', displayName: 'Tiny Debtor' },
                balancesByCurrency: groupBalances({ USD: -0.004 }),
            },
        ],
    };
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={tinyDebtGroup} />);

    const trigger = screen.getByRole('button', { name: 'common:buttons.settleUp' });

    expect(trigger).toHaveProperty('disabled', false);

    return user
        .click(trigger)
        .then(() => user.click(screen.getByRole('button', { name: /Tiny Debtor.*< 0\.01 USD/ })))
        .then(() => {
            expect(screen.getByRole('textbox')).toHaveProperty('value', '0.01');
            return user.click(screen.getByRole('button', { name: RECORD_AMOUNT }));
        })
        .then(() => {
            expect(createSettlement).toHaveBeenCalledWith({
                settlement: {
                    fromUserId: currentUser.id,
                    toUserId: 'user-4',
                    amount: fromUnits(40n, currencyCode('USD')),
                    groupId: group.id,
                },
            });
        });
});

test('#481 group debt rows show each debt in its currency minor units', () => {
    const minorUnitsGroup: Group = {
        ...group,
        members: [
            { user: groupUser, balancesByCurrency: {} },
            {
                user: { ...groupUser, id: 'user-5', displayName: 'Yen Debtor' },
                balancesByCurrency: groupBalances({ JPY: -10.4, KWD: -1.2345 }),
            },
        ],
    };
    const user = userEvent.setup();

    render(<SettleUpModal source="group" group={minorUnitsGroup} />);

    return user.click(screen.getByRole('button', { name: 'common:buttons.settleUp' })).then(() => {
        expect(screen.getByText('10 JPY')).toBeTruthy();
        expect(screen.getByText('1.235 KWD')).toBeTruthy();
    });
});

test('#1010 while a group payment is recorded Close and Back are disabled and Escape does not close', async () => {
    let onResolve: (() => void) | undefined;
    createSettlement.mockReturnValue(
        new Promise<void>(resolve => {
            onResolve = resolve;
        }),
    );
    const user = userEvent.setup();
    render(<SettleUpModal source="group" group={group} />);

    await user.click(screen.getByRole('button', { name: 'common:buttons.settleUp' }));
    await user.click(screen.getByRole('button', { name: /Debtor Person Full.*823/ }));
    await user.click(screen.getByRole('button', { name: RECORD_AMOUNT }));

    expect(screen.getByRole('button', { name: 'buttons.close' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'buttons.back' })).toHaveProperty('disabled', true);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeTruthy();

    onResolve?.();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
