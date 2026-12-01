import type { ReactNode } from 'react';

import styles from './GroupDesktopColumns.module.css';

interface Props {
    /** The right rail; without it the main column takes the whole width. */
    aside?: ReactNode;
    children: ReactNode;
}

/**
 * The group page's two desktop columns (#1098, from `lg`): the main column and the right rail.
 * The tree is the same with or without the rail, so the main column keeps its state when the
 * viewport crosses `lg`.
 */
const GroupDesktopColumns = ({ aside, children }: Props) => (
    <div className={aside ? styles.columns : undefined}>
        <div className={styles.main}>{children}</div>
        {aside}
    </div>
);

export { GroupDesktopColumns };
