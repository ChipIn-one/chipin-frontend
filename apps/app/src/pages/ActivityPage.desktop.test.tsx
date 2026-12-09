// ACT-043 (#1235): from `lg` the Activity page is list-detail: the title row, the type filter and
// the feed in the content pane, the selected row's details in the supporting pane.
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import { domainPreview } from 'test/activityFixtures';
import { renderWithQueryClient } from 'test/renderWithQueryClient';

import { ActivityPage } from './ActivityPage';

import 'i18n/index';

// The viewport: the `lg` query (1280, MEDIA_QUERIES.fromLg) matches only while `isDesktop`.
const layout = vi.hoisted(() => {
    const state = { isDesktop: true };

    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
            matches: state.isDesktop && query === '(min-width: 1280px)',
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        }),
    });
    return state;
});

const log = vi.hoisted(() => ({
    refresh: vi.fn(() => Promise.resolve()),
    reload: vi.fn(),
    hasRefreshError: false,
    isLoading: false,
}));

vi.mock('hooks/useSelfActivity', () => ({
    useSelfActivityLog: () => log,
}));

vi.mock('hooks/useSelfUser', () => ({
    useSelfUser: () => ({ id: 'user-2' }),
    useUserSetting: () => true,
}));

// The selected chain is still loading: the pane shows its skeleton.
vi.mock('hooks/useActivityHistory', () => ({
    useActivityHistory: () => ({
        parent: undefined,
        events: [],
        isLoading: true,
        isError: false,
        isOffline: false,
        hasInvalidEvents: false,
        reload: vi.fn(),
    }),
}));

vi.mock('components/AddExpenseButton', () => ({
    AddExpenseButton: () => null,
}));

// The feed: two real expense rows (the list itself has its own tests).
vi.mock('features/activity', async importOriginal => {
    const original = await importOriginal<typeof import('features/activity')>();
    const rows = [domainPreview('p1').parent, domainPreview('p2').parent];

    return {
        ...original,
        ActivityList: () => (
            <div data-testid="activity-list">
                {rows.map(event => (
                    <original.ActivityEvent key={event.id} event={event} />
                ))}
            </div>
        ),
    };
});

beforeEach(() => {
    vi.clearAllMocks();
    layout.isDesktop = true;
    log.hasRefreshError = false;
});

const renderPage = () =>
    renderWithQueryClient(
        <MemoryRouter initialEntries={['/activity']}>
            <Routes>
                <Route path="/activity" element={<ActivityPage />} />
                <Route path="*" element={<p data-testid="navigated" />} />
            </Routes>
        </MemoryRouter>,
    );

test('ACT-043 DSH-029 the title row and the filter in the content pane; the title takes the focus', () => {
    renderPage();

    const title = screen.getByRole('heading', { level: 1, name: 'Your activity' });

    expect(document.activeElement).toBe(title);
    expect(screen.getByRole('group', { name: 'Activity filters' })).toBeTruthy();
    expect(screen.getByTestId('activity-list')).toBeTruthy();
});

test('ACT-043 with no row selected the pane asks to select one', () => {
    renderPage();

    const pane = screen.getByRole('complementary', { name: 'Activity details' });

    expect(within(pane).getByText('Select an activity to see its details.')).toBeTruthy();
});

test('ACT-043 a click selects the row for the pane instead of leaving the page', async () => {
    renderPage();

    const [first, second] = within(screen.getByTestId('activity-list')).getAllByRole('link');

    if (!first || !second) {
        throw new Error('the feed has two rows');
    }

    await userEvent.click(first);

    expect(screen.queryByTestId('navigated')).toBeNull();
    expect(first.getAttribute('aria-current')).toBe('true');
    expect(second.hasAttribute('aria-current')).toBe(false);
    expect(
        within(screen.getByRole('complementary', { name: 'Activity details' }))
            .getAllByRole('status')
            .some(item => item.getAttribute('aria-busy') === 'true'),
    ).toBe(true);

    await userEvent.click(second);

    expect(first.hasAttribute('aria-current')).toBe(false);
    expect(second.getAttribute('aria-current')).toBe('true');
});

const feedRows = (): [HTMLElement, HTMLElement] => {
    const [first, second] = within(screen.getByTestId('activity-list')).getAllByRole('link');

    if (!first || !second) {
        throw new Error('the feed has two rows');
    }
    return [first, second];
};

test('ACT-043 a ctrl or meta click is left to the browser: no selection, no preventDefault', () => {
    renderPage();

    const [first, second] = feedRows();

    // `fireEvent` returns false when a handler called preventDefault.
    expect(fireEvent.click(first, { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(second, { metaKey: true })).toBe(true);
    expect(first.hasAttribute('aria-current')).toBe(false);
    expect(second.hasAttribute('aria-current')).toBe(false);
});

test('ACT-043 Enter on a focused row selects it and keeps the focus on the row', async () => {
    renderPage();

    const [first] = feedRows();

    first.focus();
    await userEvent.keyboard('{Enter}');

    expect(first.getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(first);
    expect(screen.queryByTestId('navigated')).toBeNull();
});

test('ACT-043 the selected row keeps its real href', async () => {
    renderPage();

    const [first] = feedRows();

    await userEvent.click(first);

    expect(first.getAttribute('aria-current')).toBe('true');
    expect(first.getAttribute('href')).toBe('/activity/p1');
});

test('ACT-043 below `lg` a row still opens its page and there is no pane', async () => {
    layout.isDesktop = false;
    renderPage();

    expect(screen.queryByRole('complementary', { name: 'Activity details' })).toBeNull();
    const [first] = within(screen.getByTestId('activity-list')).getAllByRole('link');

    if (!first) {
        throw new Error('the feed has a row');
    }

    expect(first.hasAttribute('aria-current')).toBe(false);
    await userEvent.click(first);

    expect(screen.getByTestId('navigated')).toBeTruthy();
});
