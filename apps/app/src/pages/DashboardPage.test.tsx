import { StrictMode } from 'react';
import { Theme } from '@radix-ui/themes';
import type { QueryClient } from '@tanstack/react-query';
import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { SelfUser } from 'api/chipin.types';
import type { ActivityPreview } from 'entities/activity';
import { activityKeys } from 'entities/activity';
import { currencyRatesKeys, EMPTY_CURRENCY_RATES } from 'entities/currency-rates';
import { dashboardKeys } from 'entities/dashboard';
import type { Group } from 'entities/groups';
import { groupsKeys, groupsListQueryOptions } from 'entities/groups';
import { type KnownUser, knownUsersQueryOptions, usersKeys } from 'entities/users';
import { useAuthStore } from 'store/authStore';
import { domainPreview, wirePreview } from 'test/activityFixtures';
import { groupBalances, groupUser, testGroup } from 'test/groupFixtures';
import { groupsListData } from 'test/groupsList';
import { createKnownUser } from 'test/knownUsers';
import { setupMswServer } from 'test/mswServer';
import { reloadThroughPersister } from 'test/persistedReload';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { DashboardPage } from './DashboardPage';

const useInfiniteScrollMock = vi.hoisted(() =>
    vi.fn<typeof import('hooks/useInfiniteScroll').useInfiniteScroll>(() => vi.fn()),
);

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

vi.mock('hooks/useInfiniteScroll', () => ({
    useInfiniteScroll: useInfiniteScrollMock,
}));

vi.mock('components/dashboard-onboarding', () => ({
    DashboardOnboarding: () => <div data-testid="dashboard-onboarding" />,
}));

const HOME_TITLE = vi.hoisted(() => 'Home');

vi.mock('components/home-top-bar', () => ({
    HomeTopBar: () => <h1>{HOME_TITLE}</h1>,
}));

vi.mock('components/dashboard-summary', () => ({
    DashboardSummary: ({ hasExpenseHistory }: { hasExpenseHistory: boolean }) =>
        hasExpenseHistory ? <div data-testid="dashboard-summary" /> : null,
}));

// The PWA store reads the display mode when its module loads (jsdom has no `matchMedia`); the
// real group cards below load it.
vi.hoisted(() => {
    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
        }),
    });
});

// A stand-in for the group cards, or the real ones for a test that sets `real`.
const groupsCardsMode = vi.hoisted(() => ({ real: false }));

vi.mock('components/GroupsCards', async importOriginal => {
    const { GroupsCards: RealGroupsCards } =
        await importOriginal<typeof import('components/GroupsCards')>();

    return {
        GroupsCards: (props: { groups: Group[]; label: string }) =>
            groupsCardsMode.real ? (
                <RealGroupsCards {...props} />
            ) : (
                <div data-testid="groups-cards" data-count={props.groups.length} />
            ),
    };
});

