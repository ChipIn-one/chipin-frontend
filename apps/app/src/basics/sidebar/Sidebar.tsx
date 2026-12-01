import type { ReactNode } from 'react';
import { Link, type To } from 'react-router-dom';

import { cx } from 'helpers/cx';

import styles from './Sidebar.module.css';

interface SidebarItem {
    to: To;
    /** The translated label (also the link name). */
    label: string;
    /** A lucide icon, decorative. */
    icon: ReactNode;
    /** The current section: the nav pill, dark text, `aria-current="page"`. */
    isActive: boolean;
}

interface SidebarProps {
    /** The translated name of the navigation ("Main"). */
    'aria-label': string;
    /** The logo link to home, on top. */
    logo: ReactNode;
    items: readonly SidebarItem[];
    /** Extra rows under the sections (the admin developer menu). */
    children?: ReactNode;
    /** The bottom block over a hairline: the profile row. */
    footer?: ReactNode;
    className?: string;
}

/**
 * The DS desktop sidebar (#1015, Comp-Nav "Sidebar, desktop 280"): logo, the sections as 44 rows
 * (active = the `--cp-nav-highlight` pill with primary text and the `rowActive` class, #1146; hover
 * on pointer devices, focus ring), the profile row at the
 * bottom. No add-expense button: the page header holds the one primary.
 */
const Sidebar = ({ logo, items, children, footer, className, ...navProps }: SidebarProps) => (
    <nav {...navProps} className={cx(styles.root, className)}>
        <div className={styles.logo}>{logo}</div>
        {items.map(({ to, label, icon, isActive }) => (
            <Link
                key={label}
                to={to}
                className={cx(styles.row, isActive && styles.rowActive)}
                aria-current={isActive ? 'page' : undefined}
            >
                <span className={styles.icon} aria-hidden>
                    {icon}
                </span>
                {label}
            </Link>
        ))}
        {children}
        {footer === undefined || footer === null ? null : (
            <div className={styles.footer}>{footer}</div>
        )}
    </nav>
);

interface SidebarProfileRowProps {
    to: To;
    /** A 32 Avatar, decorative. */
    avatar: ReactNode;
    /** The user's name. */
    name: string;
    /** The translated destination under the name ("Account"). */
    meta: string;
}

/** The profile row: avatar 32, name and "Account"; a link to the account settings. */
const SidebarProfileRow = ({ to, avatar, name, meta }: SidebarProfileRowProps) => (
    // While the name is not known (loading) the row is named by its destination alone.
    <Link
        to={to}
        className={cx(styles.row, styles.profile)}
        aria-label={name === '' ? meta : `${name}, ${meta}`}
    >
        {avatar}
        <span className={styles.profileText}>
            <span className={styles.profileName}>{name}</span>
            <span className={styles.profileMeta}>{meta}</span>
        </span>
    </Link>
);

export {
    Sidebar,
    type SidebarItem,
    SidebarProfileRow,
    type SidebarProfileRowProps,
    type SidebarProps,
};
