import { ACTIVITY_ACTIONS, ACTIVITY_CATEGORIES, type ActivityCategory } from 'constants/activity';

// The helpers read only these fields, so they serve the legacy events and the domain events
// (`entities/activity`) alike.
interface ActionLike {
    readonly action: string;
}

interface LedgerEventLike extends ActionLike {
    readonly metadata?: object | null;
}

export interface ActivitySubeventsView<E> {
    originalEvent: E;
    currentEvent: E;
}

export const getActivityCategory = (event?: ActionLike): ActivityCategory | undefined => {
    if (
        event?.action === ACTIVITY_ACTIONS.EXPENSE_CREATED ||
        event?.action === ACTIVITY_ACTIONS.EXPENSE_UPDATED
    ) {
        return ACTIVITY_CATEGORIES.EXPENSE;
    }

    if (event?.action === ACTIVITY_ACTIONS.SETTLEMENT_CREATED) {
        return ACTIVITY_CATEGORIES.SETTLEMENT;
    }

    return undefined;
};

export const getActivityLedgerEntryId = (event?: LedgerEventLike): string | undefined => {
    const metadata = event?.metadata;

    if (!metadata || !('entryId' in metadata) || typeof metadata.entryId !== 'string') {
        return undefined;
    }

    if (
        event.action === ACTIVITY_ACTIONS.EXPENSE_CREATED ||
        event.action === ACTIVITY_ACTIONS.EXPENSE_UPDATED ||
        event.action === ACTIVITY_ACTIONS.SETTLEMENT_CREATED
    ) {
        return metadata.entryId;
    }

    return undefined;
};

/** The fields of a preview this helper reads: legacy `ActivityFeedItem` and domain previews. */
interface PreviewLike {
    readonly parent: { readonly id: string };
    readonly lastEvent: { readonly seq: number; readonly action: string };
}

export const getActivityPreviewEvents = <T extends PreviewLike>(items: readonly T[]): T[] => {
    const latestByParent = new Map<string, T>();

    for (const item of items) {
        const existing = latestByParent.get(item.parent.id);
        // Parent insertion order is immutable; the highest event seq is current state.
        if (!existing || item.lastEvent.seq > existing.lastEvent.seq) {
            latestByParent.set(item.parent.id, item);
        }
    }

    const previews: T[] = [];

    for (const item of latestByParent.values()) {
        if (
            item.lastEvent.action === ACTIVITY_ACTIONS.EXPENSE_REVERSED ||
            item.lastEvent.action === ACTIVITY_ACTIONS.SETTLEMENT_REVERSED
        ) {
            continue;
        }

        previews.push(item);
    }

    return previews;
};

export const getActivitySubeventsView = <
    P extends { readonly seq: number },
    C extends { readonly seq: number },
>(
    parentEvent: P | null | undefined,
    childEvents: readonly C[],
): ActivitySubeventsView<P | C> | undefined => {
    if (!parentEvent) {
        return undefined;
    }

    let currentEvent: P | C = parentEvent;

    for (const childEvent of childEvents) {
        if (childEvent.seq > currentEvent.seq) {
            currentEvent = childEvent;
        }
    }

    return { originalEvent: parentEvent, currentEvent };
};

/**
 * KB DSH-017, DSH-019: the loaded activity of a group holds an expense or a settlement that still
 * stands (its last event is no reversal), not only lifecycle events (group created, member left).
 * A feed with more pages counts too: an older page may hold one, and the group page must not show
 * the empty next step over a history.
 */
export const hasLedgerActivity = <T extends PreviewLike & { readonly parent: ActionLike }>(
    items: readonly T[],
    hasMore: boolean,
): boolean =>
    hasMore ||
    getActivityPreviewEvents(items).some(item => getActivityCategory(item.parent) !== undefined);

/** The type filter of a ledger feed (the Activity page's `ActivityFilter`). */
export type LedgerFeedFilter = 'all' | 'expenses' | 'settlements';

/**
 * KB DSH-030 (#1235): the desktop Home feed shows only expense and settlement chains (by their
 * creation event), all of them or one kind; group lifecycle events stay on the Activity page.
 */
export const getLedgerPreviewEvents = <T extends { readonly parent: ActionLike }>(
    items: readonly T[],
    filter: LedgerFeedFilter,
): T[] =>
    items.filter(item => {
        const category = getActivityCategory(item.parent);

        if (filter === 'expenses') {
            return category === ACTIVITY_CATEGORIES.EXPENSE;
        }

        if (filter === 'settlements') {
            return category === ACTIVITY_CATEGORIES.SETTLEMENT;
        }

        return category !== undefined;
    });
