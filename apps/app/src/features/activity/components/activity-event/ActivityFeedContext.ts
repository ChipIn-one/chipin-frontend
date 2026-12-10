import { createContext, useContext } from 'react';

const FullActivityFeedContext = createContext(false);

/**
 * From `lg` (#1235, DSH-030) a feed puts the entries of one day in one card: inside this context
 * an event renders as a row of the day's list (no card of its own, hairlines between rows).
 * Without it (below `lg`, the expense history) every event is its own card.
 */
const ActivityDayRowsContext = createContext(false);

const useIsActivityDayRow = () => useContext(ActivityDayRowsContext);

export { ActivityDayRowsContext, FullActivityFeedContext, useIsActivityDayRow };
