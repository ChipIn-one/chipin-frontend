import { useState } from 'react';
import { MutationObserver, onlineManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';
import type { Group } from 'api/chipin.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import { type GroupActivityData, groupsKeys, joinGroupMutationOptions } from 'entities/groups';
import { getAuthSessionVersion } from 'helpers/authSession';
import { clearLocalUserIdentity, resetTabUserId, saveLocalUser } from 'helpers/localStorage';
import { NEW_GROUP_NAV_STATE } from 'helpers/newGroupInvite';
import type { GroupActivityResult } from 'hooks/useGroupDetail';
import { useAuthStore } from 'store/authStore';
import { useCreatedExpenseStore } from 'store/createdExpenseStore';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { useUiPrefsStore } from 'store/ui-prefs';
import { domainPreview, legacyPreview } from 'test/activityFixtures';
import { getOrThrow } from 'test/getOrThrow';
import { toTestGroup } from 'test/groupFixtures';
import { cachedGroupsList, seedGroupsList } from 'test/groupsList';
import { setupMswServer } from 'test/mswServer';
import { getDefaultTestQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import tabsCss from 'basics/tabs/Tabs.module.css?raw';

import { GroupPage } from './GroupPage';
import pageCss from './GroupPage.module.css?raw';

const server = setupMswServer();

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

// #1098: the layout from `lg` (the media query is jsdom-less, so the hook is stubbed).
const viewport = vi.hoisted(() => ({ isDesktop: false }));

vi.mock('hooks/common', () => ({
    useIsDesktop: () => viewport.isDesktop,
    useIsMobile: () => false,
}));

const SKIP_LABEL = 'skip';

/** The InviteSheet stand-in: it records the page entry's state at the moment it first opened. */
const MockInviteSheet = ({ onSkip }: { onSkip?: () => void }) => {
    const location = useLocation();
    const [entryState] = useState(() => JSON.stringify(location.state ?? null));

    return (
        <div role="dialog" aria-label="invite-sheet" data-entry-state={entryState}>
            {onSkip ? (
                <button type="button" onClick={onSkip}>
                    {SKIP_LABEL}
                </button>
            ) : null}
        </div>
    );
};

const routeParams = vi.hoisted((): { groupId?: string } => ({ groupId: 'group-1' }));

vi.mock('react-router-dom', async importOriginal => ({
    ...(await importOriginal<typeof import('react-router-dom')>()),
    useParams: () => routeParams,
}));

vi.mock('components/GroupsCards', () => ({
    GroupsCards: ({ groups, selectedGroupId }: { groups: Group[]; selectedGroupId?: string }) => (
        <div
            data-testid="groups-cards"
            data-count={String(groups.length)}
            data-selected={selectedGroupId}
        />
    ),
}));

// The sections render what the page hands them: the page's own readers (the detail and activity
// queries) run for real, and so does the not-found state.
vi.mock('./components', async () => ({
    // GRP-017: the section shows its skeleton while the group is unknown (null).
    GroupCoverSection: ({ group, cover }: { group: Group | null; cover: { tone: string } }) => (
        <div
            data-testid="group-cover-hero"
            data-name={group?.name}
            data-loading={String(!group)}
            data-tone={cover.tone}
        />
    ),
    GroupCoverActions: (
        await vi.importActual<typeof import('./components/GroupCoverActions')>(
            './components/GroupCoverActions',
        )
    ).GroupCoverActions,
    useGroupCover: (
        await vi.importActual<typeof import('./components/useGroupCover')>(
            './components/useGroupCover',
        )
    ).useGroupCover,
    GroupPane: ({
        group,
        isLoading,
        onAddPeople,
    }: {
        group?: Group;
        isLoading: boolean;
        onAddPeople?: () => void;
    }) => (
        <div data-testid="group-pane" data-name={group?.name} data-loading={String(isLoading)}>
            {onAddPeople ? (
                <button type="button" aria-label="pane-add-people" onClick={onAddPeople} />
            ) : null}
        </div>
    ),
    GroupInviteRail: ({ group }: { group: Group }) => (
        <div data-testid="group-invite-rail" data-name={group.name} />
    ),
    GroupAddPeopleSheet: ({ open }: { open: boolean }) =>
        open ? <div role="dialog" aria-label="add-people-sheet" /> : null,
    GroupDesktopHeader: ({
        group,
        cover,
        isOneMember,
        isDesktop,
        onAddPeople,
    }: {
        group: Group;
        cover: { tone: string };
        isOneMember?: boolean;
        isDesktop?: boolean;
        onAddPeople?: () => void;
    }) => (
        <div
            data-testid="group-desktop-header"
            data-name={group.name}
            data-tone={cover.tone}
            data-one-member={String(Boolean(isOneMember))}
            data-desktop={String(Boolean(isDesktop))}
        >
            {onAddPeople ? (
                <button type="button" aria-label="header-add-people" onClick={onAddPeople} />
            ) : null}
        </div>
    ),
    GroupFirstExpense: ({ joinedMember }: { joinedMember: { displayName: string } | null }) => (
        <div data-testid="group-first-expense" data-joined={joinedMember?.displayName ?? ''} />
    ),
    GroupFirstExpenseBar: () => <div data-testid="group-first-expense-bar" />,
    // #1180: the page's one InviteSheet (the cover's Invite people, the waiting state, and with
    // Skip for now right after Create group).
    GroupInviteSheet: ({ open, onSkip }: { open: boolean; onSkip?: () => void }) =>
        open ? <MockInviteSheet onSkip={onSkip} /> : null,
    GroupDoneSheet: ({ open, memberName }: { open: boolean; memberName: string | null }) =>
        open ? <div role="dialog" aria-label="done-sheet" data-member={memberName ?? ''} /> : null,
    GroupNextStep: ({ group }: { group: Group }) => (
        <div data-testid="group-next-step" data-name={group.name} />
    ),
    GroupNotFound: (
        await vi.importActual<typeof import('./components/GroupNotFound')>(
            './components/GroupNotFound',
        )
    ).GroupNotFound,
    GroupSummary: (props: { group: Group }) => (
        <div
            data-testid="group-summary"
            data-name={props.group.name}
            data-has-layout={String('layout' in props)}
        />
    ),
    GroupTabsContent: ({
        group,
        isGroupDataLoading,
        activity,
        isOnlyMember,
        isDesktop,
    }: {
        group: Group;
        isGroupDataLoading: boolean;
        activity: GroupActivityResult;
        isOnlyMember?: boolean;
        isDesktop?: boolean;
    }) => (
        <div
            data-testid="group-tabs"
            data-group-id={group.id}
            data-name={group.name}
            data-loading={String(isGroupDataLoading)}
            data-activity={activity.items.map(item => item.parent.id).join(',')}
            data-has-more={String(activity.hasMore)}
            data-only-member={String(Boolean(isOnlyMember))}
            data-desktop={String(Boolean(isDesktop))}
        />
    ),
}));

const creator = {
    id: 'user-1',
    email: 'alice@example.com',
    displayName: 'Alice',
    firstName: 'Alice',
    lastName: null,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const member = { ...creator, id: 'user-2', email: 'bob@example.com', displayName: 'Bob' };

// Two members: the ordinary group page (DSH-017 shows the next step for one).
const group = {
    id: 'group-1',
    name: 'Vietnam',
    inviteToken: 'invite-token',
    description: null,
    creator,
    members: [
        { user: creator, balancesByCurrency: {} },
        { user: member, balancesByCurrency: {} },
    ],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: 'https://cdn.example.com/group.webp',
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

const preview = (parentId: string) => legacyPreview(parentId);

const detail = {
    ...group,
    name: 'Vietnam detail',
    recentActivities: { items: [preview('p1')], nextCursor: 5 },
} satisfies Group;

const seedDetail = (seeded: Group): void => {
    const client = getDefaultTestQueryClient();

    client.setQueryData(groupsKeys.detail(seeded.id), toTestGroup(seeded));
    client.setQueryData<GroupActivityData>(groupsKeys.activity(seeded.id), {
        pages: [
            {
                items: seeded.recentActivities.items.map(item => domainPreview(item.parent.id)),
                nextCursor: seeded.recentActivities.nextCursor,
            },
        ],
        pageParams: [null],
    });
};

const TAB_USER_ID = 'tab-user';
const SETTINGS = {
    defaultCurrency: 'USD',
    defaultCategory: 'food',
    timeFormat: '24h',
    language: 'en',
    theme: 'system',
    simplifyDebts: true,
    type: 'OTHER',
    skipCategory: false,
    soloModeByDefault: false,
    saveGroupExpensesToSolo: false,
    sex: 'male',
} as const;

const renderPage = (initialEntries?: { pathname: string; state?: unknown }[]) =>
    render(
        <MemoryRouter initialEntries={initialEntries}>
            <GroupPage />
        </MemoryRouter>,
    );

const coverWrapper = (): HTMLElement | null => screen.getByTestId('group-cover-hero').parentElement;

const expectNotFound = async (): Promise<void> => {
    expect(
        await screen.findByRole('heading', { level: 1, name: 'group:page.notFoundTitle' }),
    ).not.toBeNull();
    expect(
        screen.getByRole('link', { name: 'common:buttons.goToDashboard' }).getAttribute('href'),
    ).toBe('/dashboard');
};

beforeEach(() => {
    viewport.isDesktop = false;
    routeParams.groupId = 'group-1';
    useAuthStore.setState({ status: 'authenticated' });
    useUiPrefsStore.getState().resetUiPrefs();
    useExpenseModalStore.setState({ isOpened: false });
    useCreatedExpenseStore.getState().reset();
    seedGroupsList([group]);
});

test('renders the seeded group detail and its activity without a request', () => {
    seedDetail(detail);

    renderPage();

    const summaries = screen.getAllByTestId('group-summary');
    const tabs = screen.getByTestId('group-tabs');

    expect(summaries).toHaveLength(2);
    summaries.forEach(summary => {
        expect(summary.dataset.name).toBe(detail.name);
        expect(summary.dataset.hasLayout).toBe('false');
    });
    expect(
        getOrThrow(summaries, 1).compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTestId('group-cover-hero').dataset.name).toBe(detail.name);
    expect(tabs.dataset.name).toBe(detail.name);
    expect(tabs.dataset.loading).toBe('false');
    expect(tabs.dataset.activity).toBe('p1');
    expect(tabs.dataset.hasMore).toBe('true');
    expect(screen.getByTestId('groups-cards').dataset.selected).toBe(group.id);
    expect(useUiPrefsStore.getState().lastGroupId).toBe(group.id);
});

test('#1015 GRP-018 the on-cover TopBar: the back link to Home, invite and More group actions, before the cover', () => {
    seedDetail(detail);

    renderPage();

    const back = screen.getByRole('link', { name: 'buttons.back' });

    expect(back.getAttribute('href')).toBe('/dashboard');
    expect(back.getAttribute('data-variant')).toBe('on-media');
    expect(
        screen.getByRole('button', { name: 'common:buttons.invitePeople' }).dataset.variant,
    ).toBe('on-media');
    expect(screen.getByRole('button', { name: 'group:page.moreActions' }).dataset.variant).toBe(
        'on-media',
    );
    expect(screen.queryByRole('button', { name: 'modal.titleEdit' })).toBeNull();
    expect(
        back.compareDocumentPosition(screen.getByTestId('group-cover-hero')) &
            Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // In the page flow right before the cover (sticky, never fixed): an offline banner above the
    // page pushes bar and cover down together instead of hiding under the bar on a phone.
    const bar = back.closest('[data-variant="on-cover"]');

    expect(bar?.className).toMatch(/phoneOnly/);
    expect(bar?.parentElement).toBe(coverWrapper()?.parentElement);
    // From `sm` the desktop header (Flow-Group-Desktop) sits between them, the cover hidden.
    expect(bar?.nextElementSibling?.contains(screen.getByTestId('group-desktop-header'))).toBe(
        true,
    );
});

test('shows the listed group while its detail loads, then the detail and its first activity page', async () => {
    const requests: string[] = [];
    server.use(
        http.get('*/groups/group-1', () => {
            requests.push('detail');
            return HttpResponse.json(detail);
        }),
        http.get('*/groups/group-1/activity-previews', () => {
            requests.push('activity');
            return HttpResponse.json({ items: [], nextCursor: null });
        }),
    );

    renderPage();

    expect(screen.getByTestId('group-tabs').dataset.name).toBe(group.name);
    expect(screen.getByTestId('group-tabs').dataset.loading).toBe('true');

    await waitFor(() => {
        expect(screen.getByTestId('group-tabs').dataset.name).toBe(detail.name);
    });
    expect(screen.getByTestId('group-tabs').dataset.loading).toBe('false');
    expect(screen.getByTestId('group-tabs').dataset.activity).toBe('p1');
    // The detail seeds the first activity page: opening a group sends one request.
    expect(requests).toEqual(['detail']);
});

test('GRP-017 shows the cover skeleton while an unlisted group loads for the first time', () => {
    getDefaultTestQueryClient().removeQueries({ queryKey: groupsKeys.list() });
    server.use(http.get('*/groups/group-1', () => new Promise<never>(() => undefined)));

    renderPage();

    expect(screen.getByTestId('group-cover-hero').dataset.loading).toBe('true');
    expect(coverWrapper()?.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByTestId('group-tabs')).toBeNull();
    expect(screen.queryByText('group:page.notFoundTitle')).toBeNull();
    // #1015 no desktop header yet, so the bar and its back stay on every width (not phone-only).
    const bar = screen
        .getByRole('link', { name: 'buttons.back' })
        .closest('[data-variant="on-cover"]');

    expect(bar).not.toBeNull();
    expect(bar?.className ?? '').not.toMatch(/phoneOnly/);
});

test('GRP-017 a failed first read of an unlisted group shows Retry, not the not-found state', async () => {
    getDefaultTestQueryClient().removeQueries({ queryKey: groupsKeys.list() });
    let isBack = false;
    server.use(
        http.get('*/groups/group-1', () =>
            isBack ? HttpResponse.json(detail) : HttpResponse.json({}, { status: 500 }),
        ),
    );

    renderPage();

    const retry = await screen.findByRole('button', { name: 'activity:retryAction' });
    expect(screen.getByText('group:page.loadErrorTitle')).not.toBeNull();
    expect(screen.getByText('group:page.loadErrorDescription')).not.toBeNull();
    expect(screen.queryByText('group:page.notFoundTitle')).toBeNull();
    expect(screen.queryByTestId('group-tabs')).toBeNull();
    expect(coverWrapper()?.getAttribute('aria-busy')).toBe('false');

    isBack = true;
    fireEvent.click(retry);

    await waitFor(() => {
        expect(screen.getByTestId('group-tabs').dataset.name).toBe(detail.name);
    });
    expect(screen.queryByText('group:page.loadErrorTitle')).toBeNull();
});

test('GRP-017 an unlisted group read offline shows the offline notice, not the not-found state', async () => {
    getDefaultTestQueryClient().removeQueries({ queryKey: groupsKeys.list() });
    let reads = 0;
    server.use(
        http.get('*/groups/group-1', () => {
            reads += 1;
            return HttpResponse.json(detail);
        }),
    );
    onlineManager.setOnline(false);

    try {
        renderPage();

        expect(await screen.findByText('errors:network.offline')).not.toBeNull();
        expect(screen.queryByRole('button', { name: 'activity:retryAction' })).toBeNull();
        expect(screen.queryByText('group:page.notFoundTitle')).toBeNull();
        expect(screen.queryByTestId('group-tabs')).toBeNull();
        expect(reads).toBe(0);
    } finally {
        act(() => {
            onlineManager.setOnline(true);
        });
    }
});

test('GRP-017 shows the not-found state with a way to the dashboard when the route has no group id', async () => {
    routeParams.groupId = undefined;

    renderPage();

    await expectNotFound();
    expect(screen.queryByTestId('group-cover-hero')).toBeNull();
    expect(screen.queryByTestId('group-tabs')).toBeNull();
});

test.each([403, 404])(
    'GRP-011 GRP-017 shows the not-found state on a %i detail and reloads the list, which no longer has the group',
    async status => {
        useUiPrefsStore.getState().setLastGroupId(group.id);
        let listReads = 0;
        server.use(
            http.get('*/groups/group-1', () =>
                HttpResponse.json({ code: 'GROUP_NOT_FOUND' }, { status }),
            ),
            http.get('*/groups', () => {
                listReads += 1;
                return HttpResponse.json({ items: [], nextCursor: null });
            }),
        );

        renderPage();

        await expectNotFound();
        expect(screen.queryByTestId('group-tabs')).toBeNull();
        // #669: the denied read itself writes no other cache; the page reloads the list once.
        await waitFor(() => {
            expect(cachedGroupsList(getDefaultTestQueryClient())).toEqual([]);
        });
        expect(listReads).toBe(1);
        expect(useUiPrefsStore.getState().lastGroupId).toBeNull();
    },
);

test('never renders the detail of another group for the route group', async () => {
    getDefaultTestQueryClient().removeQueries({ queryKey: groupsKeys.list() });
    seedDetail({ ...detail, id: 'group-2' });
    server.use(http.get('*/groups/group-1', () => HttpResponse.json({}, { status: 404 })));

    renderPage();

    await expectNotFound();
    expect(screen.queryByTestId('group-tabs')).toBeNull();
});

test('GRP-017 a denial on a refetch replaces the shown group with the not-found state', async () => {
    seedDetail(detail);
    server.use(
        http.get('*/groups/group-1', () =>
            HttpResponse.json({ code: 'FORBIDDEN' }, { status: 403 }),
        ),
    );

    renderPage();
    expect(screen.getByTestId('group-tabs').dataset.name).toBe(detail.name);
    expect(useUiPrefsStore.getState().lastGroupId).toBe(group.id);

    await act(() =>
        getDefaultTestQueryClient().refetchQueries({ queryKey: groupsKeys.detail(group.id) }),
    );

    await expectNotFound();
    expect(screen.queryByTestId('group-tabs')).toBeNull();
    expect(useUiPrefsStore.getState().lastGroupId).toBeNull();
});

test('a failed detail read keeps showing the listed group and its recent activity', async () => {
    const listedWithActivity = {
        ...group,
        recentActivities: { items: [preview('listed')], nextCursor: 4 },
    } satisfies Group;
    seedGroupsList([toTestGroup(listedWithActivity)]);
    server.use(http.get('*/groups/group-1', () => HttpResponse.json({}, { status: 500 })));

    renderPage();

    await waitFor(() => {
        expect(screen.getByTestId('group-tabs').dataset.loading).toBe('false');
    });
    expect(screen.getByTestId('group-tabs').dataset.name).toBe(group.name);
    expect(screen.getByTestId('group-tabs').dataset.activity).toBe('listed');
    expect(screen.queryByText('group:page.notFoundTitle')).toBeNull();
});

test('a group just joined opens without a detail or activity request', async () => {
    const requests: string[] = [];
    server.use(
        http.get('*/groups/group-1', () => {
            requests.push('detail');
            return HttpResponse.json(detail);
        }),
        http.get('*/groups/group-1/activity-previews', () => {
            requests.push('activity');
            return HttpResponse.json({ items: [], nextCursor: null });
        }),
        http.post('*/groups/invite/:inviteToken', () => HttpResponse.json(detail)),
        http.get('*/groups', () => HttpResponse.json({ items: [detail], nextCursor: null })),
    );
    // This tab's user owns the default client: the join writes there.
    const client = mountAsUserClient(TAB_USER_ID);
    saveLocalUser({ id: TAB_USER_ID, settings: SETTINGS });
    try {
        // The join mutation, as the invite page sends it.
        await new MutationObserver(client, joinGroupMutationOptions()).mutate({
            inviteToken: detail.inviteToken,
            sessionVersion: getAuthSessionVersion(),
        });

        renderPage();

        expect(screen.getByTestId('group-tabs').dataset.name).toBe(detail.name);
        expect(screen.getByTestId('group-tabs').dataset.activity).toBe('p1');
        expect(screen.getByTestId('group-tabs').dataset.hasMore).toBe('true');
        await new Promise(resolve => setTimeout(resolve, 20));
        expect(requests).toEqual([]);
    } finally {
        clearLocalUserIdentity();
        resetTabUserId();
    }
});

const soloGroup = {
    ...group,
    name: 'Lisbon',
    members: [{ user: creator, balancesByCurrency: {} }],
} satisfies Group;

test('DSH-017 a resolved one-member group shows the next step, no balance card and no tabs', () => {
    seedGroupsList([soloGroup]);
    seedDetail(soloGroup);

    renderPage();

    expect(screen.getByTestId('group-next-step').dataset.name).toBe(soloGroup.name);
    expect(screen.queryByTestId('group-summary')).toBeNull();
    expect(screen.queryByTestId('group-tabs')).toBeNull();
    // The header (cover, name, back, invite and more) stays; the desktop header drops Settle up.
    expect(screen.getByTestId('group-cover-hero').dataset.name).toBe(soloGroup.name);
    expect(screen.getByTestId('group-desktop-header').dataset.oneMember).toBe('true');
    expect(screen.getByRole('button', { name: 'group:page.moreActions' })).toBeTruthy();
    // The next step sits under the header.
    expect(
        screen
            .getByTestId('group-cover-hero')
            .compareDocumentPosition(screen.getByTestId('group-next-step')) &
            Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
});

test('DSH-017 a two-member group shows the balance card and the tabs, never the next step', () => {
    seedDetail(group);

    renderPage();

    expect(screen.queryByTestId('group-next-step')).toBeNull();
    expect(screen.getAllByTestId('group-summary')).toHaveLength(2);
    expect(screen.getByTestId('group-tabs')).toBeTruthy();
    expect(screen.getByTestId('group-desktop-header').dataset.oneMember).toBe('false');
});

test('DSH-017 no next step while the group detail loads: the page keeps its loading state', async () => {
    seedGroupsList([soloGroup]);
    server.use(http.get('*/groups/group-1', () => new Promise<never>(() => undefined)));

    renderPage();

    expect(screen.queryByTestId('group-next-step')).toBeNull();
    expect(screen.getByTestId('group-tabs').dataset.loading).toBe('true');
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByTestId('group-next-step')).toBeNull();
});

test('DSH-017 the next step gives way to the ordinary page once a second member joins', async () => {
    seedGroupsList([soloGroup]);
    seedDetail(soloGroup);

    renderPage();
    expect(screen.getByTestId('group-next-step')).toBeTruthy();

    act(() => {
        getDefaultTestQueryClient().setQueryData(
            groupsKeys.detail(soloGroup.id),
            toTestGroup({ ...soloGroup, members: group.members }),
        );
    });

    await waitFor(() => {
        expect(screen.queryByTestId('group-next-step')).toBeNull();
    });
    expect(screen.getByTestId('group-tabs')).toBeTruthy();
});

// DSH-019 (#1069 owner decision): a one-member group with an expense or a settlement keeps its
// history; only lifecycle activity (group created) still counts as no history.
const groupCreatedEvent = {
    id: 'group-created',
    seq: 1,
    domain: 'GROUP',
    action: ACTIVITY_ACTIONS.GROUP_CREATED,
    actorUserId: creator.id,
    actorSnapshot: { displayName: creator.displayName, picture: creator.picture },
    subjectType: 'group',
    subjectId: group.id,
    groupId: group.id,
    metadata: { type: 'group', groupId: group.id, groupName: group.name },
    createdAt: 1,
} satisfies AppEvent;

/** The detail and, as its first activity page, the page the detail embeds. */
const seedDetailWithEmbeddedActivity = (seeded: Group): void => {
    const client = getDefaultTestQueryClient();
    const domainGroup = toTestGroup(seeded);

    client.setQueryData(groupsKeys.detail(seeded.id), domainGroup);
    client.setQueryData<GroupActivityData>(groupsKeys.activity(seeded.id), {
        pages: [domainGroup.recentActivities],
        pageParams: [null],
    });
};

test('DSH-019 a one-member group with an expense keeps its history and shows the only-member notice', () => {
    const soloWithExpense = {
        ...soloGroup,
        recentActivities: { items: [preview('p1')], nextCursor: null },
    } satisfies Group;
    seedGroupsList([toTestGroup(soloWithExpense)]);
    seedDetail(soloWithExpense);

    renderPage();

    expect(screen.queryByTestId('group-next-step')).toBeNull();
    const tabs = screen.getByTestId('group-tabs');
    expect(tabs.dataset.onlyMember).toBe('true');
    expect(tabs.dataset.activity).toBe('p1');
    // As before #1069: the balance and Settle up stay (Add expense stays hidden, EXP-060).
    expect(screen.getAllByTestId('group-summary')).toHaveLength(2);
    expect(screen.getByTestId('group-desktop-header').dataset.oneMember).toBe('false');
});

test('DSH-017 a one-member group with only lifecycle activity shows the next step', () => {
    const soloWithLifecycle = {
        ...soloGroup,
        recentActivities: {
            items: [{ parent: groupCreatedEvent, lastEvent: groupCreatedEvent }],
            nextCursor: null,
        },
    } satisfies Group;
    seedGroupsList([toTestGroup(soloWithLifecycle)]);
    seedDetailWithEmbeddedActivity(soloWithLifecycle);

    renderPage();

    expect(screen.getByTestId('group-next-step')).toBeTruthy();
    expect(screen.queryByTestId('group-tabs')).toBeNull();
});

test('DSH-019 a two-member group never shows the only-member notice', () => {
    seedDetail(detail);

    renderPage();

    expect(screen.getByTestId('group-tabs').dataset.onlyMember).toBe('false');
    expect(screen.queryByTestId('group-next-step')).toBeNull();
});

test('DSH-019 neither the notice nor the next step while the group and its activity load', async () => {
    const soloWithExpense = {
        ...soloGroup,
        recentActivities: { items: [preview('p1')], nextCursor: null },
    } satisfies Group;
    seedGroupsList([toTestGroup(soloWithExpense)]);
    server.use(http.get('*/groups/group-1', () => new Promise<never>(() => undefined)));

    renderPage();

    expect(screen.queryByTestId('group-next-step')).toBeNull();
    expect(screen.getByTestId('group-tabs').dataset.loading).toBe('true');
    expect(screen.getByTestId('group-tabs').dataset.onlyMember).toBe('false');
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByTestId('group-next-step')).toBeNull();
    expect(screen.getByTestId('group-tabs').dataset.onlyMember).toBe('false');
});

/** The supporting pane landmark (SupportingPaneLayout, DSH-029). */
const paneLandmark = () => screen.getByRole('complementary', { name: 'page.pane.label' });

test('GRP-064 from lg: the supporting pane (balances, members, invite) beside the content, no side column or other groups', () => {
    viewport.isDesktop = true;
    seedDetail(detail);

    renderPage();

    const tabs = screen.getByTestId('group-tabs');
    const pane = screen.getByTestId('group-pane');

    expect(tabs.dataset.desktop).toBe('true');
    expect(paneLandmark().contains(pane)).toBe(true);
    expect(paneLandmark().contains(tabs)).toBe(false);
    // The pane comes after the content pane in reading order (DSH-029).
    expect(
        tabs.compareDocumentPosition(paneLandmark()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(pane.dataset.name).toBe(detail.name);
    expect(screen.getByTestId('group-desktop-header').dataset.desktop).toBe('true');
    // The board has no "Other groups" on desktop, and the side card moved into the pane.
    expect(screen.queryByTestId('groups-cards')).toBeNull();
    // Only the phone header summary (hidden from `sm` by CSS) is outside the pane stub.
    expect(screen.getAllByTestId('group-summary')).toHaveLength(1);
});

test('GRP-064 from lg the header round Add people opens the Add people sheet', () => {
    viewport.isDesktop = true;
    seedDetail(detail);

    renderPage();

    expect(screen.queryByRole('dialog', { name: 'add-people-sheet' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'header-add-people' }));

    expect(screen.getByRole('dialog', { name: 'add-people-sheet' })).toBeTruthy();
});

test('GRP-064 from lg the pane Members Add people opens the same sheet', () => {
    viewport.isDesktop = true;
    seedDetail(detail);

    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'pane-add-people' }));

    expect(screen.getByRole('dialog', { name: 'add-people-sheet' })).toBeTruthy();
});

test('GRP-064 DSH-017 from lg the next-step state has the Invite people card in the pane, no balances', () => {
    viewport.isDesktop = true;
    seedGroupsList([soloGroup]);
    seedDetail(soloGroup);

    renderPage();

    expect(screen.getByTestId('group-next-step')).toBeTruthy();
    expect(paneLandmark().contains(screen.getByTestId('group-invite-rail'))).toBe(true);
    expect(screen.queryByTestId('group-pane')).toBeNull();
    expect(screen.queryByTestId('group-summary')).toBeNull();
});

test('GRP-064 below lg: no supporting pane; the side column keeps the balance card and the other groups', () => {
    seedDetail(detail);

    renderPage();

    expect(screen.queryByRole('complementary', { name: 'page.pane.label' })).toBeNull();
    expect(screen.queryByTestId('group-pane')).toBeNull();
    expect(screen.queryByRole('button', { name: 'header-add-people' })).toBeNull();
    expect(screen.getByTestId('group-tabs').dataset.desktop).toBe('false');
    expect(screen.getByTestId('group-desktop-header').dataset.desktop).toBe('false');
    expect(screen.getByTestId('groups-cards').dataset.selected).toBe(group.id);
    expect(screen.getAllByTestId('group-summary')).toHaveLength(2);
});

test('GRP-064 from lg a first load lays out the panes: the pane placeholder, no other-groups skeleton', () => {
    viewport.isDesktop = true;
    getDefaultTestQueryClient().removeQueries({ queryKey: groupsKeys.list() });
    server.use(http.get('*/groups/group-1', () => new Promise<never>(() => undefined)));

    renderPage();

    expect(screen.getByTestId('group-cover-hero').dataset.loading).toBe('true');
    // The pane placeholder (no group yet) in the supporting pane, as on the loaded page.
    const pane = screen.getByTestId('group-pane');

    expect(pane.dataset.loading).toBe('true');
    expect(pane.dataset.name).toBeUndefined();
    expect(paneLandmark().contains(pane)).toBe(true);
    expect(screen.queryByTestId('group-tabs')).toBeNull();
    expect(screen.queryByText('dashboard:groups.otherTitle')).toBeNull();
    // #1146: no back link on desktop, the sidebar is the way home.
    expect(screen.queryByRole('link', { name: 'buttons.back' })).toBeNull();
});

test('GRP-064 below lg a first load has no pane placeholder', () => {
    getDefaultTestQueryClient().removeQueries({ queryKey: groupsKeys.list() });
    server.use(http.get('*/groups/group-1', () => new Promise<never>(() => undefined)));

    renderPage();

    expect(screen.queryByTestId('group-pane')).toBeNull();
});

test('GRP-064 from lg a listed group whose detail is pending shows the pane placeholder', () => {
    viewport.isDesktop = true;
    server.use(http.get('*/groups/group-1', () => new Promise<never>(() => undefined)));

    renderPage();

    const pane = screen.getByTestId('group-pane');

    expect(pane.dataset.loading).toBe('true');
    expect(pane.dataset.name).toBe(group.name);
});

const onCoverBar = (): HTMLElement => {
    const bar = screen
        .getByRole('link', { name: 'buttons.back' })
        .closest<HTMLElement>('[data-variant="on-cover"]');

    if (!bar) {
        throw new Error('no on-cover bar');
    }

    return bar;
};

test('GRP-018 the cover tone is one for the phone header, its bar and the desktop card', () => {
    seedDetail(detail);

    renderPage();

    expect(screen.getByTestId('group-cover-hero').dataset.tone).toBe('photo');
    expect(screen.getByTestId('group-desktop-header').dataset.tone).toBe('photo');
    expect(onCoverBar().dataset.coverTone).toBe('photo');
});

test('GRP-018 a group without a cover: the fallback tone, the bar controls on card discs', () => {
    seedGroupsList([{ ...group, coverUrl: null }]);
    seedDetail({ ...detail, coverUrl: null });

    renderPage();

    expect(screen.getByTestId('group-cover-hero').dataset.tone).toBe('plain');
    expect(screen.getByTestId('group-desktop-header').dataset.tone).toBe('plain');
    expect(onCoverBar().dataset.coverTone).toBe('plain');
});

test('GRP-018 scrolled past the phone cover, the compact bar shows the name with back, invite and More', () => {
    const observers: Array<(entries: Array<Partial<IntersectionObserverEntry>>) => void> = [];

    vi.stubGlobal(
        'IntersectionObserver',
        class {
            constructor(callback: (entries: Array<Partial<IntersectionObserverEntry>>) => void) {
                observers.push(callback);
            }

            observe() {}

            disconnect() {}
        },
    );
    seedDetail(detail);

    renderPage();

    expect(onCoverBar().dataset.collapsed).toBe('false');
    act(() => {
        observers.forEach(callback =>
            callback([{ isIntersecting: false, boundingClientRect: { top: -10 } as DOMRect }]),
        );
    });

    const bar = onCoverBar();

    expect(bar.dataset.collapsed).toBe('true');
    expect(bar.textContent).toContain(detail.name);
    expect(
        within(bar)
            .getAllByRole('button')
            .map(button => button.getAttribute('aria-label')),
    ).toEqual(['common:buttons.invitePeople', 'group:page.moreActions']);
    vi.unstubAllGlobals();
});

test('GRP-018 from sm the group tabs stick under the compact bar; other pages keep them at the top', () => {
    // jsdom applies no CSS: the tabs read the page's offset with a 0 default.
    const tabsFromSm = /@media \(min-width: 768px\) \{([\s\S]*?)\n\}/.exec(tabsCss)?.[1] ?? '';

    expect(tabsFromSm).toContain('top: var(--_tabs-sticky-top, 0)');

    const pageFromSm =
        /@media \(min-width: 768px\) \{\s*\.column \{([^}]*)\}/.exec(pageCss)?.[1] ?? '';

    expect(pageFromSm).toContain(
        '--_tabs-sticky-top: calc(var(--cp-bar-height) + env(safe-area-inset-top))',
    );
});

// #1180: the Get started guide inside the group, the new group's InviteSheet and the Done sheet.
const seedFirstExpense = (): void => {
    getDefaultTestQueryClient().setQueryData<GroupActivityData>(groupsKeys.activity(group.id), {
        pages: [{ items: [domainPreview('p1')], nextCursor: null }],
        pageParams: [null],
    });
};

test('#1180 Q1 A: a group opened from Create group shows the InviteSheet once; Skip for now closes it', async () => {
    seedGroupsList([soloGroup]);
    seedDetail(soloGroup);

    renderPage([{ pathname: '/group/group-1', state: NEW_GROUP_NAV_STATE }]);

    const sheet = await screen.findByRole('dialog', { name: 'invite-sheet' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'skip' }));

    await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'invite-sheet' })).toBeNull();
    });
    // The waiting state stays under it.
    expect(screen.getByTestId('group-next-step')).toBeTruthy();
});