vi.mock('components/modals', () => ({
    CreateUpdateGroupModal: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('components/internal-page-layout', () => ({
    InternalPageColumnsFromSm: ({
        children,
        sidePanel,
    }: {
        children: React.ReactNode;
        sidePanel: React.ReactNode;
    }) => (
        <div data-testid="dashboard-columns">
            <main data-testid="dashboard-main">{children}</main>
            <aside data-testid="dashboard-side-panel">{sidePanel}</aside>
        </div>
    ),
}));

// The trigger as it is; the trigger-less instance opened by `defaultOpen` (AUTH-080) as a dialog.
vi.mock('components/modals/create-update-group-modal', () => ({
    CreateUpdateGroupModal: ({
        children,
        defaultOpen,
    }: {
        children?: React.ReactNode;
        defaultOpen?: boolean;
    }) =>
        defaultOpen === true ? <div role="dialog" aria-label="Create group" /> : (children ?? null),
}));

vi.mock('components/skeletons', () => ({
    ActivityFeedSkeleton: () => <div data-testid="activity-skeleton" />,
}));

vi.mock('features/activity', () => ({
    ActivityEventsList: ({
        children,
        emptyState,
        previews,
    }: {
        children?: React.ReactNode;
        emptyState?: React.ReactNode;
        previews: readonly unknown[];
    }) => (
        <div data-testid="activity-list">
            {previews.length === 0 && emptyState}
            {children}
        </div>
    ),
}));

// DSH-025: the group InviteSheet as a dialog that names the invite link it opened with.
vi.mock('components/invite', () => ({
    InviteSheet: ({ open, invite }: { open: boolean; invite: { inviteLink: string } }) =>
        open ? <div role="dialog" aria-label="Invite" data-link={invite.inviteLink} /> : null,
}));

const addExpenseAction = vi.hoisted(() => ({ isVisible: true }));

vi.mock('components/EmptyStateAddExpenseButton', () => ({
    useEmptyStateAddExpenseAction: () => {
        const label = 'common:buttons.addExpense';

        return addExpenseAction.isVisible ? <button type="button">{label}</button> : undefined;
    },
}));

const creator = {
    id: 'user-1',
    email: 'owner@example.com',
    displayName: 'Owner',
    firstName: 'Owner',
    lastName: null,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const currentUser = {
    id: creator.id,
    email: creator.email,
    displayName: creator.displayName,
    picture: creator.picture,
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

const singleMemberGroup = {
    id: 'group-1',
    name: 'Group',
    inviteToken: 'invite-token',
    description: null,
    creator,
    members: [
        {
            user: creator,
            balancesByCurrency: {},
        },
    ],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    type: 'OTHER',
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: {
        items: [],
        nextCursor: null,
    },
} satisfies Group;

const activityItem = domainPreview('activity-1');
const FEED_KEY = activityKeys.self({ view: 'previews' });

const server = setupMswServer();
let client: QueryClient;

const BALANCES_URL = '*/dashboard/balances';
const ACTIVITY_URL = '*/users/self/activity-previews';
const RATES_URL = '*/currency-rates';
const KNOWN_USERS_URL = '*/users/known-users';
const SELF_URL = '*/users/self';
const GROUPS_URL = '*/groups';
const badRequest = () =>
    HttpResponse.json({ code: 'SYSTEM.BAD_REQUEST', message: 'Unavailable' }, { status: 400 });

/** Answers `url` with `respond` and counts its requests. */
const countRequests = (url: string, respond: () => Response | Promise<Response>) => {
    const requests: URL[] = [];

    server.use(
        http.get(url, ({ request }) => {
            requests.push(new URL(request.url));
            return respond();
        }),
    );
    return requests;
};

/** The dashboard queries as a restored cache or a finished load leaves them: fresh, no request. */
const seedDashboard = ({
    items = [],
    nextCursor = null,
}: { items?: ActivityPreview[]; nextCursor?: number | null } = {}) => {
    client.setQueryData(dashboardKeys.balances(), []);
    client.setQueryData(FEED_KEY, {
        pages: [{ items, nextCursor }],
        pageParams: [null],
    });
};

const seedRates = () => {
    client.setQueryData(currencyRatesKeys.all, EMPTY_CURRENCY_RATES);
};

const seedFriends = (friends: KnownUser[] = []) => {
    client.setQueryData(usersKeys.known(), friends);
};

// A load of the known users that fails (a 500): with seeded friends it is a failed refresh.
const failFriendsLoad = async () => {
    countRequests(KNOWN_USERS_URL, badRequest);
    await client.prefetchQuery({ ...knownUsersQueryOptions(), staleTime: 0 });
};

// The groups list as a restored cache or a finished load leaves it: fresh, no request.
const seedGroups = (groups: Group[] = []) => {
    client.setQueryData(groupsKeys.list(), groupsListData(groups));
};

// A load of the groups list that fails (a 400): with seeded groups it is a failed refresh.
const failGroupsLoad = async () => {
    countRequests(GROUPS_URL, badRequest);
    await client.prefetchInfiniteQuery({ ...groupsListQueryOptions(), staleTime: 0 });
};

const friend = (lastUsedCurrency: string | null = null) =>
    createKnownUser('friend-1', [], { lastUsedCurrency });

const resolveDashboardOnboardingData = () => {
    seedDashboard();
    seedRates();
    seedFriends();
    seedGroups();
};

const renderPage = () =>
    renderWithQueryClient(
        <MemoryRouter>
            <DashboardPage />
        </MemoryRouter>,
        client,
    );

/** The page at `url` in StrictMode, with its router to read the address. */
const renderPageAt = (url: string) => {
    const router = createMemoryRouter([{ path: '/dashboard', element: <DashboardPage /> }], {
        initialEntries: [url],
    });

    renderWithQueryClient(
        <StrictMode>
            <Theme>
                <RouterProvider router={router} />
            </Theme>
        </StrictMode>,
        client,
    );
    return router;
};

beforeEach(() => {
    vi.clearAllMocks();
    addExpenseAction.isVisible = true;
    groupsCardsMode.real = false;
    client = createTestQueryClient();
    mountAsUserClient('user-1', client);
    useAuthStore.setState({ status: 'authenticated' });
    client.setQueryData(usersKeys.self(), currentUser);
});

test('DSH-007 renders welcome only for no friends and no groups', () => {
    resolveDashboardOnboardingData();
    renderPage();

    const main = screen.getByTestId('dashboard-main');
    expect(within(main).getByTestId('dashboard-onboarding')).toBeTruthy();
    expect(within(main).queryByTestId('activity-list')).toBeNull();
});

test('DSH-011: Welcome renders no side groups section at any width', () => {
    resolveDashboardOnboardingData();

    renderPage();

    const sidePanel = screen.getByTestId('dashboard-side-panel');
    expect(screen.queryByTestId('dashboard-groups-section')).toBeNull();
    expect(within(sidePanel).queryByText('dashboard:groups.emptyTitle')).toBeNull();
    expect(screen.getByTestId('dashboard-onboarding')).toBeTruthy();
});

test('DSH-011 keeps No groups visible on mobile once a friend exists', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);

    renderPage();

    const groupsSection = screen.getByTestId('dashboard-groups-section');
    expect(groupsSection.className).not.toContain('rt-r-display-none');
    expect(screen.getByText('dashboard:groups.emptyTitle')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-onboarding')).toBeNull();
});

test('DSH-013 DSH-022 puts the one Create group action below No groups yet, with a hidden spot', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);

    renderPage();

    const side = screen.getByTestId('dashboard-side-panel');
    const label = within(side).getByText('dashboard:groups.emptyTitle');
    const card = label.closest('[data-empty-state]');
    const action = within(side).getByRole('button', { name: 'common:buttons.createGroup' });

    expect(card?.querySelector('[data-empty-state-action]')?.contains(action)).toBe(true);
    expect(card?.lastElementChild?.hasAttribute('data-empty-state-action')).toBe(true);
    expect(card?.querySelector('[data-size="spot"]')?.getAttribute('aria-hidden')).toBe('true');
});

test('DSH-012 does not reserve vertical space when the Dashboard summary is empty', () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);

    renderPage();

    const side = screen.getByTestId('dashboard-side-panel');
    const groups = within(side).getByTestId('groups-cards');
    const panelLayout = side.firstElementChild;

    // The greeting moved into the Home TopBar (#1015): the empty summary leaves the groups alone.
    expect(panelLayout?.children).toHaveLength(1);
    expect(panelLayout?.lastElementChild?.contains(groups)).toBe(true);
});

