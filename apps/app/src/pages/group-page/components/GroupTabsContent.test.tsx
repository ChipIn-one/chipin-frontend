import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { ActivityPreview } from 'entities/activity';
import { legacyActivityPreview } from 'entities/balance';
import type { GroupActivityResult } from 'hooks/useGroupDetail';
import { domainPreview, legacyPreview } from 'test/activityFixtures';
import { toTestGroup } from 'test/groupFixtures';

import { GroupTabsContent } from './GroupTabsContent';

const inviteMocks = vi.hoisted(() => ({
    onShare: vi.fn(() => Promise.resolve()),
    onCopyLink: vi.fn(() => Promise.resolve()),
}));

const useInfiniteScrollMock = vi.hoisted(() =>
    vi.fn<(params: { hasMore: boolean; isLoading: boolean; onLoadMore: () => void }) => () => void>(
        () => vi.fn(),
    ),
);

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('hooks/useInfiniteScroll', () => ({
    useInfiniteScroll: useInfiniteScrollMock,
}));

vi.mock('hooks/pwaHooks', () => ({
    useGroupInvite: () => ({
        inviteLink: 'https://chipin.one/invite/group-1',
        isNativeShareSupported: true,
        copyError: null,
        isCopied: false,
        qr: { caption: 'group:inviteSheet.qrCaption' },
        shareContent: { title: 'group:qr.shareTitle', text: 'group:qr.shareText' },
        onShare: inviteMocks.onShare,
        onCopyLink: inviteMocks.onCopyLink,
    }),
}));

// DSH-025: every invite entry opens the one InviteSheet (its own tests cover the content).
vi.mock('./GroupInviteSheet', () => ({
    GroupInviteSheet: ({ open }: { open: boolean }) =>
        open ? <div role="dialog" aria-label="invite sheet" /> : null,
}));

vi.mock('components/modals/settle-up-modal', () => ({
    SettleUpModal: ({ group }: { group: Group }) => <button type="button">{group.id}</button>,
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
        children?: ReactNode;
        emptyState?: ReactNode;
        previews: readonly ActivityPreview[];
    }) =>
        previews.length === 0 ? (
            <>
                {emptyState}
                {children}
            </>
        ) : (
            <>
                <div
                    data-testid="feed-rows"
                    data-ids={previews.map(preview => preview.parent.id).join(',')}
                />
                {children}
            </>
        ),
}));

const addExpenseAction = vi.hoisted(() => ({ isVisible: true }));

vi.mock('components/EmptyStateAddExpenseButton', () => ({
    useEmptyStateAddExpenseAction: () => {
        const label = 'common:buttons.addExpense';

        return addExpenseAction.isVisible ? <button type="button">{label}</button> : undefined;
    },
}));

