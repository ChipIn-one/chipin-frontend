// #1015: Sidebar: logo, section rows as links with aria-current, extra rows, the profile row.
// #419 (KB DSH-033): the collapse button and the icon rail.
import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChartBarIcon, ChartPieIcon } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test } from 'vitest';

import { Sidebar, SidebarProfileRow, SidebarRailTooltip } from './Sidebar';

import styles from './Sidebar.module.css';

const LOGO = 'Logo';
const INITIALS = 'AL';
const DEV_MENU = 'Developer menu';

const renderSidebar = () =>
    render(
        <MemoryRouter>
            <Sidebar
                aria-label="Main"
                logo={<a href="/dashboard">{LOGO}</a>}
                items={[
                    { to: '/dashboard', label: 'Home', icon: <ChartPieIcon />, isActive: false },
                    { to: '/activity', label: 'Activity', icon: <ChartBarIcon />, isActive: true },
                ]}
                footer={
                    <SidebarProfileRow
                        to="/settings"
                        avatar={<span aria-hidden>{INITIALS}</span>}
                        name="Alex"
                        meta="Account"
                    />
                }
            >
                <button type="button">{DEV_MENU}</button>
            </Sidebar>
        </MemoryRouter>,
    );

test('the section rows are links in order; the active row has aria-current', () => {
    renderSidebar();

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const home = within(nav).getByRole('link', { name: 'Home' });
    const activity = within(nav).getByRole('link', { name: 'Activity' });

    expect(home.getAttribute('href')).toBe('/dashboard');
    expect(home.hasAttribute('aria-current')).toBe(false);
    expect(activity.getAttribute('aria-current')).toBe('page');
    expect(activity.className).toContain(styles.row);
    expect(activity.className).toContain(styles.rowActive);
    expect(home.className).not.toContain(styles.rowActive);
    expect(home.compareDocumentPosition(activity) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
});

test('the logo on top, extra rows after the sections, the profile row at the bottom', () => {
    renderSidebar();

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const profile = within(nav).getByRole('link', { name: 'Alex, Account' });

    expect(nav.firstElementChild?.textContent).toBe('Logo');
    expect(screen.getByRole('button', { name: 'Developer menu' })).toBeTruthy();
    expect(profile.getAttribute('href')).toBe('/settings');
    // The profile row is not a section: it never carries aria-current.
    expect(profile.hasAttribute('aria-current')).toBe(false);
    expect(nav.lastElementChild?.contains(profile)).toBe(true);
});

test('the profile row without a name (loading) is named by its destination alone', () => {
    render(
        <MemoryRouter>
            <SidebarProfileRow to="/settings" avatar={null} name="" meta="Account" />
        </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Account' })).toBeTruthy();
});

const COLLAPSE = 'Collapse sidebar';
const EXPAND = 'Expand sidebar';

const CollapsibleSidebar = ({
    isInitiallyCollapsed = false,
}: {
    isInitiallyCollapsed?: boolean;
}) => {
    const [isCollapsed, setIsCollapsed] = useState(isInitiallyCollapsed);

    return (
        <Sidebar
            aria-label="Main"
            collapse={{
                isCollapsed,
                onToggle: () => setIsCollapsed(!isCollapsed),
                collapseLabel: COLLAPSE,
                expandLabel: EXPAND,
            }}
            logo={
                <SidebarRailTooltip content="ChipIn">
                    <a href="/dashboard">{LOGO}</a>
                </SidebarRailTooltip>
            }
            items={[
                { to: '/dashboard', label: 'Home', icon: <ChartPieIcon />, isActive: false },
                { to: '/activity', label: 'Activity', icon: <ChartBarIcon />, isActive: true },
            ]}
            footer={
                <SidebarProfileRow
                    to="/settings"
                    avatar={<span aria-hidden>{INITIALS}</span>}
                    name="Alex"
                    meta="Account"
                />
            }
        />
    );
};

const renderCollapsible = (isInitiallyCollapsed = false) =>
    render(
        <MemoryRouter>
            <Theme>
                <CollapsibleSidebar isInitiallyCollapsed={isInitiallyCollapsed} />
            </Theme>
        </MemoryRouter>,
    );

const tooltipText = () => screen.queryByRole('tooltip', { hidden: true })?.textContent ?? null;

test('DSH-033 the button sits right of the logo, first after it; aria-expanded and the name follow', async () => {
    const user = userEvent.setup();
    renderCollapsible();

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const toggle = within(nav).getByRole('button', { name: COLLAPSE });

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe(nav.id);
    expect(nav.className).not.toContain(styles.rail);

    await user.click(toggle);

    expect(nav.className).toContain(styles.rail);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe(EXPAND);
    // The same element, so the focus stays on it.
    expect(within(nav).getByRole('button', { name: EXPAND })).toBe(toggle);
    expect(document.activeElement).toBe(toggle);

    await user.click(toggle);

    expect(within(nav).getByRole('button', { name: COLLAPSE })).toBe(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(toggle);
});

test('DSH-033 the rail keeps the names, aria-current and the keyboard order', async () => {
    const user = userEvent.setup();
    renderCollapsible(true);

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const order = ['ChipIn', EXPAND, 'Home', 'Activity', 'Alex, Account'];

    expect(within(nav).getByRole('link', { name: 'Activity' }).getAttribute('aria-current')).toBe(
        'page',
    );
    expect(within(nav).getByRole('link', { name: 'Home' }).hasAttribute('aria-current')).toBe(
        false,
    );
    // The label stays in the link as visually hidden text.
    expect(within(nav).getByText('Home').className).toContain(styles.label);

    const focused: string[] = [];
    for (const _ of order) {
        await user.tab();
        const active = document.activeElement;
        focused.push(active?.getAttribute('aria-label') ?? active?.textContent ?? '');
    }
    expect(focused).toEqual([LOGO, EXPAND, 'Home', 'Activity', 'Alex, Account']);
});

test('DSH-033 in the rail each control shows its name as a tooltip on keyboard focus', async () => {
    const user = userEvent.setup();
    renderCollapsible(true);

    await user.tab();
    expect(tooltipText()).toBe('ChipIn');
    await user.tab();
    expect(tooltipText()).toBe(EXPAND);
    await user.tab();
    expect(tooltipText()).toBe('Home');
    await user.tab();
    expect(tooltipText()).toBe('Activity');
    await user.tab();
    expect(tooltipText()).toBe('Alex · Account');
    // Visual only: the name is read once, from the control.
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(document.activeElement?.getAttribute('aria-describedby')).toBeNull();
});

test('DSH-033 the rail shows a name on pointer hover', async () => {
    const user = userEvent.setup();
    renderCollapsible(true);

    await user.hover(screen.getByRole('link', { name: 'Home' }));

    expect(await screen.findByRole('tooltip', { hidden: true })).toBeTruthy();
    expect(tooltipText()).toBe('Home');
});

test('DSH-033 the full navigation shows no tooltips', async () => {
    const user = userEvent.setup();
    renderCollapsible();

    await user.tab();
    await user.tab();
    expect(document.activeElement?.getAttribute('aria-label')).toBe(COLLAPSE);
    await user.tab();
    expect(document.activeElement?.textContent).toBe('Home');
    await user.hover(screen.getByRole('link', { name: 'Activity' }));

    expect(tooltipText()).toBeNull();
});

test('DSH-033 after a keyboard collapse the focused button shows "Expand sidebar" at once', async () => {
    const user = userEvent.setup();
    renderCollapsible();

    await user.tab();
    await user.tab();
    expect(document.activeElement?.getAttribute('aria-label')).toBe(COLLAPSE);
    expect(tooltipText()).toBeNull();

    await user.keyboard('{Enter}');

    expect(document.activeElement?.getAttribute('aria-label')).toBe(EXPAND);
    expect(tooltipText()).toBe(EXPAND);

    // Expanding hides it; collapsing again with the keyboard shows it again.
    await user.keyboard('{Enter}');
    expect(tooltipText()).toBeNull();
    await user.keyboard('{Enter}');
    expect(tooltipText()).toBe(EXPAND);
});