test('#1180 the InviteSheet opens only after the new-group state left the page entry (reload then Back cannot reopen it)', async () => {
    seedGroupsList([soloGroup]);
    seedDetail(soloGroup);

    renderPage([{ pathname: '/group/group-1', state: NEW_GROUP_NAV_STATE }]);

    const sheet = await screen.findByRole('dialog', { name: 'invite-sheet' });
    // The mocked sheet records the entry's state at the moment it first opened.
    expect(sheet.dataset.entryState).toBe('null');
});

test('#1180 a group opened any other way shows no InviteSheet', () => {
    seedGroupsList([soloGroup]);
    seedDetail(soloGroup);

    renderPage([{ pathname: '/group/group-1' }]);

    expect(screen.queryByRole('dialog', { name: 'invite-sheet' })).toBeNull();
});

test('#1180 someone joined: two members and no expense show the joined block, the pinned primary and the tabs', () => {
    seedDetail(group);

    renderPage();

    const block = screen.getByTestId('group-first-expense');
    // The user owns the group: Bob joined (never the creator).
    expect(block.dataset.joined).toBe('Bob');
    expect(screen.getByTestId('group-tabs')).toBeTruthy();
    expect(
        block.compareDocumentPosition(screen.getByTestId('group-tabs')) &
            Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
});

test('#1180 an invitee of a two-member group without an expense sees no "joined" banner', () => {
    const asInvitee = { ...group, role: 'MEMBER' } satisfies Group;
    seedGroupsList([asInvitee]);
    seedDetail(asInvitee);

    renderPage();

    expect(screen.getByTestId('group-first-expense').dataset.joined).toBe('');
});

test('#1180 a group with an expense shows no guide and no Done sheet on arrival', () => {
    seedDetail(detail);

    renderPage();

    expect(screen.queryByTestId('group-first-expense')).toBeNull();
    expect(screen.queryByTestId('group-next-step')).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'done-sheet' })).toBeNull();
});

