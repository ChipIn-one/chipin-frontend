// The rows of an activity list as domain events (amounts as `Money`): from domain previews (the
// dashboard and group feeds) or from domain events (the Activity page, the expense history).
import type { ActivityEvent, ActivityPreview } from 'entities/activity';
import { getActivityDateKey } from 'helpers/time';

export interface ActivityRow {
    /** The chain's creation event (a preview) or the event itself (a flat history). */
    readonly original: ActivityEvent;
    /** The event shown: the chain's latest event, or the event itself. */
    readonly event: ActivityEvent;
    readonly isPreview: boolean;
}

export const previewRows = (previews: readonly ActivityPreview[]): ActivityRow[] =>
    previews.map(preview => ({
        original: preview.parent,
        event: preview.lastEvent,
        isPreview: true,
    }));

/** A flat history: every event is its own row. */
export const eventRows = (events: readonly ActivityEvent[]): ActivityRow[] =>
    events.map(event => ({ original: event, event, isPreview: false }));

/** The rows of one day of a feed (DSH-030): the day's key and the rows in feed order. */
export interface ActivityDay {
    readonly dateKey: string;
    /** The time of the day's first row (the day header's date). */
    readonly createdAt: ActivityEvent['createdAt'];
    readonly rows: readonly ActivityRow[];
}

/**
 * Groups consecutive rows by the day of the chain's creation (`getActivityDateKey`), as the day
 * headers of the feed split it: one group per header, in feed order.
 */
export const groupRowsByDay = (rows: readonly ActivityRow[]): ActivityDay[] => {
    const days: { dateKey: string; createdAt: ActivityEvent['createdAt']; rows: ActivityRow[] }[] =
        [];

    for (const row of rows) {
        const dateKey = getActivityDateKey(row.original.createdAt);
        const last = days[days.length - 1];

        if (last && last.dateKey === dateKey) {
            last.rows.push(row);
        } else {
            days.push({ dateKey, createdAt: row.original.createdAt, rows: [row] });
        }
    }

    return days;
};
