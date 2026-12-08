import { onlineManager } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import { useAuthStore } from 'store/authStore';
import { setupMswServer } from 'test/mswServer';
import { mountAsUserClient } from 'test/userClient';

import { ActivitySubeventsPage } from './ActivitySubeventsPage';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

vi.mock('components/nav-bars', () => ({
    AppTabBar: () => null,
}));

vi.mock('basics/top-bar', () => ({
    TopBar: ({
        title,
        backTo,
        focusTitleOnOpen = false,
    }: {
        title: string;
        backTo: string;
        focusTitleOnOpen?: boolean;
    }) => (
        <span
            data-testid="page-breadcrumb"
            data-back-to={backTo}
            data-focus-title={String(focusTitleOnOpen)}
        >
            {title}
        </span>
    ),
}));

vi.mock('features/activity', () => ({
    GroupUpdatedDetails: ({ event }: { event: { metadata: { changes?: unknown[] } } }) => (
        <span data-testid="group-updated-details">{event.metadata.changes?.length ?? 0}</span>
    ),
    // The row link's state (EventGroupUpdated, tested there).
    isGroupUpdatedLinkState: (state: unknown) =>
        typeof state === 'object' &&
        state !== null &&
        'activityAction' in state &&
        state.activityAction === 'GROUP_UPDATED',
}));

vi.mock('components/empty-state-preset', () => ({
    EmptyStatePreset: ({ name }: { name: string }) => <span data-testid={`preset-${name}`} />,
}));

vi.mock('components/skeletons/activity-event-skeleton', () => ({
    ActivityEventSkeleton: () => <span data-testid="parent-event-skeleton" />,
}));

vi.mock('./components', () => ({
    ActivitySubeventsDetails: () => <span data-testid="subevents-details" />,
    ActivitySubeventsFeed: ({ history }: { history: { isOffline: boolean } }) => (
        <span data-testid="subevents-feed" data-offline={String(history.isOffline)} />
    ),
    ActivitySubeventsHeader: ({ isUnavailable }: { isUnavailable: boolean }) =>
        isUnavailable ? (
            <span data-testid="parent-unavailable" />
        ) : (
            <span data-testid="subevents-header" />
        ),
}));

const expenseParentEvent = {
    id: 'activity-1',
    seq: 1,
    domain: 'LEDGER',
    action: ACTIVITY_ACTIONS.EXPENSE_CREATED,
    actorUserId: 'user-1',
    actorSnapshot: {
        displayName: 'Alex',
        picture: null,
    },
    subjectType: 'expense',
    subjectId: 'expense-1',
    groupId: null,
    metadata: {
        type: 'expense',
        entryId: 'expense-1',
        groupId: null,
        groupName: null,
        description: 'Dinner',
        amount: 30,
        currency: 'USD',
        payerId: 'user-1',
        payerDisplayName: 'Alex',
        shares: [],
    },
    createdAt: 1_785_328_628,
    parentActivityId: null,
} satisfies AppEvent;

const settlementParentEvent = {
    id: 'activity-1',
    seq: 1,
    domain: 'LEDGER',
    action: ACTIVITY_ACTIONS.SETTLEMENT_CREATED,
    actorUserId: 'user-1',
    actorSnapshot: {
        displayName: 'Alex',
        picture: null,
    },
    subjectType: 'settlement',
    subjectId: 'settlement-1',
    groupId: null,
    metadata: {
        type: 'settlement',
        entryId: 'settlement-1',
        groupId: null,
        groupName: null,
        amount: 30,
        currency: 'USD',
        payerId: 'user-1',
        fromDisplayName: 'Alex',
        toDisplayName: 'Sam',
    },
    createdAt: 1_785_328_628,
    parentActivityId: null,
} satisfies AppEvent;

// The wire shape (`fieldDiffs`): the legacy `AppEvent` type has no diffs.
const groupUpdatedParentEvent = {
    id: 'activity-1',
    seq: 1,
    domain: 'GROUP',
    action: 'GROUP_UPDATED',
    actorUserId: 'user-1',
    actorSnapshot: { displayName: 'Alex', picture: null },
    subjectType: 'group',
    subjectId: 'group-1',
    groupId: 'group-1',
    metadata: {
        type: 'group',
        groupId: 'group-1',
        groupName: 'Lisbon 2027',
        fieldDiffs: [
            { field: 'name', oldValue: 'Lisbon trip', newValue: 'Lisbon 2027' },
            { field: 'type', oldValue: 'OTHER', newValue: 'TRIP' },
        ],
    },
    createdAt: 1_785_328_628,
    parentActivityId: null,
};

const server = setupMswServer();

afterEach(() => {
    useAuthStore.setState({ status: 'unknown' });
});

// Signed in on the user's client; the history of `activity-1` answers with `parentEvent`, or 404
// (`ACTIVITY.NOT_FOUND`) without one. `requests` lists the query of every history read.
// `linkState` is the router state of the link that opened the page (the feed row).
const renderPage = (
    parentEvent: AppEvent | typeof groupUpdatedParentEvent | null,
    linkState?: unknown,
) => {
    const requests: string[] = [];

    useAuthStore.setState({ status: 'authenticated', sessionMode: 'online' });
    mountAsUserClient();
    server.use(
        http.get('*/users/self/activities/:parentActivityId/children', ({ request, params }) => {
            requests.push(`${String(params.parentActivityId)}${new URL(request.url).search}`);
            return parentEvent
                ? HttpResponse.json({ parent: parentEvent, items: [], nextCursor: null })
                : HttpResponse.json({ code: 'ACTIVITY.NOT_FOUND' }, { status: 404 });
        }),
    );

    const view = render(
        <MemoryRouter initialEntries={[{ pathname: '/activity/activity-1', state: linkState }]}>
            <Routes>
                <Route path="/activity/:parentActivityId" element={<ActivitySubeventsPage />} />
            </Routes>
        </MemoryRouter>,
    );

    return { ...view, requests };
};