test("#1180 done: the user's own saved first expense opens the Done sheet and the guide goes", async () => {
    seedDetail(group);

    renderPage();
    expect(screen.getByTestId('group-first-expense')).toBeTruthy();

    act(() => {
        useCreatedExpenseStore.getState().recordCreated(group.id);
        seedFirstExpense();
    });

    expect(await screen.findByRole('dialog', { name: 'done-sheet' })).toBeTruthy();
    expect(screen.queryByTestId('group-first-expense')).toBeNull();
});

test('#1180 the editor opened and cancelled, then the first expense arrives on refetch: no Done sheet', async () => {
    seedDetail(group);

    renderPage();
    act(() => {
        useExpenseModalStore.getState().open();
    });
    act(() => {
        useExpenseModalStore.getState().reset();
    });

    act(() => {
        seedFirstExpense();
    });

    await waitFor(() => {
        expect(screen.queryByTestId('group-first-expense')).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: 'done-sheet' })).toBeNull();
});

test("#1180 an expense saved to another group does not open this group's Done sheet", async () => {
    seedDetail(group);

    renderPage();
    act(() => {
        useCreatedExpenseStore.getState().recordCreated('another-group');
        seedFirstExpense();
    });

    await waitFor(() => {
        expect(screen.queryByTestId('group-first-expense')).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: 'done-sheet' })).toBeNull();
});