test('DSH-012 shows settled summary after direct-friend expense history', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend('USD')]);

    renderPage();

    expect(screen.getByTestId('dashboard-summary')).toBeTruthy();
    expect(screen.getByTestId('activity-list')).toBeTruthy();
});

test('DSH-012 hides settled summary without direct-friend or group history', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);

    renderPage();

    expect(screen.queryByTestId('dashboard-summary')).toBeNull();
});

test('DSH-009 renders normal Dashboard for a one-member group with empty activity', () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    renderPage();

    const main = screen.getByTestId('dashboard-main');
    const sidePanel = screen.getByTestId('dashboard-side-panel');
    expect(within(main).queryByTestId('dashboard-onboarding')).toBeNull();
    expect(within(main).getByTestId('activity-list')).toBeTruthy();
    expect(within(sidePanel).getByTestId('groups-cards').dataset.count).toBe('1');
});

test('DSH-009 renders normal Dashboard for a connected friend with no activity', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);
    renderPage();

    expect(screen.queryByTestId('dashboard-onboarding')).toBeNull();
    expect(screen.getByTestId('activity-list')).toBeTruthy();
});

test('DSH-022: no groups and no activity show one picture per screen, in the groups section', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);
    renderPage();

    const pictures = document.querySelectorAll('[data-art-size]');
    const feedState = screen
        .getByText('activity:emptyNext.friend.title')
        .closest('[data-empty-state]');

    expect(pictures).toHaveLength(1);
    expect(screen.getByTestId('dashboard-groups-section').contains(pictures[0] ?? null)).toBe(true);
    expect(feedState?.hasAttribute('data-art-size')).toBe(false);
});

test('DSH-022: with a group and expense history, an empty Home feed keeps its spot picture', () => {
    resolveDashboardOnboardingData();
    seedGroups([{ ...singleMemberGroup, lastUsedCurrency: 'USD' }]);
    renderPage();

    const feedState = within(screen.getByTestId('activity-list'))
        .getByText('activity:emptyTitle')
        .closest('[data-empty-state]');

    expect(feedState?.querySelector('[data-size="spot"]')).toBeTruthy();
});

test('EXP-065: an empty Dashboard feed offers the Add Expense action in its empty state', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);
    renderPage();

    const card = screen.getByText('activity:emptyNext.friend.title').closest('[data-empty-state]');

    expect(card).not.toBeNull();
    expect(card?.querySelector('[data-empty-state-action]')?.textContent).toBe(
        'common:buttons.addExpense',
    );
});

test('EXP-065: without the shell Add Expense action the empty Dashboard feed has no action slot', () => {
    addExpenseAction.isVisible = false;
    resolveDashboardOnboardingData();
    seedFriends([friend()]);
    renderPage();

    const card = screen.getByText('activity:emptyNext.friend.title').closest('[data-empty-state]');

    expect(card).not.toBeNull();
    expect(card?.querySelector('[data-empty-state-action]')).toBeNull();
});

test('EXP-065: a Dashboard feed with activity shows no empty-state Add Expense', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend('USD')]);
    seedDashboard({ items: [activityItem] });
    renderPage();

    expect(screen.queryByText('activity:emptyTitle')).toBeNull();
    expect(screen.queryByRole('button', { name: 'common:buttons.addExpense' })).toBeNull();
});

const member = groupUser('user-2', 'Member');

/** A group of the user alone, or with a second member (`withPeople`). */
const ownGroup = (id: string, { withPeople = false, createdAt = 1 } = {}): Group =>
    testGroup(id, {
        creator,
        createdAt,
        members: withPeople
            ? [
                  { user: creator, balancesByCurrency: {} },
                  { user: member, balancesByCurrency: {} },
              ]
            : [{ user: creator, balancesByCurrency: {} }],
    });

/** The DSH-032 card: the section named by its h3 title. */
const nextStepCard = (title: string) => {
    const card = screen.getByRole('region', { name: title });

    // Below `lg` Home has no h2: the card's title is one.
    expect(within(card).getByRole('heading', { level: 2, name: title })).toBeTruthy();
    return card;
};

test('DSH-032 a new account keeps the welcome and shows no feed card', () => {
    resolveDashboardOnboardingData();
    renderPage();

    expect(screen.getByTestId('dashboard-onboarding')).toBeTruthy();
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByText(/activity:emptyNext/)).toBeNull();
});

