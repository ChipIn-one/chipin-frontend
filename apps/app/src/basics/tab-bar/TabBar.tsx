import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Link, type To } from 'react-router-dom';

import { cx } from 'helpers/cx';

import styles from './TabBar.module.css';

interface TabBarItem {
    /** The section's route. */
    to: To;
    /** The translated, always visible label (also the link name). */
    label: string;
    /** A 24 lucide icon, decorative (`aria-hidden`). */
    icon: ReactNode;
    /** The current section: the nav pill behind the icon, dark label, `aria-current="page"`. */
    isActive: boolean;
}

interface TabBarProps extends Omit<ComponentPropsWithoutRef<'nav'>, 'children'> {
    /** The translated name of the navigation ("Main"). */
    'aria-label': string;
    /** The sections: 4 on the app. */
    items: readonly TabBarItem[];
    /** The FAB: bottom-right, 16 above the bar (#1035); the page reserves its room. */
    fab?: ReactNode;
}

/**
 * The DS tab bar (#1015, Comp-Nav "TabBar"): fixed to the bottom, 56 plus the bottom safe area,
 * card surface with a top hairline, labelled links. Active (#1146, palette #1092 option A) = the
 * `--cp-nav-highlight` pill behind the icon, primary-text icon and label, `aria-current="page"`
 * and the `itemActive` class; inactive = secondary text. Items at least 48 high.
 */
const TabBar = ({ items, fab, className, ...navProps }: TabBarProps) => (
    <nav {...navProps} className={cx(styles.root, className)}>
        <div className={styles.items}>
            {items.map(({ to, label, icon, isActive }) => (
                <Link
                    key={label}
                    to={to}
                    className={cx(styles.item, isActive && styles.itemActive)}
                    aria-current={isActive ? 'page' : undefined}
                >
                    <span className={styles.icon} aria-hidden>
                        {icon}
                    </span>
                    <span className={styles.label}>{label}</span>
                </Link>
            ))}
        </div>
        {fab === undefined || fab === null ? null : <div className={styles.fab}>{fab}</div>}
    </nav>
);

export { TabBar, type TabBarItem, type TabBarProps };
