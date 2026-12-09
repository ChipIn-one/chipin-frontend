import type { QueryClient } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ActivityPreview } from 'entities/activity';
import { activityKeys } from 'entities/activity';
import { currencyRatesKeys, EMPTY_CURRENCY_RATES } from 'entities/currency-rates';
import { dashboardKeys } from 'entities/dashboard';
import type { Group } from 'entities/groups';
import { groupsKeys } from 'entities/groups';
import { usersKeys } from 'entities/users';
import { useAuthStore } from 'store/authStore';
import { domainPreview } from 'test/activityFixtures';
import { testGroup } from 'test/groupFixtures';
import { groupsListData } from 'test/groupsList';
import { createKnownUser } from 'test/knownUsers';
import { setupMswServer } from 'test/mswServer';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { DashboardPage } from './DashboardPage';

// The viewport: the `lg` query (1280, MEDIA_QUERIES.fromLg) matches only while `isDesktop`. Set
// before any module loads (the PWA store reads the display mode when it loads).
const layout = vi.hoisted(() => {
    const state = { isDesktop: false };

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

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

vi.mock('hooks/useInfiniteScroll', () => ({
    useInfiniteScroll: () => vi.fn(),
}));

const HOME_TITLE = vi.hoisted(() => 'Home');

vi.mock('components/home-top-bar', () => ({
    HomeTopBar: () => <h1>{HOME_TITLE}</h1>,
}));

vi.mock('components/dashboard-summary', () => ({
    DashboardSummary: () => <section aria-label="dashboard-summary" />,
}));

// A stand-in for the group cards, or the real ones for a test that sets `real`.
const groupsCardsMode = vi.hoisted(() => ({ real: false }));

vi.mock('components/GroupsCards', async importOriginal => {
    const { GroupsCards: RealGroupsCards } =
        await importOriginal<typeof import('components/GroupsCards')>();

    return {
        GroupsCards: (props: { groups: Group[]; label: string; variant?: 'list' | 'pane' }) =>
            groupsCardsMode.real ? (
                <RealGroupsCards {...props} />
            ) : (
                <section aria-label="groups" data-variant={props.variant ?? 'list'} />
            ),
    };
});

// The Create group triggers as they are (the dialog has its own tests).
vi.mock('components/modals', () => ({
    CreateUpdateGroupModal: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('components/modals/create-update-group-modal', () => ({
    CreateUpdateGroupModal: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

vi.mock('components/EmptyStateAddExpenseButton', () => ({
    useEmptyStateAddExpenseAction: () => undefined,
}));

// The feed lists the preview ids it is given (the rows have their own tests).
vi.mock('features/activity', async importOriginal => ({
    ...(await importOriginal<typeof import('features/activity')>()),
    ActivityEventsList: ({
        children,
        emptyState,
        previews,
    }: {
        children?: React.ReactNode;
        emptyState?: React.ReactNode;
        previews: readonly ActivityPreview[];
    }) => (
        <div data-testid="activity-list">
            {previews.map(preview => (
                <p key={preview.parent.id} data-testid="feed-row">
                    {preview.parent.id}
                </p>
            ))}
            {previews.length === 0 && emptyState}
            {children}
        </div>
    ),
}));

setupMswServer();
let client: QueryClient;

const currentUser = {
    id: 'user-1',
    email: 'owner@example.com',
    displayName: 'Owner',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'self-invite',
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
    createdAt: 1,
    updatedAt: 1,
} satisfies SelfUser;

/** A preview whose chain starts with `action` (only the action matters to the Home feed). */
const previewOf = (id: string, action: string): ActivityPreview => {
    const { parent, lastEvent } = domainPreview(id);

    return {
        parent: { ...parent, action, metadata: null },
        lastEvent: { ...lastEvent, action, metadata: null },
    };
};

const FEED = [
    domainPreview('expense-1'),
    previewOf('group-1', ACTIVITY_ACTIONS.GROUP_CREATED),
    previewOf('settlement-1', ACTIVITY_ACTIONS.SETTLEMENT_CREATED),
    previewOf('member-1', ACTIVITY_ACTIONS.MEMBER_JOINED),
];

/** The ordinary dashboard (one friend, so no welcome) with the feed as a finished load leaves it. */
const seedDashboard = (
    items: ActivityPreview[] = FEED,
    groups: Group[] = [testGroup('group-1')],
) => {
    client.setQueryData(dashboardKeys.balances(), []);
    client.setQueryData(activityKeys.self({ view: 'previews' }), {
        pages: [{ items, nextCursor: null }],
        pageParams: [null],
    });
    client.setQueryData(currencyRatesKeys.all, EMPTY_CURRENCY_RATES);
    client.setQueryData(usersKeys.known(), [createKnownUser('friend-1', [])]);
    client.setQueryData(groupsKeys.list(), groupsListData(groups));
};

const renderPage = () =>
    renderWithQueryClient(
        <MemoryRouter>
            <DashboardPage />
        </MemoryRouter>,
        client,
    );

const feedIds = () => screen.queryAllByTestId('feed-row').map(row => row.textContent);

beforeEach(() => {
    layout.isDesktop = false;
    groupsCardsMode.real = false;
    client = createTestQueryClient();
    mountAsUserClient('user-1', client);
    useAuthStore.setState({ status: 'authenticated' });
    client.setQueryData(usersKeys.self(), currentUser);
});

test('DSH-029 below 1280 px Home keeps its layout: no supporting pane, every feed event', () => {
    seedDashboard();
    renderPage();

    expect(screen.queryByRole('complementary', { name: 'pane.label' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'pane.recentActivity' })).toBeNull();
    expect(screen.getByRole('region', { name: 'groups' }).dataset.variant).toBe('list');
    expect(feedIds()).toEqual(['expense-1', 'group-1', 'settlement-1', 'member-1']);
});

test('DSH-029 DSH-031 from 1280 px the balance card and the groups are in the supporting pane', () => {
    layout.isDesktop = true;
    seedDashboard();
    renderPage();

    const pane = screen.getByRole('complementary', { name: 'pane.label' });
    const summary = within(pane).getByRole('region', { name: 'dashboard-summary' });
    const groups = within(pane).getByRole('region', { name: 'groups' });

    // The balance card first, then the groups; the title row is outside the pane.
    expect(summary.compareDocumentPosition(groups) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(groups.dataset.variant).toBe('pane');
    expect(within(pane).queryByRole('heading', { name: 'Home' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeTruthy();
});

test('DSH-030 from 1280 px the feed shows only expenses and settlements and says so', () => {
    layout.isDesktop = true;
    seedDashboard();
    renderPage();

    expect(screen.getByRole('heading', { level: 2, name: 'pane.recentActivity' })).toBeTruthy();
    expect(screen.getByText('recent.scope')).toBeTruthy();
    expect(feedIds()).toEqual(['expense-1', 'settlement-1']);
});

test('DSH-030 the feed filter chips keep one kind; an empty kind offers Show all, no end of feed', () => {
    const user = userEvent.setup();

    layout.isDesktop = true;
    seedDashboard([
        domainPreview('expense-1'),
        previewOf('group-1', ACTIVITY_ACTIONS.GROUP_CREATED),
    ]);
    renderPage();

    const filters = screen.getByRole('group', { name: 'filtersLabel' });

    expect(
        within(filters)
            .getAllByRole('button')
            .map(chip => chip.textContent),
    ).toEqual(['filterAll', 'filterExpenses', 'filterSettlements']);

    return user
        .click(within(filters).getByRole('button', { name: 'filterSettlements' }))
        .then(() => {
            expect(feedIds()).toEqual([]);
            // No end-of-feed line under the filter's empty state.
            expect(screen.queryByText('activity:endOfFeed')).toBeNull();
            return user.click(screen.getByRole('button', { name: 'activity:showAllAction' }));
        })
        .then(() => {
            expect(feedIds()).toEqual(['expense-1']);
            expect(
                within(filters)
                    .getByRole('button', { name: 'filterAll' })
                    .getAttribute('aria-pressed'),
            ).toBe('true');
        });
});

test('DSH-029 desktop Home opens with no text field focused', () => {
    layout.isDesktop = true;
    groupsCardsMode.real = true;
    seedDashboard(FEED, [testGroup('group-1'), testGroup('group-2')]);
    renderPage();

    const pane = screen.getByRole('complementary', { name: 'pane.label' });

    expect(within(pane).getByRole('region', { name: 'groups.title' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(document.body);
});

test('DSH-031 desktop Home without groups shows the No groups state with Create group in the pane', () => {
    layout.isDesktop = true;
    groupsCardsMode.real = true;
    seedDashboard(FEED, []);
    renderPage();

    const pane = screen.getByRole('complementary', { name: 'pane.label' });

    expect(within(pane).getByText('dashboard:groups.emptyTitle')).toBeTruthy();
    expect(within(pane).getByRole('button', { name: 'common:buttons.createGroup' })).toBeTruthy();
    expect(within(pane).queryByRole('region', { name: 'groups.title' })).toBeNull();
});

test('DSH-029 on desktop the Home title row is the first row of the content pane, level with the supporting pane', () => {
    layout.isDesktop = true;
    seedDashboard();
    renderPage();

    const title = screen.getByRole('heading', { level: 1, name: 'Home' });
    const pane = screen.getByRole('complementary', { name: 'pane.label' });
    const feedHeading = screen.getByRole('heading', { level: 2, name: 'pane.recentActivity' });
    const feed = screen.getByTestId('activity-list');
    // The panes' common parent holds the content pane, then the aside: both start the row.
    const panes = pane.parentElement;
    const contentPane = panes?.firstElementChild;

    expect(contentPane).not.toBe(pane);
    expect(panes?.lastElementChild).toBe(pane);
    expect(contentPane?.contains(title)).toBe(true);
    expect(contentPane?.contains(feed)).toBe(true);
    expect(pane.contains(title)).toBe(false);
    // The title row (HomeTopBar, mocked as its title) opens the content pane.
    expect(contentPane?.firstElementChild).toBe(title);
    expect(
        title.compareDocumentPosition(feedHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(title.compareDocumentPosition(feed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Nothing of the page sits above the two panes.
    expect(panes?.previousElementSibling).toBeNull();
});
