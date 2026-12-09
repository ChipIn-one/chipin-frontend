import type { ReactNode } from 'react';

import styles from './SupportingPaneLayout.module.css';

interface Props {
    /** The content pane: the screen's primary content, its title row first (DSH-029). */
    children: ReactNode;
    /** The supporting pane; without it the content pane stands alone at its width. */
    pane?: ReactNode;
    /** The accessible name of the supporting pane (`<aside>`), translated. */
    paneLabel: string;
}

/**
 * The desktop page layout from `lg` (1280, #1235; Material 3 supporting-pane canonical layout,
 * iPadOS content + inspector): beside the app sidebar, the content pane (560 to 640, fluid) and
 * the 360 supporting pane, 32 apart, centred together. The page's title row is the first row of
 * the content pane and the supporting pane starts level with it (DSH-029). The pane sticks where
 * it starts and scrolls on its own when taller than the window. A page renders it only from `lg`
 * (`useIsDesktop`); below `lg` the page keeps its own layout.
 */
const SupportingPaneLayout = ({ children, pane, paneLabel }: Props) => (
    <div className={styles.body}>
        <div className={styles.content}>{children}</div>
        {pane ? (
            <aside aria-label={paneLabel} className={styles.pane}>
                {pane}
            </aside>
        ) : null}
    </div>
);

export { SupportingPaneLayout };