test('ACT-025 a direct visit reads the history once, without a category filter', async () => {
    const { requests } = renderPage(expenseParentEvent);

    await screen.findByText('subeventsExpenseHistoryTitle');
    expect(requests).toEqual(['activity-1?limit=20']);
});

test('shows a parent fallback when the chain is not found, and still shows the feed', async () => {
    renderPage(null);

    expect(await screen.findByTestId('parent-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('subevents-details')).toBeTruthy();
    expect(screen.getByTestId('subevents-feed')).toBeTruthy();
    // Issue #929: the generic title stays when the chain cannot be loaded.
    expect(screen.getByTestId('page-breadcrumb').textContent).toBe('subeventsTitle');
});

test('renders the expense breadcrumb before the details column', async () => {
    renderPage(expenseParentEvent);

    const breadcrumb = await screen.findByText('subeventsExpenseHistoryTitle');
    const details = screen.getByTestId('subevents-details');

    expect(breadcrumb.textContent).toBe('subeventsExpenseHistoryTitle');
    // #1015: a pushed page: the compact TopBar goes back to Activity.
    expect(breadcrumb.dataset.backTo).toBe('/activity');
    expect(breadcrumb.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
        0,
    );
});

test('preserves the settlement breadcrumb title', async () => {
    renderPage(settlementParentEvent);

    expect((await screen.findByText('subeventsSettlementHistoryTitle')).dataset.testid).toBe(
        'page-breadcrumb',
    );
});

// Issue #929: the page title shows while the history is loading, before the chain is known.
test('shows the generic breadcrumb while the history is loading', async () => {
    const { requests } = renderPage(expenseParentEvent);

    expect(screen.getByTestId('page-breadcrumb').textContent).toBe('subeventsTitle');
    expect(screen.getByTestId('subevents-header')).toBeTruthy();
    await screen.findByText('subeventsExpenseHistoryTitle');
    expect(requests).toHaveLength(1);
});

// Issue #929: offline with nothing cached the load waits for the network; the title still shows.
test('shows the generic breadcrumb offline without a cached history', async () => {
    onlineManager.setOnline(false);

    const { requests, unmount } = renderPage(expenseParentEvent);

    try {
        await waitFor(() => {
            expect(screen.getByTestId('subevents-feed').dataset.offline).toBe('true');
        });
        expect(screen.getByTestId('page-breadcrumb').textContent).toBe('subeventsTitle');
        expect(requests).toHaveLength(0);
        expect(screen.queryByTestId('parent-unavailable')).toBeNull();
    } finally {
        unmount();
        onlineManager.setOnline(true);
    }
});

test('ACT-042 a group update opens its event screen with the changes, back to Activity', async () => {
    renderPage(groupUpdatedParentEvent);

    const details = await screen.findByTestId('group-updated-details');

    // The unknown `type` diff is dropped: one change is shown.
    expect(details.textContent).toBe('1');
    expect(screen.getByTestId('page-breadcrumb').textContent).toBe('event.groupUpdatedTitle');
    expect(screen.getByTestId('page-breadcrumb').dataset.backTo).toBe('/activity');
    expect(screen.queryByTestId('subevents-feed')).toBeNull();
    expect(screen.queryByTestId('subevents-details')).toBeNull();
});

const GROUP_UPDATED_LINK_STATE = { activityAction: 'GROUP_UPDATED' };

test('ACT-042 opened from its row, a group update waits in its own screen, never the history layout', async () => {
    renderPage(groupUpdatedParentEvent, GROUP_UPDATED_LINK_STATE);

    // Before the event loads: the group-update title, its narrow skeleton, no history columns.
    expect(screen.getByTestId('page-breadcrumb').textContent).toBe('event.groupUpdatedTitle');
    expect(screen.getByTestId('parent-event-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('subevents-details')).toBeNull();
    expect(screen.queryByTestId('subevents-header')).toBeNull();

    expect(await screen.findByTestId('group-updated-details')).toBeTruthy();
    expect(screen.queryByTestId('parent-event-skeleton')).toBeNull();
});

test('ACT-042 the group update screen focuses its title on open', async () => {
    renderPage(groupUpdatedParentEvent);

    await screen.findByTestId('group-updated-details');
    expect(screen.getByTestId('page-breadcrumb').dataset.focusTitle).toBe('true');
});

test('ACT-042 opened from its row, a failed load shows a load error in the group update screen', async () => {
    renderPage(null, GROUP_UPDATED_LINK_STATE);

    expect(await screen.findByTestId('preset-loadError')).toBeTruthy();
    expect(screen.getByTestId('page-breadcrumb').textContent).toBe('event.groupUpdatedTitle');
    expect(screen.queryByTestId('parent-unavailable')).toBeNull();
    expect(screen.queryByTestId('subevents-feed')).toBeNull();
});

test('ACT-042 opened from its row offline with nothing cached, the group update screen says so', async () => {
    onlineManager.setOnline(false);

    const { unmount } = renderPage(groupUpdatedParentEvent, GROUP_UPDATED_LINK_STATE);

    try {
        expect(await screen.findByTestId('preset-offline')).toBeTruthy();
        expect(screen.getByTestId('page-breadcrumb').textContent).toBe('event.groupUpdatedTitle');
        expect(screen.queryByTestId('subevents-feed')).toBeNull();
    } finally {
        unmount();
        onlineManager.setOnline(true);
    }
});