test('DSH-032 a group with people: No expenses yet, the Empty scene and a secondary Add expense', () => {
    resolveDashboardOnboardingData();
    seedGroups([ownGroup('g-1', { withPeople: true })]);
    renderPage();

    const card = nextStepCard('activity:emptyNext.group.title');

    expect(within(card).getByText('activity:emptyNext.group.description')).toBeTruthy();
    expect(within(card).getAllByRole('button')).toHaveLength(1);
    expect(within(card).getByRole('button', { name: 'common:buttons.addExpense' })).toBeTruthy();
    const art = within(card).getByTestId('empty-scene').parentElement;
    expect(art?.getAttribute('data-size')).toBe('card');
    expect(art?.getAttribute('aria-hidden')).toBe('true');
    expect(document.activeElement).not.toBe(within(card).getByRole('button'));
});

test('DSH-032 DSH-025 one waiting group: its name, the Invite scene and Invite people for it', async () => {
    addExpenseAction.isVisible = false;
    resolveDashboardOnboardingData();
    seedGroups([ownGroup('g-1')]);
    renderPage();

    const card = nextStepCard('activity:emptyNext.waiting.title');

    expect(within(card).getByText('activity:emptyNext.waiting.description')).toBeTruthy();
    const art = card.querySelector('[data-art-size="card"] > [aria-hidden="true"]');

    // The Invite scene, not the Empty one, hidden from assistive technology.
    expect(art?.querySelector('svg')).toBeTruthy();
    expect(within(card).queryByTestId('empty-scene')).toBeNull();
    expect(within(card).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'common:buttons.addExpense' })).toBeNull();

    await userEvent.click(
        within(card).getByRole('button', { name: 'common:buttons.invitePeople' }),
    );

    expect(screen.getByRole('dialog').dataset.link).toContain('invite-g-1');
});

test('DSH-032 DSH-025 several waiting groups: no group named, Invite people opens the newest', async () => {
    addExpenseAction.isVisible = false;
    resolveDashboardOnboardingData();
    seedGroups([ownGroup('g-old', { createdAt: 1 }), ownGroup('g-new', { createdAt: 5 })]);
    renderPage();

    const card = nextStepCard('activity:emptyNext.waiting.title');

    expect(within(card).getByText('activity:emptyNext.waiting.descriptionMany')).toBeTruthy();

    await userEvent.click(
        within(card).getByRole('button', { name: 'common:buttons.invitePeople' }),
    );

    expect(screen.getByRole('dialog').dataset.link).toContain('invite-g-new');
});

test('DSH-032 EXP-061 without the shell Add expense the group card has no Add expense', () => {
    addExpenseAction.isVisible = false;
    resolveDashboardOnboardingData();
    seedGroups([ownGroup('g-1', { withPeople: true })]);
    renderPage();

    const card = nextStepCard('activity:emptyNext.group.title');

    expect(within(card).queryByRole('button')).toBeNull();
    expect(card.querySelector('[data-empty-state-action]')).toBeNull();
});

test('DSH-032 DSH-022 a friend and no group: the friend card is text only beside No groups', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);
    renderPage();

    const card = nextStepCard('activity:emptyNext.friend.title');

    expect(within(card).getByText('activity:emptyNext.friend.description')).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'common:buttons.addExpense' })).toBeTruthy();
    expect(card.hasAttribute('data-art-size')).toBe(false);
});

test('DSH-032 a friend and a one-member group: the friend card with the Empty scene', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);
    seedGroups([ownGroup('g-1')]);
    renderPage();

    const card = nextStepCard('activity:emptyNext.friend.title');

    expect(within(card).getByTestId('empty-scene').parentElement?.getAttribute('data-size')).toBe(
        'card',
    );
    expect(within(card).getByRole('button', { name: 'common:buttons.addExpense' })).toBeTruthy();
});

test('DSH-032 group events before the first expense keep the card above the feed', () => {
    resolveDashboardOnboardingData();
    seedGroups([ownGroup('g-1', { withPeople: true })]);
    seedDashboard({ items: [activityItem] });
    renderPage();

    const card = nextStepCard('activity:emptyNext.group.title');
    const feed = screen.getByTestId('activity-list');

    expect(card.compareDocumentPosition(feed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('DSH-032 once an expense or settlement exists, no card is shown', () => {
    resolveDashboardOnboardingData();
    seedGroups([{ ...ownGroup('g-1', { withPeople: true }), lastUsedCurrency: 'USD' }]);
    seedDashboard({ items: [activityItem] });
    renderPage();

    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByText(/activity:emptyNext/)).toBeNull();
});

test('DSH-010 keeps normal Dashboard with a connection and activity', () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    seedDashboard({ items: [activityItem] });
    renderPage();

    expect(screen.queryByTestId('dashboard-onboarding')).toBeNull();
    expect(screen.getByTestId('activity-list')).toBeTruthy();
});

test('DSH-007 preserves an existing dashboard after a failed background refresh', async () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    seedDashboard({ items: [activityItem] });
    const balanceRequests = countRequests(BALANCES_URL, badRequest);
    countRequests(ACTIVITY_URL, () => HttpResponse.json({ items: [], nextCursor: null }));
    await client.refetchQueries({ queryKey: dashboardKeys.balances() });

    renderPage();

    expect(screen.getByTestId('activity-list')).toBeTruthy();
    expect(screen.getByTestId('groups-cards')).toBeTruthy();
    expect(screen.queryByText('errors.loadTitle')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
    // The mount refetch reaches msw 3 a few ticks later; Retry would cancel it before it is counted.
    await waitFor(() => {
        expect(balanceRequests).toHaveLength(1);
    });

    fireEvent.click(screen.getByRole('button', { name: 'activity:retryAction' }));
    await waitFor(() => {
        expect(balanceRequests).toHaveLength(2);
    });
});

test('DSH-007 preserves a confirmed dashboard during background refresh loading', () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    server.use(
        http.get(BALANCES_URL, async () => {
            await delay('infinite');
            return HttpResponse.json({ balances: {} });
        }),
    );
    void client.refetchQueries({ queryKey: dashboardKeys.balances() });

    renderPage();

    expect(screen.getByTestId('activity-list')).toBeTruthy();
    expect(screen.queryByTestId('activity-skeleton')).toBeNull();
});

test('DSH-007 keeps confirmed group snapshot visible after list refresh fails', async () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    await failGroupsLoad();

    renderPage();

    expect(screen.getByTestId('groups-cards')).toBeTruthy();
    expect(screen.getByTestId('activity-list')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('errors.loadTitle')).toBeNull();
});