test("#1180 an earlier create for this group, a remount with the guide, then another member's first expense: no Done sheet", async () => {
    // Recorded before this visit (another visit of the page): it is the baseline, not a new create.
    useCreatedExpenseStore.getState().recordCreated(group.id);
    seedDetail(group);

    renderPage();
    expect(screen.getByTestId('group-first-expense')).toBeTruthy();

    act(() => {
        seedFirstExpense();
    });

    await waitFor(() => {
        expect(screen.queryByTestId('group-first-expense')).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: 'done-sheet' })).toBeNull();
});

test("#1180 another member's first expense disarms the Done sheet: the user's later expense opens none", async () => {
    seedDetail(group);

    renderPage();
    act(() => {
        seedFirstExpense();
    });
    await waitFor(() => {
        expect(screen.queryByTestId('group-first-expense')).toBeNull();
    });

    act(() => {
        useCreatedExpenseStore.getState().recordCreated(group.id);
        getDefaultTestQueryClient().setQueryData<GroupActivityData>(groupsKeys.activity(group.id), {
            pages: [{ items: [domainPreview('p2'), domainPreview('p1')], nextCursor: null }],
            pageParams: [null],
        });
    });

    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByRole('dialog', { name: 'done-sheet' })).toBeNull();
});

test("#1180 the history arriving while the user's create is in flight waits for it: Done after it is saved", async () => {
    seedDetail(group);

    renderPage();
    act(() => {
        useCreatedExpenseStore.getState().startCreate(group.id);
        seedFirstExpense();
    });
    await waitFor(() => {
        expect(screen.queryByTestId('group-first-expense')).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: 'done-sheet' })).toBeNull();

    act(() => {
        useCreatedExpenseStore.getState().recordCreated(group.id);
    });

    expect(await screen.findByRole('dialog', { name: 'done-sheet' })).toBeTruthy();
});

test("#1180 the cover's Invite people opens the page's one InviteSheet, without Skip for now", () => {
    seedDetail(detail);

    renderPage();

    fireEvent.click(
        within(
            screen
                .getByRole('link', { name: 'buttons.back' })
                .closest<HTMLElement>('[data-variant="on-cover"]') ?? document.body,
        ).getByRole('button', { name: 'common:buttons.invitePeople' }),
    );

    const sheets = screen.getAllByRole('dialog', { name: 'invite-sheet' });
    expect(sheets).toHaveLength(1);
    expect(within(getOrThrow(sheets, 0)).queryByRole('button', { name: SKIP_LABEL })).toBeNull();
});
