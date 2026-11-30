import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';

import { IconButton } from 'basics/buttons';
import { Sheet } from 'basics/overlays';

import {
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
} from './calendarDays';
import { Field, FIELD_INPUT_CLASS, FieldBox } from './Field';
import { useFieldError } from './useFieldError';

import styles from './DateField.module.css';
import fieldStyles from './Field.module.css';

interface DateFieldProps {
    id?: string;
    /** The visible label above the field; also the title of the calendar sheet. */
    label: string;
    /** The picked day (its time is ignored); `null`: nothing picked, the placeholder shows. */
    value: Date | null;
    /** The picked day at local midnight; the caller keeps any time of day it stores. */
    onValueChange: (day: Date) => void;
    /** The earliest and latest day that can be picked (inclusive). */
    min?: Date;
    max?: Date;
    placeholder?: string;
    hint?: ReactNode;
    /** The validation message; shown after the sheet was closed once or a submit attempt (#1025). */
    error?: ReactNode;
    isSubmitAttempted?: boolean;
    isErrorVisible?: boolean;
    isDisabled?: boolean;
    className?: string;
}

const KEY_MOVES = new Map<string, (day: Date) => Date>([
    ['ArrowLeft', day => addDays(day, -1)],
    ['ArrowRight', day => addDays(day, 1)],
    ['ArrowUp', day => addDays(day, -7)],
    ['ArrowDown', day => addDays(day, 7)],
    ['Home', day => addDays(day, -weekdayIndex(day))],
    ['End', day => addDays(day, 6 - weekdayIndex(day))],
    ['PageUp', day => addMonths(day, -1)],
    ['PageDown', day => addMonths(day, 1)],
]);

const nextFocusedDay = (event: KeyboardEvent, day: Date): Date | null => {
    if (event.shiftKey && (event.key === 'PageUp' || event.key === 'PageDown')) {
        return addMonths(day, event.key === 'PageUp' ? -12 : 12);
    }
    const move = KEY_MOVES.get(event.key);

    return move ? move(day) : null;
};

interface CalendarProps extends DayRange {
    selected: Date | null;
    today: Date;
    locale: string;
    onPick: (day: Date) => void;
}

/**
 * The month grid of the sheet (APG date picker grid): the arrows move by a day or a week, Home and
 * End to the week's start and end, Page Up/Down by a month (with Shift by a year); Enter or Space
 * picks. One day is in the tab order; the focus starts on the picked day, else today.
 */