vi.mock('./GroupBalancesTab', () => ({ GroupBalancesTab: () => null }));
vi.mock('./GroupSettingsTab', () => ({
    GroupSettingsTab: () => <div data-testid="group-settings" data-layout="list" />,
}));
vi.mock('./GroupSettingsForm', () => ({
    GroupSettingsForm: () => <div data-testid="group-settings" data-layout="form" />,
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

const group = {
    id: 'group-1',
    name: 'Vietnam',
    inviteToken: 'invite-token',
    description: null,
    creator,
    members: [{ user: creator, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

const secondMember = {
    ...creator,
    id: 'user-2',
    email: 'bob@example.com',
    displayName: 'Bob',
    firstName: 'Bob',
};

const groupWithTwoMembers = {
    ...group,
    members: [...group.members, { user: secondMember, balancesByCurrency: {} }],
} satisfies Group;

const activityItem = legacyPreview('parent-1');

const groupWithActivity = {
    ...group,
    lastUsedCurrency: 'USD',
    recentActivities: {
        items: [activityItem],
        nextCursor: 20,
    },
} satisfies Group;

const loadMore = vi.fn();

// The group's activity as `useGroupActivity` returns it: its first page loaded.
const activityOf = (
    target: Group,
    overrides: Partial<GroupActivityResult> = {},
): GroupActivityResult => ({
    items: target.recentActivities.items.map(legacyActivityPreview),
    hasMore: target.recentActivities.nextCursor !== null,
    loadedKey: '1:0',
    isFetching: false,
    isNextPageLoading: false,
    isNextPageError: false,
    loadMore,
    refresh: () => Promise.resolve(),
    hasRefreshError: false,
    ...overrides,
});

const renderTabs = (
    target: Group,
    {
        isGroupDataLoading = false,
        isOnlyMember = false,
        isDesktop = false,
        ...overrides
    }: Partial<GroupActivityResult> & {
        isGroupDataLoading?: boolean;
        isOnlyMember?: boolean;
        isDesktop?: boolean;
    } = {},
) =>
    render(
        <GroupTabsContent
            group={toTestGroup(target)}
            isGroupDataLoading={isGroupDataLoading}
            activity={activityOf(target, overrides)}
            onRefresh={() => Promise.resolve()}
            isOnlyMember={isOnlyMember}
            isDesktop={isDesktop}
        />,
    );

beforeEach(() => {
    vi.clearAllMocks();
    addExpenseAction.isVisible = true;
});

test('renders member actions on the left and settle up on the right before tabs', () => {
    renderTabs(group);

    const settleUp = screen.getByRole('button', {
        name: group.id,
    });
    const tabsNav = screen.getByRole('tablist');
    const actions = tabsNav.previousElementSibling;
    const memberActions = actions?.firstElementChild;

    expect(actions?.lastElementChild).toBe(settleUp.parentElement);
    expect(memberActions).not.toBeNull();
    expect(memberActions?.firstElementChild?.children).toHaveLength(group.members.length);

    if (!(memberActions instanceof HTMLElement)) {
        throw new Error('Member actions were not rendered');
    }

    expect(
        within(memberActions).getByRole('button', {
            name: 'common:buttons.invitePeople',
        }),
    ).toBeTruthy();
});

test('#1015 the sections are DS underline tabs in one named tab list', () => {
    renderTabs(group);

    const tabList = screen.getByRole('tablist', { name: 'page.tabs.label' });

    expect(
        within(tabList)
            .getAllByRole('tab')
            .map(tab => tab.textContent),
    ).toEqual(['page.tabs.expenses', 'page.tabs.balances', 'page.tabs.settings']);
    expect(
        screen.getByRole('tab', { name: 'page.tabs.expenses' }).getAttribute('aria-selected'),
    ).toBe('true');
});

test('DSH-025 the member action button opens the InviteSheet instead of sharing at once', async () => {
    const user = userEvent.setup();
    renderTabs(groupWithTwoMembers);

    await user.click(screen.getByRole('button', { name: 'common:buttons.invitePeople' }));

    expect(screen.getByRole('dialog', { name: 'invite sheet' })).toBeTruthy();
    expect(inviteMocks.onShare).not.toHaveBeenCalled();
    expect(inviteMocks.onCopyLink).not.toHaveBeenCalled();
});

test('triggers group activity pagination from the active Expenses tab', () => {
    renderTabs(groupWithActivity, { loadedKey: '3:0' });

    expect(useInfiniteScrollMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ hasMore: true, isLoading: false, loadedKey: '3:0' }),
    );

    const lastCall = useInfiniteScrollMock.mock.lastCall;

    if (!lastCall) {
        throw new Error('Infinite scroll was not initialized');
    }

    lastCall[0].onLoadMore();

    expect(loadMore).toHaveBeenCalledOnce();
});

test('holds the scroll trigger during any activity load, not only a next page', () => {
    renderTabs(groupWithActivity, { isFetching: true, isNextPageLoading: false });

    expect(useInfiniteScrollMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ hasMore: true, isLoading: true }),
    );
});

test('suppresses group activity pagination while another tab is active', () => {
    const user = userEvent.setup();
    renderTabs(groupWithActivity);

    return user.click(screen.getByRole('tab', { name: /page\.tabs\.balances/ })).then(() => {
        expect(useInfiniteScrollMock).toHaveBeenLastCalledWith(
            expect.objectContaining({ hasMore: false }),
        );
    });
});

test('renders the retained activity list retry action after an incremental failure', () => {
    renderTabs(groupWithActivity, { isNextPageError: true });

    return userEvent
        .setup()
        .click(screen.getByRole('button', { name: 'activity:retryAction' }))
        .then(() => {
            expect(loadMore).toHaveBeenCalledOnce();
        });
});

test('renders the group activity exhausted marker after the last page', () => {
    renderTabs({
        ...groupWithActivity,
        recentActivities: { items: [activityItem], nextCursor: null },
    });

    expect(screen.getByText('activity:endOfFeed')).not.toBeNull();
});

test('renders the group expenses empty state once the group has another member', () => {
    renderTabs(groupWithTwoMembers);

    expect(screen.getByText('group:page.expenses.emptyTitle')).not.toBeNull();
});

test('EXP-065: the empty group Expenses tab offers the Add Expense action', () => {
    renderTabs(groupWithTwoMembers);

    const card = screen.getByText('group:page.expenses.emptyTitle').closest('[data-empty-state]');

    expect(card?.querySelector('[data-empty-state-action]')?.textContent).toBe(
        'common:buttons.addExpense',
    );
});

test('EXP-065: without the shell Add Expense action the empty Expenses tab has no action slot', () => {
    addExpenseAction.isVisible = false;
    renderTabs(groupWithTwoMembers);

    const card = screen.getByText('group:page.expenses.emptyTitle').closest('[data-empty-state]');

    expect(card).not.toBeNull();
    expect(card?.querySelector('[data-empty-state-action]')).toBeNull();
});

test('keeps the full skeleton for initial group loading', () => {
    renderTabs(group, { isGroupDataLoading: true });

    expect(screen.getByTestId('activity-skeleton')).not.toBeNull();
});

test('#1015 a failed refresh with the expenses shown: a Retry line that reads the group again', async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn(() => Promise.resolve());

    render(
        <GroupTabsContent
            group={toTestGroup(group)}
            isGroupDataLoading={false}
            activity={activityOf(group)}
            onRefresh={onRefresh}
            hasRefreshError
        />,
    );

    const alert = screen.getByRole('alert');

    await user.click(within(alert).getByRole('button', { name: 'refreshError.retry' }));
    expect(onRefresh).toHaveBeenCalledOnce();
});

test('#1015 no Retry line while the refresh is fine', () => {
    renderTabs(group);

    expect(screen.queryByRole('alert')).toBeNull();
});

test('DSH-019 DSH-025 an only member with a history sees the notice over the expenses; Invite opens the InviteSheet', async () => {
    const user = userEvent.setup();
    renderTabs(groupWithActivity, { isOnlyMember: true });

    const notice = screen.getByText('solo.onlyMember').closest('[data-banner]');
    expect(notice?.getAttribute('data-banner')).toBe('info');
    // The history stays below it.
    expect(screen.queryByText('group:page.expenses.emptyTitle')).toBeNull();

    await user.click(within(notice as HTMLElement).getByRole('button', { name: 'solo.invite' }));
    expect(screen.getByRole('dialog', { name: 'invite sheet' })).toBeTruthy();
    expect(inviteMocks.onShare).not.toHaveBeenCalled();
});

test('DSH-019 no only-member notice otherwise', () => {
    renderTabs(groupWithTwoMembers);

    expect(screen.queryByText('solo.onlyMember')).toBeNull();
});

const tabNames = (): (string | null)[] =>
    within(screen.getByRole('tablist', { name: 'page.tabs.label' }))
        .getAllByRole('tab')
        .map(tab => tab.textContent);

test('GRP-064 GRP-066 from lg the tabs read Expenses, Settlements, Settings; Settings is the form', async () => {
    const user = userEvent.setup();
    renderTabs(groupWithTwoMembers, { isDesktop: true });

    expect(tabNames()).toEqual([
        'page.tabs.expenses',
        'page.tabs.settlements',
        'page.tabs.settings',
    ]);

    await user.click(screen.getByRole('tab', { name: 'page.tabs.settings' }));

    expect(screen.getByTestId('group-settings').dataset.layout).toBe('form');
});

test('GRP-064 GRP-066 below lg the tabs read Expenses, Balances, Settings; Settings is the list', async () => {
    const user = userEvent.setup();
    renderTabs(groupWithTwoMembers);

    expect(tabNames()).toEqual(['page.tabs.expenses', 'page.tabs.balances', 'page.tabs.settings']);

    await user.click(screen.getByRole('tab', { name: 'page.tabs.settings' }));

    expect(screen.getByTestId('group-settings').dataset.layout).toBe('list');
});

/** An expense (`e-*`) or settlement (`s-*`) preview: the chain's creating event sets the kind. */
const ledgerPreview = (parentId: string): ActivityPreview => {
    const preview = domainPreview(parentId);
    const action: string = ACTIVITY_ACTIONS.SETTLEMENT_CREATED;

    return parentId.startsWith('s-')
        ? {
              parent: { ...preview.parent, action, metadata: null },
              lastEvent: { ...preview.lastEvent, action, metadata: null },
          }
        : preview;
};

const feedIds = () => screen.getByTestId('feed-rows').dataset.ids;

test('GRP-064 from lg Expenses lists only expenses and Settlements only settlements', async () => {
    const user = userEvent.setup();
    renderTabs(groupWithTwoMembers, {
        isDesktop: true,
        items: [ledgerPreview('e-1'), ledgerPreview('s-1'), ledgerPreview('e-2')],
    });

    expect(feedIds()).toBe('e-1,e-2');

    await user.click(screen.getByRole('tab', { name: 'page.tabs.settlements' }));

    expect(feedIds()).toBe('s-1');
});

test('GRP-064 from lg an empty Settlements tab says so; the feed keeps loading older pages', async () => {
    const user = userEvent.setup();
    renderTabs(groupWithTwoMembers, {
        isDesktop: true,
        hasMore: true,
        items: [ledgerPreview('e-1')],
    });

    await user.click(screen.getByRole('tab', { name: 'page.tabs.settlements' }));

    expect(screen.getByText('page.settlements.emptyTitle')).toBeTruthy();
    expect(useInfiniteScrollMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ hasMore: true }),
    );
});

