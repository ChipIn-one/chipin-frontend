// The rows of an activity list as domain events (amounts as `Money`): from domain previews (the
// dashboard and group feeds) or from domain events (the Activity page, the expense history).
import type { ActivityEvent, ActivityPreview } from 'entities/activity';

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
