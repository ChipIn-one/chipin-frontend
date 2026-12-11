import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import { useSidebarStore } from 'store/ui-prefs';

import { InternalPageLayout } from './InternalPageLayout';
import layoutCss from './InternalPageLayout.module.css?raw';

const availability = vi.hoisted(() => ({ isVisible: false }));

vi.mock('components/nav-bars', () => ({
    DESKTOP_SHELL_MAX_WIDTH: '1200px',
    DESKTOP_RAIL_SHELL_MAX_WIDTH: '988px',
    AppSidebar: () => <aside aria-label="Desktop navigation" />,
    AppTabBar: () => <nav aria-label="Mobile navigation" />,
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
    useSidebarStore.setState({ isCollapsed: false });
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

test('DSH-024 #1145 the content reserves the tab bar only below 1024 px (to 1023 px)', () => {
    const clearance =
        /@media \(max-width: (\d+)px\)\s*\{\s*\.content\s*\{\s*padding-bottom: calc\(var\(--cp-bar-height\)/.exec(
            layoutCss,
        );

    expect(clearance?.[1]).toBe('1023');
});

test('DSH-029 DSH-033 the shell narrows with the rail, so the page keeps its widths and stays centred', () => {
    renderLayout();

    const shell = screen
        .getByRole('main', { name: 'Page content' })
        .closest('[style*="max-width"]');

    expect(shell?.getAttribute('style')).toContain('1200px');

    act(() => {
        useSidebarStore.getState().setIsCollapsed(true);
    });

    expect(shell?.getAttribute('style')).toContain('988px');
    useSidebarStore.getState().setIsCollapsed(false);
});