const Calendar = ({ selected, today, locale, min, max, onPick }: CalendarProps) => {
    const { t } = useTranslation('common');
    const monthId = useId();
    const gridRef = useRef<HTMLTableElement>(null);
    const range = { min, max };
    const [focused, setFocused] = useState(() => clampDay(startOfDay(selected ?? today), range));
    // `mount`: Radix focuses the close control as the sheet opens, the day takes it a frame later.
    const focusRequest = useRef<'mount' | 'key' | null>('mount');
    const year = focused.getFullYear();
    const month = focused.getMonth();
    const monthFormat = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
    const dayFormat = new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
    const weekdayShort = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    const weekdayLong = new Intl.DateTimeFormat(locale, { weekday: 'long' });
    const previousMonthEnd = new Date(year, month, 0);
    const nextMonthStart = new Date(year, month + 1, 1);

    useEffect(() => {
        const request = focusRequest.current;
        if (!request) {
            return;
        }
        const focusDay = () => {
            focusRequest.current = null;
            gridRef.current
                ?.querySelector<HTMLButtonElement>(`[data-day="${dayKey(focused)}"]`)
                ?.focus();
        };

        if (request === 'key') {
            focusDay();
            return;
        }
        const frame = requestAnimationFrame(focusDay);

        return () => cancelAnimationFrame(frame);
    }, [focused]);

    const showMonth = (count: number) => setFocused(clampDay(addMonths(focused, count), range));

    const onGridKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
        const next = nextFocusedDay(event, focused);

        if (!next) {
            return;
        }
        event.preventDefault();
        focusRequest.current = 'key';
        setFocused(clampDay(next, range));
    };

    return (
        <div className={styles.calendar}>
            <div className={styles.chips}>
                {[
                    { day: today, text: t('field.date.today') },
                    { day: addDays(today, -1), text: t('field.date.yesterday') },
                ].map(({ day, text }) => (
                    <button
                        key={text}
                        type="button"
                        className={styles.chip}
                        aria-pressed={isSameDay(day, selected)}
                        disabled={isOutOfRange(day, range)}
                        onClick={() => onPick(day)}
                    >
                        {text}
                    </button>
                ))}
            </div>

            <div className={styles.monthRow}>
                <h3 id={monthId} className={styles.monthTitle} aria-live="polite">
                    {monthFormat.format(focused)}
                </h3>
                <IconButton
                    variant="ghost"
                    aria-label={t('field.date.previousMonth')}
                    disabled={isOutOfRange(previousMonthEnd, { min })}
                    onClick={() => showMonth(-1)}
                >
                    <ChevronLeftIcon />
                </IconButton>
                <IconButton
                    variant="ghost"
                    aria-label={t('field.date.nextMonth')}
                    disabled={isOutOfRange(nextMonthStart, { max })}
                    onClick={() => showMonth(1)}
                >
                    <ChevronRightIcon />
                </IconButton>
            </div>

            <table
                ref={gridRef}
                role="grid"
                aria-labelledby={monthId}
                className={styles.grid}
                onKeyDown={onGridKeyDown}
            >
                <thead>
                    <tr role="row">
                        {WEEK_DAYS.map(day => (
                            <th
                                key={day.getDay()}
                                role="columnheader"
                                scope="col"
                                abbr={weekdayLong.format(day)}
                                className={styles.weekday}
                            >
                                {weekdayShort.format(day)}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {monthWeeks(year, month).map(week => (
                        <tr key={dayKey(week.find(day => day !== null) ?? focused)} role="row">
                            {week.map((day, index) => {
                                if (!day) {
                                    return <td key={`pad-${index}`} role="gridcell" />;
                                }
                                const isSelected = isSameDay(day, selected);
                                const isToday = isSameDay(day, today);
                                const isUnavailable = isOutOfRange(day, range);

                                return (
                                    <td
                                        key={dayKey(day)}
                                        role="gridcell"
                                        aria-selected={isSelected}
                                    >
                                        <button
                                            type="button"
                                            className={styles.day}
                                            data-day={dayKey(day)}
                                            data-selected={isSelected || undefined}
                                            data-today={isToday || undefined}
                                            tabIndex={isSameDay(day, focused) ? 0 : -1}
                                            aria-label={dayFormat.format(day)}
                                            aria-current={isToday ? 'date' : undefined}
                                            aria-disabled={isUnavailable || undefined}
                                            // An unavailable day takes no focus from a press, so
                                            // the one tab stop stays on the focused day.
                                            onMouseDown={event => {
                                                if (isUnavailable) {
                                                    event.preventDefault();
                                                }
                                            }}
                                            // A pressed day becomes the keyboard's start.
                                            onFocus={() => {
                                                if (!isUnavailable && !isSameDay(day, focused)) {
                                                    setFocused(day);
                                                }
                                            }}
                                            onClick={() => {
                                                if (!isUnavailable) {
                                                    onPick(day);
                                                }
                                            }}
                                        >
                                            <span className={styles.dayMark} aria-hidden>
                                                {day.getDate()}
                                            </span>
                                        </button>
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

/**
 * A day picker on `Field` (#1009, Platforms "DatePicker"): a 48 field with the label above opens
 * a month-grid calendar in a bottom Sheet (a Dialog from `sm`) with Today and Yesterday chips;
 * picking a day or a chip sets the value and closes the sheet. Month and weekday names come from
 * `Intl` in the interface language; the week starts on Monday.
 */
const DateField = ({
    id,
    label,
    value,
    onValueChange,
    min,
    max,
    placeholder,
    hint,
    error,
    isSubmitAttempted,
    isErrorVisible,
    isDisabled = false,
    className,
}: DateFieldProps) => {
    const { t, i18n } = useTranslation('common');
    const labelId = useId();
    const valueId = useId();
    const [isOpen, setIsOpen] = useState(false);
    const { visibleError, markTouched } = useFieldError({
        error,
        isSubmitAttempted,
        isErrorVisible,
    });
    const locale = i18n.resolvedLanguage ?? i18n.language;
    const today = startOfDay(new Date());

    const valueText = (() => {
        if (!value) {
            return placeholder ?? '';
        }
        if (isSameDay(value, today)) {
            return t('field.date.today');
        }
        if (isSameDay(value, addDays(today, -1))) {
            return t('field.date.yesterday');
        }
        return new Intl.DateTimeFormat(locale, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        }).format(value);
    })();

    const onOpenChange = (next: boolean) => {
        setIsOpen(next);
        if (!next) {
            markTouched();
        }
    };

    const onPick = (day: Date) => {
        onValueChange(day);
        onOpenChange(false);
    };

    return (
        <Field
            id={id}
            label={<span id={labelId}>{label}</span>}
            hint={hint}
            error={visibleError}
            className={className}
        >
            {control => (
                <FieldBox isInvalid={control['aria-invalid']} isDisabled={isDisabled}>
                    <span className={fieldStyles.slot}>
                        <CalendarIcon className={fieldStyles.slotIcon} aria-hidden />
                    </span>
                    <Sheet
                        title={label}
                        open={isOpen}
                        onOpenChange={onOpenChange}
                        trigger={
                            <button
                                type="button"
                                {...control}
                                className={cx(FIELD_INPUT_CLASS, styles.trigger)}
                                aria-labelledby={`${labelId} ${valueId}`}
                                disabled={isDisabled}
                            >
                                <span id={valueId} className={cx(!value && styles.placeholder)}>
                                    {valueText}
                                </span>
                            </button>
                        }
                    >
                        <Calendar
                            selected={value}
                            today={today}
                            locale={locale}
                            min={min}
                            max={max}
                            onPick={onPick}
                        />
                    </Sheet>
                </FieldBox>
            )}
        </Field>
    );
};

export { DateField, type DateFieldProps };
