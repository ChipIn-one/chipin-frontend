import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { i18n } from 'i18n';

import { addDays, startOfDay } from './calendarDays';
import { DateField } from './DateField';

const t = (key: string) => i18n.t(`common:${key}`);
const locale = () => i18n.resolvedLanguage ?? i18n.language;
const dayName = (day: Date) =>
    new Intl.DateTimeFormat(locale(), {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(day);
const monthName = (day: Date) =>
    new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric' }).format(day);

const JAN_15 = new Date(2026, 0, 15);

const ControlledDate = ({
    initial,
    onChange = vi.fn(),
    min,
    max,
    error,
}: {
    initial: Date | null;
    onChange?: (day: Date) => void;
    min?: Date;
    max?: Date;
    error?: string;
}) => {
    const [value, setValue] = useState(initial);

    return (
        <DateField
            label="Date"
            value={value}
            min={min}
            max={max}
            placeholder="Pick a day"
            error={error}
            onValueChange={day => {
                setValue(day);
                onChange(day);
            }}
        />
    );
};

const trigger = () => screen.getByRole('button', { name: /^Date / });
const grid = () => screen.getByRole('grid');

test('#1009 DateField: label above a 48 field box showing the value; a press opens the calendar Sheet', async () => {
    const user = userEvent.setup();
    render(<ControlledDate initial={JAN_15} />);

    const label = screen.getByText('Date').closest('label');
    expect(label?.htmlFor).toBe(trigger().id);
    expect(trigger().closest('[data-size="md"]')).not.toBeNull();
    expect(trigger().textContent).toBe(
        new Intl.DateTimeFormat(locale(), {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        }).format(JAN_15),
    );

    await user.click(trigger());

    const dialog = screen.getByRole('dialog', { name: 'Date' });
    expect(within(dialog).getByRole('grid', { name: monthName(JAN_15) })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: t('field.date.today') })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: t('field.date.yesterday') })).toBeTruthy();
    // Monday first, names from Intl.
    const headers = within(grid()).getAllByRole('columnheader');
    expect(headers).toHaveLength(7);
    expect(headers[0]?.getAttribute('abbr')).toBe(
        new Intl.DateTimeFormat(locale(), { weekday: 'long' }).format(new Date(2024, 0, 1)),
    );
    // The picked day's cell is selected.
    const selectedCell = within(grid()).getByRole('gridcell', { selected: true });
    expect(within(selectedCell).getByRole('button').getAttribute('aria-label')).toBe(
        dayName(JAN_15),
    );
});

test('#1009 DateField: picking a day sets it and closes the Sheet, the focus back on the field', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledDate initial={JAN_15} onChange={onChange} />);

    await user.click(trigger());
    await user.click(screen.getByRole('button', { name: dayName(new Date(2026, 0, 10)) }));

    expect(onChange).toHaveBeenCalledWith(new Date(2026, 0, 10));
    await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(document.activeElement).toBe(trigger());
});

const pickYesterdayThenToday = async (now: Date) => {
    // Only Date is faked, so userEvent and waitFor keep their real timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    try {
        const user = userEvent.setup();
        const onChange = vi.fn();
        const today = startOfDay(now);
        const yesterday = addDays(today, -1);
        render(<ControlledDate initial={JAN_15} onChange={onChange} />);

        await user.click(trigger());
        await user.click(screen.getByRole('button', { name: t('field.date.yesterday') }));

        expect(onChange).toHaveBeenLastCalledWith(yesterday);
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(trigger().textContent).toBe(t('field.date.yesterday'));

        await user.click(trigger());
        // The calendar reopens on the picked day's month, and the Yesterday chip is pressed.
        expect(screen.getByRole('grid', { name: monthName(yesterday) })).toBeTruthy();
        expect(screen.getByRole('button', { name: dayName(yesterday) })).toBeTruthy();
        expect(
            screen
                .getByRole('button', { name: t('field.date.yesterday') })
                .getAttribute('aria-pressed'),
        ).toBe('true');
        await user.click(screen.getByRole('button', { name: t('field.date.today') }));

        expect(onChange).toHaveBeenLastCalledWith(today);
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(trigger().textContent).toBe(t('field.date.today'));

        await user.click(trigger());
        // Today is picked now, so the calendar opens on its month with today marked.
        expect(screen.getByRole('grid', { name: monthName(today) })).toBeTruthy();
        expect(
            screen.getByRole('button', { name: dayName(today) }).getAttribute('aria-current'),
        ).toBe('date');
    } finally {
        vi.useRealTimers();
    }
};

