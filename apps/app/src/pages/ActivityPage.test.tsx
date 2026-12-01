// #1015: the Activity page wiring: the large TopBar, pull to refresh reads the feed again, and a
// failed refresh with the feed shown has a Retry line.
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { ActivityPage } from './ActivityPage';

import 'i18n/index';

const log = vi.hoisted(() => ({
    refresh: vi.fn(() => Promise.resolve()),
    reload: vi.fn(),
    hasRefreshError: false,
}));

vi.mock('hooks/useSelfActivity', () => ({
    useSelfActivityLog: () => log,
}));

vi.mock('features/activity', () => ({
    ActivitySidebar: () => null,
    ActivityList: () => <p data-testid="activity-list" />,
}));

vi.mock('components/AddExpenseButton', () => ({
    AddExpenseButton: () => null,
}));

vi.mock('components/internal-page-layout', () => ({
    InternalPageColumnsFromSm: ({ children }: { children: React.ReactNode }) => children,
}));

beforeEach(() => {
    vi.clearAllMocks();
    log.hasRefreshError = false;
});

test('the page title is the large TopBar heading', () => {
    render(<ActivityPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Your activity' })).toBeTruthy();
});

test('pull to refresh at the top reads the feed again', () => {
    render(<ActivityPage />);
    const list = screen.getByTestId('activity-list');

    fireEvent.touchStart(list, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(list, { touches: [{ clientY: 300 }] });
    fireEvent.touchEnd(list, { touches: [] });

    expect(log.refresh).toHaveBeenCalledOnce();
});

test('a failed refresh with the feed shown: the feed stays and Retry reads it again', async () => {
    log.hasRefreshError = true;
    render(<ActivityPage />);

    expect(screen.getByTestId('activity-list')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(log.reload).toHaveBeenCalledOnce();
});