test('DSH-007 keeps confirmed friend snapshot visible after friends refresh fails', async () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);
    await failFriendsLoad();

    renderPage();

    expect(screen.getByTestId('activity-list')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('errors.loadTitle')).toBeNull();
});

test('DSH-007 preserves a confirmed empty connection list without inventing a new-user state from failure', async () => {
    resolveDashboardOnboardingData();
    seedGroups([]);
    await failFriendsLoad();

    renderPage();

    expect(screen.getByTestId('dashboard-onboarding')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('errors.loadTitle')).toBeNull();
});

test('DSH-007 treats an initial group failure without confirmed data as blocking', async () => {
    resolveDashboardOnboardingData();
    client.removeQueries({ queryKey: groupsKeys.list() });
    await failGroupsLoad();

    renderPage();

    // The mount retries the failed first load once; it fails again.
    expect(await screen.findByText('errors.loadTitle')).toBeTruthy();
    expect(screen.queryByTestId('activity-list')).toBeNull();
});

test('DSH-007 Retry fetches both dashboard data and currency rates', async () => {
    resolveDashboardOnboardingData();
    client.clear();
    seedFriends();
    const balanceRequests = countRequests(BALANCES_URL, badRequest);
    const activityRequests = countRequests(ACTIVITY_URL, badRequest);
    const rateRequests = countRequests(RATES_URL, badRequest);
    const friendRequests = countRequests(KNOWN_USERS_URL, () => HttpResponse.json({ friends: [] }));
    const groupRequests = countRequests(GROUPS_URL, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
    );

    renderPage();
    await waitFor(() => {
        expect(groupRequests).toHaveLength(1);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'activity:retryAction' }));

    await waitFor(() => {
        expect(balanceRequests).toHaveLength(2);
        expect(activityRequests).toHaveLength(2);
        expect(rateRequests).toHaveLength(2);
        // The friends were cached: Retry reloads them too.
        expect(friendRequests).toHaveLength(1);
        // The mount loaded the groups; Retry reloads them.
        expect(groupRequests).toHaveLength(2);
    });
    expect(screen.getByText('errors.loadTitle')).toBeTruthy();
});

test('DSH-007 never mistakes a load failure for new-user welcome', async () => {
    resolveDashboardOnboardingData();
    client.removeQueries({ queryKey: usersKeys.known() });
    await failFriendsLoad();
    renderPage();

    // The mount retries the failed first load once; it fails again.
    expect(await screen.findByText('errors.loadTitle')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-onboarding')).toBeNull();
    expect(screen.queryByTestId('activity-list')).toBeNull();
    expect(screen.getByRole('button', { name: 'activity:retryAction' })).toBeTruthy();
});

test('DSH-007 requires a successfully resolved user before welcome', async () => {
    resolveDashboardOnboardingData();
    client.removeQueries({ queryKey: usersKeys.self() });
    const selfRequests = countRequests(SELF_URL, badRequest);
    renderPage();

    expect(await screen.findByText('errors.loadTitle')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-onboarding')).toBeNull();
    expect(selfRequests).toHaveLength(1);
});

test('DSH-007 Retry reloads a self user that failed to load', async () => {
    resolveDashboardOnboardingData();
    client.removeQueries({ queryKey: usersKeys.self() });
    const selfRequests = countRequests(SELF_URL, badRequest);
    renderPage();
    await screen.findByText('errors.loadTitle');

    const retried = countRequests(SELF_URL, () =>
        HttpResponse.json({ ...currentUser, isPremium: false }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'activity:retryAction' }));

    await waitFor(() => {
        expect(client.getQueryData(usersKeys.self())).toBeDefined();
    });
    expect(selfRequests).toHaveLength(1);
    expect(retried).toHaveLength(1);
});

test('DSH-007 derives welcome from connections, not group lifecycle activity', () => {
    resolveDashboardOnboardingData();
    seedDashboard({ items: [activityItem] });
    renderPage();

    expect(screen.getByTestId('dashboard-onboarding')).toBeTruthy();
});

// The rates of a resolved dashboard fail to load (no cached rates).
const failRates = () => {
    client.removeQueries({ queryKey: currencyRatesKeys.all });
    return countRequests(RATES_URL, badRequest);
};

test('DSH-007 ignores currency-rate failure when onboarding data is resolved', async () => {
    resolveDashboardOnboardingData();
    failRates();

    renderPage();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('dashboard-onboarding')).toBeTruthy();
});

