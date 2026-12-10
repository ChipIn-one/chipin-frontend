import { createContext, type ReactNode, useContext, useId } from 'react';
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from 'lucide-react';
import { Slot } from 'radix-ui';
import { Link, type To } from 'react-router-dom';

import { cx } from 'helpers/cx';

import { Tooltip, type TooltipProps } from 'basics/overlays';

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

/** KB DSH-033 (#419): the switch between the full navigation and the icon rail. */
interface SidebarCollapse {
    /** True: the icon rail (68); false: the full navigation. */
    isCollapsed: boolean;
    onToggle: () => void;
    /** The translated name of the button while expanded ("Collapse sidebar"). */
    collapseLabel: string;
    /** The translated name of the button while collapsed ("Expand sidebar"). */
    expandLabel: string;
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
    /** The collapse button in the header and the rail; without it the navigation is always full. */
    collapse?: SidebarCollapse;
    className?: string;
}

/** Whether the rail of the enclosing `Sidebar` shows (null: that sidebar cannot collapse). */
const SidebarRailContext = createContext<boolean | null>(null);

type SidebarRailTooltipProps = Omit<TooltipProps, 'side' | 'isDisabled'>;

/**
 * The name of a rail control as a tooltip right of the rail (KB DSH-033), only while collapsed.
 * The tooltip wraps the control in both states, so collapsing or expanding never remounts it and
 * the focus stays. In a sidebar that cannot collapse it renders the control alone. Props of an
 * outer `asChild` trigger (the developer menu) reach the control.
 */
const SidebarRailTooltip = ({ content, children, ...triggerProps }: SidebarRailTooltipProps) => {
    const isRail = useContext(SidebarRailContext);

    return isRail === null ? (
        <Slot.Root {...triggerProps}>{children}</Slot.Root>
    ) : (
        <Tooltip {...triggerProps} content={content} side="right" isDisabled={!isRail}>
            {children}
        </Tooltip>
    );
};

/**
 * The DS desktop sidebar (#1015, Comp-Nav "Sidebar, desktop 280"): logo, the sections as 44 rows
 * (active = the `--cp-nav-highlight` pill with primary text and the `rowActive` class, #1146; hover
 * on pointer devices, focus ring), the profile row at the
 * bottom. No add-expense button: the page header holds the one primary.
 *
 * With `collapse` (#419, KB DSH-033) the header has the collapse button right of the logo; the
 * rail (68) keeps the same controls in the same order: the logo, the button under it, the
 * sections as 44 squares, then the extra rows and the profile. Labels stay as visually hidden
 * text (the same names), and each shows as a tooltip on hover and keyboard focus.
 */
const Sidebar = ({
    logo,
    items,
    children,
    footer,
    collapse,
    className,
    ...navProps
}: SidebarProps) => {
    const navId = useId();
    const isCollapsed = collapse?.isCollapsed ?? false;

    return (
        <SidebarRailContext.Provider value={collapse ? isCollapsed : null}>
            <nav
                {...navProps}
                id={navId}
                className={cx(styles.root, isCollapsed && styles.rail, className)}
            >
                <div className={styles.header}>
                    <div className={styles.logo}>{logo}</div>
                    {collapse ? <SidebarToggle {...collapse} navId={navId} /> : null}
                </div>
                {items.map(({ to, label, icon, isActive }) => (
                    <SidebarRailTooltip key={label} content={label}>
                        <Link
                            to={to}
                            className={cx(styles.row, isActive && styles.rowActive)}
                            aria-current={isActive ? 'page' : undefined}
                        >
                            <span className={styles.icon} aria-hidden>
                                {icon}
                            </span>
                            <span className={styles.label}>{label}</span>
                        </Link>
                    </SidebarRailTooltip>
                ))}
                {children}
                {footer === undefined || footer === null ? null : (
                    <div className={styles.footer}>{footer}</div>
                )}
            </nav>
        </SidebarRailContext.Provider>
    );
};

/**
 * The collapse button (variant A): an icon button named by what it does, `aria-expanded` for the
 * state; the same element in both states, so the focus stays on it after a switch.
 */
const SidebarToggle = ({
    isCollapsed,
    onToggle,
    collapseLabel,
    expandLabel,
    navId,
}: SidebarCollapse & { navId: string }) => {
    const label = isCollapsed ? expandLabel : collapseLabel;

    return (
        <SidebarRailTooltip content={label}>
            <button
                type="button"
                className={styles.toggle}
                aria-label={label}
                aria-expanded={!isCollapsed}
                aria-controls={navId}
                onClick={onToggle}
            >
                {isCollapsed ? (
                    <PanelLeftOpenIcon aria-hidden />
                ) : (
                    <PanelLeftCloseIcon aria-hidden />
                )}
            </button>
        </SidebarRailTooltip>
    );
};

interface SidebarProfileRowProps {
    to: To;
    /** A 32 Avatar, decorative. */
    avatar: ReactNode;
    /** The user's name. */
    name: string;
    /** The translated destination under the name ("Account"). */
    meta: string;
}

/**
 * The profile row: avatar 32, name and "Account"; a link to the account settings. In the rail
 * (KB DSH-033) the avatar alone, with the tooltip "Alex · Account".
 */
const SidebarProfileRow = ({ to, avatar, name, meta }: SidebarProfileRowProps) => (
    <SidebarRailTooltip content={name === '' ? meta : `${name} · ${meta}`}>
        {/* While the name is not known (loading) the row is named by its destination alone. */}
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
    </SidebarRailTooltip>
);

export {
    Sidebar,
    type SidebarCollapse,
    type SidebarItem,
    SidebarProfileRow,
    type SidebarProfileRowProps,
    type SidebarProps,
    SidebarRailTooltip,
};
