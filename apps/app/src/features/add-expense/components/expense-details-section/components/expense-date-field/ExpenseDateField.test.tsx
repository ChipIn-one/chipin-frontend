import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { i18n } from 'i18n';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { ExpenseDateField } from './ExpenseDateField';

const locale = () => i18n.resolvedLanguage ?? i18n.language;
const dayName = (day: Date) =>
    new Intl.DateTimeFormat(locale(), {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(day);

// 15 Jan 2026, 18:45 local time.
const STORED = new Date(2026, 0, 15, 18, 45);

afterEach(() => {
    vi.useRealTimers();
});

beforeEach(() => {
    useExpenseModalStore.getState().reset();
    useExpenseModalStore.setState({ date: Math.floor(STORED.getTime() / 1000) });
});

test('#1009 the expense date is a DateField: no browser date input, the calendar in a Sheet', async () => {
    const user = userEvent.setup();
    const { container } = render(<ExpenseDateField />);

    expect(container.querySelector('input')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Date / }));

    expect(screen.getByRole('dialog', { name: 'Date' })).toBeTruthy();
    expect(screen.getByRole('grid')).toBeTruthy();
});

test('#1009 picking a day stores the Unix seconds of that day and keeps the time of day', async () => {
    const user = userEvent.setup();
    render(<ExpenseDateField />);

    await user.click(screen.getByRole('button', { name: /^Date / }));
    await user.click(screen.getByRole('button', { name: dayName(new Date(2026, 0, 3)) }));

    await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(useExpenseModalStore.getState().date).toBe(
        Math.floor(new Date(2026, 0, 3, 18, 45).getTime() / 1000),
    );
});

test('#1009 a future day cannot be picked: today is the latest day', async () => {
    // Only `Date` is faked: the calendar still focuses its day in an animation frame.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 20, 12));
    const user = userEvent.setup();
    render(<ExpenseDateField />);

    await user.click(screen.getByRole('button', { name: /^Date / }));
    const tomorrow = screen.getByRole('button', { name: dayName(new Date(2026, 0, 21)) });

    expect(tomorrow.getAttribute('aria-disabled')).toBe('true');
    expect(
        screen
            .getByRole('button', { name: dayName(new Date(2026, 0, 20)) })
            .hasAttribute('aria-disabled'),
    ).toBe(false);
    await user.click(tomorrow);
    expect(useExpenseModalStore.getState().date).toBe(Math.floor(STORED.getTime() / 1000));
});

test('#1009 picking today with a kept time of day later than now stores now, never the future', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = new Date(2026, 0, 20, 12);
    vi.setSystemTime(now);
    const user = userEvent.setup();
    render(<ExpenseDateField />);

    await user.click(screen.getByRole('button', { name: /^Date / }));
    await user.click(screen.getByRole('button', { name: dayName(now) }));

    // The stored 18:45 would be later today: the time is clamped to now.
    expect(useExpenseModalStore.getState().date).toBe(Math.floor(now.getTime() / 1000));
});