test('DSH-007 surfaces a rates-only failure without hiding confirmed Dashboard content', async () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    const rateRequests = failRates();

    renderPage();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('activity-list')).toBeTruthy();
    expect(screen.getByTestId('groups-cards')).toBeTruthy();
    expect(screen.queryByText('errors.loadTitle')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'activity:retryAction' }));
    await waitFor(() => {
        expect(rateRequests).toHaveLength(2);
    });
});

test('DSH-007 preserves Welcome with a rates-only failure and offers retry', async () => {
    resolveDashboardOnboardingData();
    failRates();

    renderPage();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('dashboard-onboarding')).toBeTruthy();
    expect(screen.queryByText('errors.loadTitle')).toBeNull();
});

test('DSH-007 keeps loading while connection inputs resolve', () => {
    seedDashboard();
    seedRates();
    seedGroups();
    seedFriends();
    // The self user is not loaded yet: no `users.self` entry, its load still running.
    client.removeQueries({ queryKey: usersKeys.self() });
    countRequests(SELF_URL, () => new Promise<never>(() => undefined));

    renderPage();

    expect(screen.getByTestId('activity-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('dashboard-onboarding')).toBeNull();
    expect(screen.queryByTestId('activity-list')).toBeNull();
});

test('ACT-023 connects dashboard infinite scroll to the next activity preview page', async () => {
    seedGroups([singleMemberGroup]);
    resolveDashboardOnboardingData();
    seedDashboard({ items: [activityItem], nextCursor: 40 });
    const activityRequests = countRequests(ACTIVITY_URL, () =>
        HttpResponse.json({ items: [], nextCursor: null }),
    );

    renderPage();

    expect(useInfiniteScrollMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
            hasMore: true,
            isLoading: false,
            loadedKey: expect.stringMatching(/^1:/),
        }),
    );

    const lastCall = useInfiniteScrollMock.mock.lastCall;

    if (!lastCall) {
        throw new Error('Infinite scroll was not initialized');
    }

    lastCall[0].onLoadMore();

    await waitFor(() => {
        expect(activityRequests).toHaveLength(1);
    });
    expect(activityRequests[0]?.searchParams.get('cursor')).toBe('40');
    expect(activityRequests[0]?.searchParams.get('limit')).toBe('20');
    await waitFor(() => {
        expect(useInfiniteScrollMock).toHaveBeenLastCalledWith(
            expect.objectContaining({
                hasMore: false,
                loadedKey: expect.stringMatching(/^2:/),
            }),
        );
    });
});

test('ACT-023 a next page paused offline is requested once while offline, then appended once on reconnect', async () => {
    const { useInfiniteScroll } =
        await vi.importActual<typeof import('hooks/useInfiniteScroll')>('hooks/useInfiniteScroll');
    let isBack = false;

    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    seedDashboard({ items: [activityItem], nextCursor: 40 });
    // As in production (`createQueryClient`): the first attempt is sent offline, its retry pauses.
    client.setQueryDefaults(activityKeys.all, {
        networkMode: 'offlineFirst',
        retry: 1,
        retryDelay: 0,
    });
    const activityRequests = countRequests(ACTIVITY_URL, () =>
        isBack ? HttpResponse.json({ items: [], nextCursor: null }) : HttpResponse.error(),
    );
    // The real scroll trigger, always in view.
    useInfiniteScrollMock.mockImplementation(useInfiniteScroll);
    vi.stubGlobal(
        'IntersectionObserver',
        class {
            private readonly report: (entries: IntersectionObserverEntry[]) => void;

            constructor(report: (entries: IntersectionObserverEntry[]) => void) {
                this.report = report;
            }

            observe(target: Element): void {
                this.report([{ isIntersecting: true, target } as IntersectionObserverEntry]);
            }

            disconnect(): void {
                // Nothing to release.
            }
        },
    );
    onlineManager.setOnline(false);

    try {
        renderPage();

        await waitFor(
            () => {
                expect(client.getQueryState(FEED_KEY)?.fetchStatus).toBe('paused');
            },
            { timeout: 5000 },
        );
        await new Promise(resolve => setTimeout(resolve, 150));
        expect(activityRequests).toHaveLength(1);
        expect(client.getQueryState(FEED_KEY)?.fetchStatus).toBe('paused');

        isBack = true;
        onlineManager.setOnline(true);

        expect(
            await screen.findByText('activity:endOfFeed', undefined, { timeout: 5000 }),
        ).toBeTruthy();
        expect(activityRequests.map(url => url.searchParams.get('cursor'))).toEqual(['40', '40']);
    } finally {
        onlineManager.setOnline(true);
        useInfiniteScrollMock.mockReset();
        vi.unstubAllGlobals();
    }
});

