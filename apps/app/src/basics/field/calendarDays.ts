/**
 * Local calendar days for `DateField`: every `Date` here is a local midnight, so two days compare by
 * their time and a month grid needs no time zone math.
 */

const DAYS_IN_WEEK = 7;

const startOfDay = (date: Date): Date =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate());

const addDays = (day: Date, count: number): Date =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate() + count);

/** The same day of another month, clamped to its last day (31 Mar - 1 month = 28/29 Feb). */
const addMonths = (day: Date, count: number): Date => {
    const firstOfTarget = new Date(day.getFullYear(), day.getMonth() + count, 1);
    const lastDay = new Date(
        firstOfTarget.getFullYear(),
        firstOfTarget.getMonth() + 1,
        0,
    ).getDate();

    return new Date(
        firstOfTarget.getFullYear(),
        firstOfTarget.getMonth(),
        Math.min(day.getDate(), lastDay),
    );
};

const isSameDay = (left: Date | null | undefined, right: Date | null | undefined): boolean =>
    Boolean(left && right && startOfDay(left).getTime() === startOfDay(right).getTime());

/** The week starts on Monday (the approved board); 0 is Monday, 6 is Sunday. */
const weekdayIndex = (day: Date): number => (day.getDay() + DAYS_IN_WEEK - 1) % DAYS_IN_WEEK;

interface DayRange {
    min?: Date;
    max?: Date;
}

const isOutOfRange = (day: Date, { min, max }: DayRange): boolean =>
    (min !== undefined && day.getTime() < startOfDay(min).getTime()) ||
    (max !== undefined && day.getTime() > startOfDay(max).getTime());

const clampDay = (day: Date, { min, max }: DayRange): Date => {
    if (min !== undefined && day.getTime() < startOfDay(min).getTime()) {
        return startOfDay(min);
    }
    if (max !== undefined && day.getTime() > startOfDay(max).getTime()) {
        return startOfDay(max);
    }
    return day;
};

/** The weeks of a month, Monday first; `null` pads the days of the next and previous months. */
const monthWeeks = (year: number, month: number): (Date | null)[][] => {
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = [
        ...Array.from({ length: weekdayIndex(first) }, () => null),
        ...Array.from({ length: daysInMonth }, (_, index) => new Date(year, month, index + 1)),
    ];

    while (cells.length % DAYS_IN_WEEK !== 0) {
        cells.push(null);
    }

    return Array.from({ length: cells.length / DAYS_IN_WEEK }, (_, week) =>
        cells.slice(week * DAYS_IN_WEEK, (week + 1) * DAYS_IN_WEEK),
    );
};

/** Monday to Sunday of any week (1 Jan 2024 was a Monday), for the weekday names. */
const WEEK_DAYS = Array.from({ length: DAYS_IN_WEEK }, (_, index) => new Date(2024, 0, 1 + index));

/** A stable key of a day (`2026-11-29`) for `data-day`. */
const dayKey = (day: Date): string =>
    `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(
        day.getDate(),
    ).padStart(2, '0')}`;

export {
    addDays,
    addMonths,
    clampDay,
    dayKey,
    type DayRange,
    isOutOfRange,
    isSameDay,
    monthWeeks,
    startOfDay,
    WEEK_DAYS,
    weekdayIndex,
};
