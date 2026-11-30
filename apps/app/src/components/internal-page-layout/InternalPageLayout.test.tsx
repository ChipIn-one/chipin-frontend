import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import { InternalPageLayout } from './InternalPageLayout';

const availability = vi.hoisted(() => ({ isVisible: false }));

vi.mock('components/nav-bars', () => ({
    DESKTOP_SHELL_MAX_WIDTH: '1200px',
    DesktopSidebar: () => <aside aria-label="Desktop navigation" />,
    MobileNavBar: () => <nav aria-label="Mobile navigation" />,
}));
vi.mock('components/AddExpenseButton', () => ({
    AddExpenseButton: () => null,
}));
vi.mock('hooks/useAddExpenseAvailability', () => ({
    useAddExpenseAvailability: () => ({ isSoloMode: false, isVisible: availability.isVisible }),
}));

const renderLayout = () =>
    render(
        <MemoryRouter initialEntries={['/dashboard']}>
            <InternalPageLayout>
                <main aria-label="Page content" />
            </InternalPageLayout>
        </MemoryRouter>,
    );

beforeEach(() => {
    availability.isVisible = false;
});

test('renders desktop and mobile navigation around internal page content', () => {
    renderLayout();

    expect(screen.getByRole('complementary', { name: 'Desktop navigation' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Mobile navigation' })).toBeTruthy();
    expect(screen.getByRole('main', { name: 'Page content' })).toBeTruthy();
});

test.each([true, false])(
    'reserves the FAB clearance under the content only while the FAB shows (%s, #1035)',
    isVisible => {
        availability.isVisible = isVisible;
        renderLayout();

        const content = screen.getByRole('main', { name: 'Page content' }).parentElement;

        expect(content?.getAttribute('data-fab-clearance')).toBe(String(isVisible));
    },
);