test('DSH-007 an offline session shows the cached dashboard and feed without a load-failed notice', async () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    seedDashboard({ items: [activityItem] });
    // The restored cache is older than the 30 s staleTime: the mount tries to refresh it, the
    // first attempt fails and the retry waits for the network (as `queryRetry` does offline).
    client.setQueryData(dashboardKeys.balances(), [], { updatedAt: 0 });
    client.setQueryDefaults(dashboardKeys.all, { retry: 1, retryDelay: 0 });
    onlineManager.setOnline(false);
    server.use(http.get(BALANCES_URL, () => HttpResponse.error()));

    try {
        renderPage();

        await waitFor(() => {
            expect(client.getQueryState(dashboardKeys.balances())?.fetchStatus).toBe('paused');
        });
        expect(screen.getByTestId('activity-list')).toBeTruthy();
        expect(screen.getByTestId('groups-cards')).toBeTruthy();
        // Only the OfflineBanner (in the layout) says that the data may be old.
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.queryByText('errors.loadTitle')).toBeNull();
        expect(screen.queryByTestId('activity-skeleton')).toBeNull();
    } finally {
        onlineManager.setOnline(true);
    }
});

test('NET-001 after a failed feed refetch, an offline reload shows the cached dashboard and feed, not the load error', async () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    seedDashboard({ items: [activityItem], nextCursor: 40 });
    countRequests(ACTIVITY_URL, () => HttpResponse.json({}, { status: 503 }));
    await client.refetchQueries({ queryKey: FEED_KEY });
    expect(client.getQueryState(FEED_KEY)?.status).toBe('error');

    // The reload: a new client restored from the persisted cache, with no network.
    const source = client;
    client = createTestQueryClient();
    mountAsUserClient('user-1', client);
    await reloadThroughPersister(source, client);
    onlineManager.setOnline(false);

    try {
        renderPage();

        await waitFor(() => {
            expect(client.getQueryState(FEED_KEY)?.fetchStatus).toBe('paused');
        });
        expect(client.getQueryState(FEED_KEY)?.status).toBe('success');
        expect(screen.getByTestId('activity-list')).toBeTruthy();
        expect(screen.getByTestId('groups-cards')).toBeTruthy();
        expect(screen.queryByText('errors.loadTitle')).toBeNull();
        expect(screen.queryByTestId('activity-skeleton')).toBeNull();
    } finally {
        onlineManager.setOnline(true);
    }
});

test('DSH-007 offline without cached dashboard data shows the blocking load error', async () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    client.removeQueries({ queryKey: dashboardKeys.balances() });
    client.setQueryDefaults(dashboardKeys.all, { retry: 1, retryDelay: 0 });
    onlineManager.setOnline(false);
    server.use(http.get(BALANCES_URL, () => HttpResponse.error()));

    try {
        renderPage();

        expect(await screen.findByText('errors.loadTitle')).toBeTruthy();
        expect(client.getQueryState(dashboardKeys.balances())?.fetchStatus).toBe('paused');
    } finally {
        onlineManager.setOnline(true);
    }
});

test('ACT-023 a failed next page keeps the feed with its inline Retry and no page alert', async () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    seedDashboard({ items: [activityItem], nextCursor: 40 });
    const activityRequests = countRequests(ACTIVITY_URL, badRequest);

    renderPage();
    const lastCall = useInfiniteScrollMock.mock.lastCall;

    if (!lastCall) {
        throw new Error('Infinite scroll was not initialized');
    }
    lastCall[0].onLoadMore();

    const retry = await screen.findByRole('button', { name: 'activity:retryAction' });

    expect(activityRequests).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('activity-list').contains(retry)).toBe(true);
    expect(screen.queryByText('errors.loadTitle')).toBeNull();
});

test('ACT-023 a remount after 30 s refetches a feed of five loaded pages with one request', async () => {
    resolveDashboardOnboardingData();
    seedGroups([singleMemberGroup]);
    const page = (nextCursor: number | null) => ({ items: [activityItem], nextCursor });
    client.setQueryData(FEED_KEY, {
        pages: [page(50), page(40), page(30), page(20), page(10)],
        pageParams: [null, 50, 40, 30, 20],
    });
    const activityRequests = countRequests(ACTIVITY_URL, () =>
        HttpResponse.json({ items: [wirePreview('activity-1')], nextCursor: 50 }),
    );
    countRequests(BALANCES_URL, () => HttpResponse.json({ balances: {} }));

    vi.useFakeTimers({ toFake: ['Date'] });
    try {
        renderPage().unmount();
        // Back on the dashboard after the 30 s staleTime: the mount refetches the feed.
        vi.setSystemTime(Date.now() + 31_000);
        renderPage();

        await waitFor(() => {
            expect(activityRequests).toHaveLength(1);
        });
        expect(activityRequests[0]?.searchParams.get('cursor')).toBeNull();
        await waitFor(() => {
            expect(client.getQueryState(FEED_KEY)?.fetchStatus).toBe('idle');
        });
        expect(activityRequests).toHaveLength(1);
    } finally {
        vi.useRealTimers();
    }
});

