// #1015: Sidebar: logo, section rows as links with aria-current, extra rows, the profile row.
import { render, screen, within } from '@testing-library/react';
import { ChartBarIcon, ChartPieIcon } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test } from 'vitest';

import { Sidebar, SidebarProfileRow } from './Sidebar';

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
