import { createContext, type MouseEvent, useContext } from 'react';

import type { ActivityEvent } from 'entities/activity';

/** The row the desktop Activity pane shows (ACT-043, #1235): the row's event and its chain. */
interface ActivitySelectionItem {
    /** The event of the row (a flat log row is one event). */
    event: ActivityEvent;
    /** The chain the row opens: the id of its activity page (`buildActivitySubeventsRoute`). */
    activityId: string;
}

interface ActivitySelection {
    selectedEventId: string | null;
    onSelect: (item: ActivitySelectionItem) => void;
}

/**
 * From `lg` the Activity page shows the details of a row in its supporting pane (list-detail,
 * ACT-043): inside this context a row that would open its activity page selects itself instead.
 * Without it (Home, the group feed, below `lg`) rows keep opening the page.
 */
const ActivitySelectionContext = createContext<ActivitySelection | null>(null);

interface ActivityRowLinkProps {
    onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
    'aria-current': 'true' | undefined;
}

const isPlainLeftClick = (event: MouseEvent<HTMLAnchorElement>) =>
    event.button === 0 && !event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey;

/**
 * The props of a row link inside the selection context: a plain click (or Enter) selects the row
 * and keeps the page; a modified click still opens the activity page (a new tab). The selected
 * row is `aria-current`. Undefined outside the context.
 */
const useActivityRowLinkProps = (
    event: ActivityEvent,
    activityId: string,
): ActivityRowLinkProps | undefined => {
    const selection = useContext(ActivitySelectionContext);

    if (!selection) {
        return undefined;
    }

    return {
        onClick: clickEvent => {
            if (!isPlainLeftClick(clickEvent)) {
                return;
            }
            clickEvent.preventDefault();
            selection.onSelect({ event, activityId });
        },
        'aria-current': selection.selectedEventId === event.id ? 'true' : undefined,
    };
};

export {
    type ActivityRowLinkProps,
    type ActivitySelection,
    ActivitySelectionContext,
    type ActivitySelectionItem,
    useActivityRowLinkProps,
};
