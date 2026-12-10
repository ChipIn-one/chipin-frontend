import { type ReactNode, useId } from 'react';

import styles from './DesktopSettingsPane.module.css';

/** One titled card of the pane, as the group pane's (GroupPane.module.css). */
const PaneCard = ({ title, children }: { title: string; children: ReactNode }) => {
    const titleId = useId();

    return (
        <section aria-labelledby={titleId} className={styles.card}>
            <div className={styles.head}>
                <h2 id={titleId} className={styles.title}>
                    {title}
                </h2>
            </div>
            {children}
        </section>
    );
};

export { PaneCard };
