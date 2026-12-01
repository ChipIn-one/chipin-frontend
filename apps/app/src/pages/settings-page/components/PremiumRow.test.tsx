import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { lsKeyEarlySupporterPromo } from 'constants/localstorage';
import type { SelfUser } from 'entities/users';
import { signInWithSelf } from 'test/selfUser';

import { AccountSection } from './AccountSection';

import 'i18n/index';

const NOW_SEC = Math.floor(Date.now() / 1000);
// Relative to now: Premium for a year from today.
const ACTIVE_UNTIL = NOW_SEC + 365 * 24 * 60 * 60;

const createUser = (subscriptionUntil: number | null) =>
    ({
        id: 'premium-user',
        email: 'premium@example.com',
        displayName: 'Anna',
        picture: null,
        role: 'USER',
        subscriptionUntil,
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
        createdAt: 1,
        updatedAt: 1,
    }) satisfies SelfUser;

const formatDate = (month: 'long' | 'short') =>
    new Intl.DateTimeFormat('en-GB', { day: 'numeric', month, year: 'numeric' }).format(
        new Date(ACTIVE_UNTIL * 1000),
    );

beforeEach(() => {
    localStorage.clear();
});

test('USR-039 shows the Premium row with the end date while Premium is active', () => {
    signInWithSelf(createUser(ACTIVE_UNTIL));

    render(<AccountSection isLoading={false} />);

    const row = screen.getByRole('button', { name: /Premium/ });
    expect(within(row).getByText('Premium')).toBeTruthy();
    expect(within(row).getByText(`Early supporter · until ${formatDate('short')}`)).toBeTruthy();
});

test('USR-039 opens the read-only detail with status, date and the stored number', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
        lsKeyEarlySupporterPromo('premium-user'),
        JSON.stringify({ status: 'seen', position: 312, limit: 5000 }),
    );
    signInWithSelf(createUser(ACTIVE_UNTIL));
    render(<AccountSection isLoading={false} />);

    await user.click(screen.getByRole('button', { name: /Premium/ }));

    const detail = await screen.findByRole('dialog', { name: 'Premium' });
    expect(within(detail).getByRole('heading', { name: 'Early supporter' })).toBeTruthy();
    expect(within(detail).getByText('Status')).toBeTruthy();
    expect(within(detail).getByText('Active')).toBeTruthy();
    expect(within(detail).getByText('Free until')).toBeTruthy();
    expect(within(detail).getByText(formatDate('long'))).toBeTruthy();
    expect(within(detail).getByText('Your number')).toBeTruthy();
    expect(within(detail).getByText('#312 of 5,000')).toBeTruthy();

    await user.click(within(detail).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
});

test('USR-039 leaves the number out when the promo stored none', async () => {
    const user = userEvent.setup();
    signInWithSelf(createUser(ACTIVE_UNTIL));
    render(<AccountSection isLoading={false} />);

    await user.click(screen.getByRole('button', { name: /Premium/ }));

    const detail = await screen.findByRole('dialog', { name: 'Premium' });
    expect(within(detail).queryByText('Your number')).toBeNull();
});

test.each([
    { name: 'Premium has ended', subscriptionUntil: NOW_SEC - 60 },
    { name: 'the user has no Premium', subscriptionUntil: null },
])('USR-039 hides the Premium row when $name', ({ subscriptionUntil }) => {
    signInWithSelf(createUser(subscriptionUntil));

    render(<AccountSection isLoading={false} />);

    expect(screen.queryByRole('button', { name: /Premium/ })).toBeNull();
    expect(screen.queryByText('Premium')).toBeNull();
});