test('#1015 the page title is the Home TopBar heading above the columns, not in the side panel', () => {
    resolveDashboardOnboardingData();
    renderPage();

    const heading = screen.getByRole('heading', { level: 1, name: 'Home' });
    const sidePanel = screen.getByTestId('dashboard-side-panel');

    expect(sidePanel.contains(heading)).toBe(false);
});

test('DSH-007 a loaded groups list shows the real group cards, not their skeleton', () => {
    groupsCardsMode.real = true;
    resolveDashboardOnboardingData();
    seedGroups([
        {
            ...singleMemberGroup,
            name: 'Weekend Trip',
            // An open balance: the card is listed, not auto-hidden as settled.
            members: [
                ...singleMemberGroup.members,
                {
                    user: { ...creator, id: 'user-2', displayName: 'Bob' },
                    balancesByCurrency: groupBalances({ USD: 5 }),
                },
            ],
        },
    ]);

    renderWithQueryClient(
        <MemoryRouter>
            <Theme>
                <DashboardPage />
            </Theme>
        </MemoryRouter>,
        client,
    );

    const sidePanel = screen.getByTestId('dashboard-side-panel');

    expect(within(sidePanel).getByText('Weekend Trip')).toBeTruthy();
    expect(within(sidePanel).getByRole('group', { name: 'groups.filtersLabel' })).toBeTruthy();
});

test('#1015 pull to refresh refetches every Dashboard query from the server', async () => {
    resolveDashboardOnboardingData();
    seedFriends([friend('USD')]);
    const balanceRequests = countRequests(BALANCES_URL, badRequest);
    const activityRequests = countRequests(ACTIVITY_URL, badRequest);
    const rateRequests = countRequests(RATES_URL, badRequest);
    const friendRequests = countRequests(KNOWN_USERS_URL, badRequest);
    const selfRequests = countRequests(SELF_URL, badRequest);
    const groupRequests = countRequests(GROUPS_URL, badRequest);

    renderPage();
    const counts = () =>
        [
            balanceRequests,
            activityRequests,
            rateRequests,
            friendRequests,
            selfRequests,
            groupRequests,
        ].map(requests => requests.length);
    const before = counts();
    const content = screen.getByTestId('dashboard-side-panel');

    fireEvent.touchStart(content, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(content, { touches: [{ clientY: 300 }] });
    fireEvent.touchEnd(content, { touches: [] });

    await waitFor(() => {
        counts().forEach((count, index) => {
            expect(count).toBeGreaterThan(before[index] ?? 0);
        });
    });
});

test('AUTH-080 /dashboard?next=create-group opens Create group once and removes the intent', async () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);

    const router = renderPageAt('/dashboard?tab=x&next=create-group');

    await waitFor(() => {
        expect(router.state.location.search).toBe('?tab=x');
    });
    expect(screen.getAllByRole('dialog', { name: 'Create group' })).toHaveLength(1);
    // Replaced, not pushed: Back and reload do not bring the intent back.
    expect(router.state.historyAction).toBe('REPLACE');
    // The existing Create group action is unchanged.
    expect(screen.getByRole('button', { name: 'common:buttons.createGroup' })).toBeTruthy();
});

test('AUTH-080 a new arrival with the intent on the mounted dashboard opens Create group again', async () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);

    const router = renderPageAt('/dashboard?next=create-group');

    await waitFor(() => {
        expect(router.state.location.search).toBe('');
    });
    const first = screen.getByRole('dialog', { name: 'Create group' });

    await act(() => router.navigate('/dashboard?next=create-group'));

    await waitFor(() => {
        expect(router.state.location.search).toBe('');
    });
    const dialogs = screen.getAllByRole('dialog', { name: 'Create group' });
    expect(dialogs).toHaveLength(1);
    // A fresh instance (remounted for the new arrival), not the one opened before.
    expect(dialogs[0]).not.toBe(first);
});

test('AUTH-080 the intent opens Create group on the welcome view too', async () => {
    resolveDashboardOnboardingData();

    const router = renderPageAt('/dashboard?next=create-group');

    await waitFor(() => {
        expect(router.state.location.search).toBe('');
    });
    expect(screen.getAllByRole('dialog', { name: 'Create group' })).toHaveLength(1);
    expect(screen.getByTestId('dashboard-onboarding')).toBeTruthy();
});

test.each(['unknown', 'Create-Group', ''])(
    'AUTH-080 an unknown next %j opens nothing and stays in the address',
    async value => {
        resolveDashboardOnboardingData();
        seedFriends([friend()]);

        const router = renderPageAt(`/dashboard?next=${value}`);

        expect(await screen.findByText('dashboard:groups.emptyTitle')).toBeTruthy();
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(router.state.location.search).toBe(`?next=${value}`);
    },
);

test('AUTH-080 offline the intent opens nothing and is removed (Create group is online-only)', async () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);
    onlineManager.setOnline(false);

    try {
        const router = renderPageAt('/dashboard?next=create-group');

        await waitFor(() => {
            expect(router.state.location.search).toBe('');
        });
        expect(screen.queryByRole('dialog')).toBeNull();
    } finally {
        onlineManager.setOnline(true);
    }
});

test('AUTH-080 without the intent the dashboard opens no Create group', () => {
    resolveDashboardOnboardingData();
    seedFriends([friend()]);

    renderPage();

    expect(screen.queryByRole('dialog')).toBeNull();
});
