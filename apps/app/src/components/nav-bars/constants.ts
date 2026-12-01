import type { LucideIcon } from 'lucide-react';
import { ChartBarIcon, ChartPieIcon, SettingsIcon, UsersIcon } from 'lucide-react';

import { ROUTES } from 'constants/routes';

type NavSection = 'home' | 'friends' | 'activity' | 'settings';

interface NavElement {
    section: NavSection;
    labelKey: string;
    href: string;
    Icon: LucideIcon;
}

const getNavElement = (section: NavSection, homeRoute: string): NavElement => {
    switch (section) {
        case 'home':
            // The production Home icon (chart-pie), as on the Comp-Nav board.
            return { section, labelKey: 'nav.home', href: homeRoute, Icon: ChartPieIcon };
        case 'friends':
            return { section, labelKey: 'nav.friends', href: ROUTES.FRIENDS, Icon: UsersIcon };
        case 'activity':
            return { section, labelKey: 'nav.activity', href: ROUTES.ACTIVITY, Icon: ChartBarIcon };
        case 'settings':
            return { section, labelKey: 'nav.settings', href: ROUTES.SETTINGS, Icon: SettingsIcon };
    }
};

/** The phone tab bar order (Comp-Nav "TabBar"): Home, Friends, Activity, Settings. */
const TAB_BAR_SECTIONS: readonly NavSection[] = ['home', 'friends', 'activity', 'settings'];

/** The desktop sidebar order (Comp-Nav "Sidebar", the production order). */
const SIDEBAR_SECTIONS: readonly NavSection[] = ['home', 'activity', 'friends', 'settings'];

const getNavElements = (sections: readonly NavSection[], homeRoute: string): NavElement[] =>
    sections.map(section => getNavElement(section, homeRoute));

const DESKTOP_SIDEBAR_WIDTH = '280px';
// 1136px is the Radix `--container-4` (Container size 4); there is no `--cp-*` container token.
const DESKTOP_SHELL_MAX_WIDTH = `calc(${DESKTOP_SIDEBAR_WIDTH} + 1136px + var(--cp-space-6))`;

export {
    DESKTOP_SHELL_MAX_WIDTH,
    DESKTOP_SIDEBAR_WIDTH,
    getNavElements,
    type NavElement,
    type NavSection,
    SIDEBAR_SECTIONS,
    TAB_BAR_SECTIONS,
};
