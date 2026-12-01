// #1015: TabBar: a named navigation of labelled links, aria-current on the active one, the FAB slot.
import { render, screen, within } from '@testing-library/react';
import { ChartPieIcon, UsersIcon } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test } from 'vitest';

import { TabBar } from './TabBar';

import styles from './TabBar.module.css';

const ADD_EXPENSE = 'Add expense';

const items = [
    { to: '/dashboard', label: 'Home', icon: <ChartPieIcon />, isActive: true },
    { to: '/friends', label: 'Friends', icon: <UsersIcon />, isActive: false },
];

test('labelled links: names are the visible labels, the active one has aria-current', () => {
    render(
        <MemoryRouter>
            <TabBar aria-label="Main" items={items} />
        </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const links = within(nav).getAllByRole('link');

    expect(links.map(link => link.textContent)).toEqual(['Home', 'Friends']);
    expect(links.map(link => link.getAttribute('href'))).toEqual(['/dashboard', '/friends']);
    expect(links[0]?.getAttribute('aria-current')).toBe('page');
    expect(links[1]?.hasAttribute('aria-current')).toBe(false);
    // The icon is decorative: the label alone names the link.
    expect(links[0]?.querySelector('[aria-hidden] svg')).toBeTruthy();
});

test('renders the FAB in its own slot after the items, and passes attributes to the nav', () => {
    render(
        <MemoryRouter>
            <TabBar
                aria-label="Main"
                items={items}
                data-toast-anchor=""
                fab={<button type="button">{ADD_EXPENSE}</button>}
            />
        </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const fab = screen.getByRole('button', { name: 'Add expense' });

    expect(nav.hasAttribute('data-toast-anchor')).toBe(true);
    expect(fab.parentElement?.previousElementSibling?.contains(screen.getByText('Home'))).toBe(
        true,
    );
});

test('no FAB slot without a FAB', () => {
    render(
        <MemoryRouter>
            <TabBar aria-label="Main" items={items} />
        </MemoryRouter>,
    );

    expect(screen.getByRole('navigation').children).toHaveLength(1);
});

test('#1146 only the active item carries the nav pill class (grass-3 pill, dark label)', () => {
    render(
        <MemoryRouter>
            <TabBar aria-label="Main" items={items} />
        </MemoryRouter>,
    );

    const [home, friends] = screen.getAllByRole('link');

    expect(home?.className).toContain(styles.itemActive);
    expect(friends?.className).not.toContain(styles.itemActive);
});
