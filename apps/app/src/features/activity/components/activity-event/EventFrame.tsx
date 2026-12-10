import { Card } from '@radix-ui/themes';
import type { ReactNode } from 'react';

import { useIsActivityDayRow } from './ActivityFeedContext';

import styles from './EventFrame.module.css';

interface Props {
    children: ReactNode;
}

/** The static row of a day card (#1235, DSH-030): the row padding, no surface of its own. */
const EventRowFrame = ({ children }: Props) => <div className={styles.row}>{children}</div>;

/**
 * The frame of a static event: its own card in a feed below `lg`, a row of the day card from `lg`
 * (`ActivityDayRowsContext`, DSH-030).
 */
const EventFrame = ({ children }: Props) => {
    const isDayRow = useIsActivityDayRow();

    if (isDayRow) {
        return <EventRowFrame>{children}</EventRowFrame>;
    }

    return (
        <Card size="1" mb="2">
            {children}
        </Card>
    );
};

/**
 * The class names of a day card row, of a row that is a link (hover, focus, selected) and of the
 * selected fill of a `ListRow` link (`aria-current`).
 */
const eventRowClassNames = { row: styles.row, link: styles.link, current: styles.current };

export { EventFrame, eventRowClassNames, EventRowFrame };