test('#1009 DateField: Today and Yesterday pick and close; the field then says Today or Yesterday', async () => {
    await pickYesterdayThenToday(new Date(2026, 10, 18, 12));
});

test('#1078 DateField: on the 1st, Yesterday reopens on the previous month and Today still picks today', async () => {
    await pickYesterdayThenToday(new Date(2026, 11, 1, 12));
});

test('#1009 DateField: the grid is keyboard accessible (arrows, Home/End, Page Up/Down, Enter)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ControlledDate initial={JAN_15} onChange={onChange} />);

    await user.click(trigger());
    // The focus starts on the picked day, the one day in the tab order.
    await waitFor(() => {
        expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(JAN_15));
    });
    expect(
        within(grid())
            .getAllByRole('button')
            .filter(button => button.tabIndex === 0),
    ).toEqual([document.activeElement]);

    await user.keyboard('{ArrowRight}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(new Date(2026, 0, 16)));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(new Date(2026, 0, 23)));
    await user.keyboard('{Home}');
    // 23 Jan 2026 is a Friday: Home goes to Monday 19.
    expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(new Date(2026, 0, 19)));
    await user.keyboard('{End}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(new Date(2026, 0, 25)));
    await user.keyboard('{PageDown}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(new Date(2026, 1, 25)));
    expect(screen.getByRole('grid', { name: monthName(new Date(2026, 1, 1)) })).toBeTruthy();
    await user.keyboard('{ArrowUp}{ArrowLeft}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(new Date(2026, 1, 17)));

    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith(new Date(2026, 1, 17));
    await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});

test('#1009 DateField: previous and next month change the shown month', async () => {
    const user = userEvent.setup();
    render(<ControlledDate initial={JAN_15} />);

    await user.click(trigger());
    await user.click(screen.getByRole('button', { name: t('field.date.previousMonth') }));
    expect(screen.getByRole('grid', { name: monthName(new Date(2025, 11, 1)) })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: t('field.date.nextMonth') }));
    await user.click(screen.getByRole('button', { name: t('field.date.nextMonth') }));
    expect(screen.getByRole('grid', { name: monthName(new Date(2026, 1, 1)) })).toBeTruthy();
});

test('#1009 DateField: days outside min and max cannot be picked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
        <ControlledDate
            initial={JAN_15}
            onChange={onChange}
            min={new Date(2026, 0, 10)}
            max={new Date(2026, 0, 20)}
        />,
    );

    await user.click(trigger());
    // The keyboard stops at the limit.
    await waitFor(() => {
        expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(JAN_15));
    });
    await user.keyboard('{PageDown}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe(dayName(new Date(2026, 0, 20)));

    const early = screen.getByRole('button', { name: dayName(new Date(2026, 0, 9)) });
    expect(early.getAttribute('aria-disabled')).toBe('true');
    await user.click(early);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    // The press takes no focus: the one tab stop stays on the focused day, in step with the focus.
    const lastDay = screen.getByRole('button', { name: dayName(new Date(2026, 0, 20)) });
    expect(document.activeElement).toBe(lastDay);
    expect(lastDay.tabIndex).toBe(0);
    expect(early.tabIndex).toBe(-1);

    expect(screen.getByRole('button', { name: t('field.date.previousMonth') })).toHaveProperty(
        'disabled',
        true,
    );
    expect(screen.getByRole('button', { name: t('field.date.nextMonth') })).toHaveProperty(
        'disabled',
        true,
    );
    // Today (outside January 2026) is out of range: its chip is disabled.
    expect(screen.getByRole('button', { name: t('field.date.today') })).toHaveProperty(
        'disabled',
        true,
    );
});

test('#1025 DateField: an error shows only after the Sheet was closed once', async () => {
    const user = userEvent.setup();
    render(<ControlledDate initial={null} error="Pick a date" />);

    expect(trigger().textContent).toBe('Pick a day');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(trigger().getAttribute('aria-invalid')).toBeNull();

    await user.click(trigger());
    await user.click(screen.getByRole('button', { name: t('buttons.close') }));
    await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    expect(screen.getByRole('alert').textContent).toBe('Pick a date');
    expect(trigger().getAttribute('aria-invalid')).toBe('true');
});