test('GRP-064 below lg the Expenses tab keeps every entry', () => {
    renderTabs(groupWithTwoMembers, {
        items: [ledgerPreview('e-1'), ledgerPreview('s-1')],
    });

    expect(feedIds()).toBe('e-1,s-1');
});

test('GRP-064 crossing lg keeps Settings open and shows Expenses for a tab the width does not have', async () => {
    const user = userEvent.setup();
    const props = {
        group: toTestGroup(groupWithTwoMembers),
        isGroupDataLoading: false,
        activity: activityOf(groupWithTwoMembers),
        onRefresh: () => Promise.resolve(),
    };
    const { rerender } = render(<GroupTabsContent {...props} />);
    const selected = (name: string) =>
        screen.getByRole('tab', { name }).getAttribute('aria-selected');

    await user.click(screen.getByRole('tab', { name: 'page.tabs.settings' }));
    rerender(<GroupTabsContent {...props} isDesktop />);

    expect(selected('page.tabs.settings')).toBe('true');
    expect(screen.getByTestId('group-settings').dataset.layout).toBe('form');

    await user.click(screen.getByRole('tab', { name: 'page.tabs.settlements' }));
    rerender(<GroupTabsContent {...props} />);

    expect(selected('page.tabs.expenses')).toBe('true');

    await user.click(screen.getByRole('tab', { name: 'page.tabs.balances' }));
    rerender(<GroupTabsContent {...props} isDesktop />);

    expect(selected('page.tabs.expenses')).toBe('true');
});
