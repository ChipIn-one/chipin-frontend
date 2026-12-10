import type { LucideIcon } from 'lucide-react';
import { ChartBarIcon, ChartPieIcon, SettingsIcon, UsersIcon } from 'lucide-react';

import { ROUTES } from 'constants/routes';

type NavSection = 'home' | 'friends' | 'activity' | 'settings';

interface NavElement {
    section: NavSection;
    labelKey: string;
    /** `null`: the Home route, which depends on the mode (`getPreferredModeRoute`). */
    route: string | null;
    Icon: LucideIcon;
}

/**
 * The four sections in the tab bar order (Comp-Nav "TabBar"): Home (the production chart-pie
 * icon), Friends, Activity, Settings. One `Icon:` line per entry: the site landing device mock is
 * checked against these glyphs and this order (apps/site HomePage.test.ts).
 */
const NAV_ELEMENTS: readonly NavElement[] = [
    {
        section: 'home',
        labelKey: 'nav.home',
        route: null,
        Icon: ChartPieIcon,
    },
    {
        section: 'friends',
        labelKey: 'nav.friends',
        route: ROUTES.FRIENDS,
        Icon: UsersIcon,
    },
    {
        section: 'activity',
        labelKey: 'nav.activity',
        route: ROUTES.ACTIVITY,
        Icon: ChartBarIcon,
    },
    {
        section: 'settings',
        labelKey: 'nav.settings',
        route: ROUTES.SETTINGS,
        Icon: SettingsIcon,
    },
];

/** The phone tab bar order: Home, Friends, Activity, Settings. */
const TAB_BAR_SECTIONS: readonly NavSection[] = ['home', 'friends', 'activity', 'settings'];

/** The desktop sidebar order (Comp-Nav "Sidebar", the production order). */
const SIDEBAR_SECTIONS: readonly NavSection[] = ['home', 'activity', 'friends', 'settings'];

interface ResolvedNavElement {
    labelKey: string;
    href: string;
    Icon: LucideIcon;
}

const getNavElements = (sections: readonly NavSection[], homeRoute: string): ResolvedNavElement[] =>
    sections.flatMap(section =>
        NAV_ELEMENTS.filter(element => element.section === section).map(
            ({ labelKey, route, Icon }) => ({ labelKey, href: route ?? homeRoute, Icon }),
        ),
    );

const DESKTOP_SIDEBAR_WIDTH = '280px';
/** #419 (KB DSH-033): the icon rail, the 44 touch target plus 12 each side (68). */
const DESKTOP_RAIL_WIDTH = 'calc(var(--cp-touch-target) + 2 * var(--cp-space-3))';
// 1136px is the Radix `--container-4` (Container size 4); there is no `--cp-*` container token.
// packages/tokens/tokens.test.ts reads this literal to check --cp-width-shell: keep it a template.
const DESKTOP_SHELL_MAX_WIDTH = `calc(${DESKTOP_SIDEBAR_WIDTH} + 1136px + var(--cp-space-6))`;
/**
 * With the rail the shell is as much narrower as the navigation (KB DSH-029, DSH-033): the page
 * keeps the same room and stays centred; rows are not stretched wider.
 */
const DESKTOP_RAIL_SHELL_MAX_WIDTH = `calc(${DESKTOP_RAIL_WIDTH} + 1136px + var(--cp-space-6))`;

export {
    DESKTOP_RAIL_SHELL_MAX_WIDTH,
    DESKTOP_RAIL_WIDTH,
    DESKTOP_SHELL_MAX_WIDTH,
    DESKTOP_SIDEBAR_WIDTH,
    getNavElements,
    NAV_ELEMENTS,
    type NavElement,
    type NavSection,
    SIDEBAR_SECTIONS,
    TAB_BAR_SECTIONS,
};
