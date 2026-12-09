import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';
import type { BalanceEntry, BalancesMap } from 'api/chipin.raw.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import { currencyRatesKeys } from 'entities/currency-rates';
import type { Group } from 'entities/groups';
import { groupsKeys } from 'entities/groups';
import enDashboard from 'i18n/locales/en/dashboard.json';
import ruDashboard from 'i18n/locales/ru/dashboard.json';
import { type Money, moneyLedgerText } from 'shared/money';
import { useAuthStore } from 'store/authStore';
import { groupBalancesFromMap } from 'test/groupFixtures';
import { seedGroupsList } from 'test/groupsList';
import { setupMswServer } from 'test/mswServer';
import { createTestQueryClient, renderWithQueryClient } from 'test/renderWithQueryClient';
import { mountAsUserClient } from 'test/userClient';

import { GroupsCards } from './GroupsCards';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: { count?: number; query?: string; total?: number }) => {
            if (params?.total !== undefined) {
                return `${key}:${params.total}`;
            }

            if (params?.count !== undefined) {
                return `${key}:${params.count}`;
            }

            if (params?.query !== undefined) {
                return `${key}:${params.query}`;
            }

            return key;
        },
    }),
}));

vi.mock('./group-card', () => ({
    GroupCard: ({ model }: { model: { group: Group; netAmount: Money | null } }) => (
        <div
            data-testid="group-card"
            data-group-id={model.group.id}
            data-net={model.netAmount ? moneyLedgerText(model.netAmount) : 'na'}
        >
            {model.group.name}
        </div>
    ),
    // The pane rows (#1235); their content has its own tests (GroupNetRow.test).
    GroupNetRow: ({ model }: { model: { group: Group } }) => (
        <a href={`/group/${model.group.id}`} data-testid="group-row" data-group-id={model.group.id}>
            {model.group.name}
        </a>
    ),
}));

// The trigger as the real modal's: its child gets the click that opens a dialog named by type.
vi.mock('./modals', async () => {
    const { cloneElement, useState } = await import('react');

    return {
        CreateUpdateGroupModal: ({
            children,
            type,
        }: {
            children: React.ReactElement<{ onClick?: () => void }>;
            type: string;
        }) => {
            const [isOpen, setIsOpen] = useState(false);

            return (
                <>
                    {cloneElement(children, { onClick: () => setIsOpen(true) })}
                    {isOpen && <div role="dialog" aria-label={`modal:${type}`} />}
                </>
            );
        },
    };
});

const NOW = 2_000_000_000;
const DAY_SECONDS = 24 * 60 * 60;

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

const balance = (currency: string, netBalance: number): BalanceEntry => ({
    currency,
    netBalance,
});

const createGroup = ({
    id,
    name,
    balances = [{}],
    createdAt = NOW,
    activityAt,
}: {
    id: string;
    name: string;
    balances?: BalancesMap[];
    createdAt?: number;
    activityAt?: number;
}): Group => {
    const activity = {
        id: `${id}-activity`,
        seq: 1,
        domain: 'GROUP',
        action: ACTIVITY_ACTIONS.GROUP_CREATED,
        actorUserId: creator.id,
        actorSnapshot: {
            displayName: creator.displayName,
            picture: creator.picture,
        },
        subjectType: 'group',
        subjectId: id,
        groupId: id,
        metadata: {
            type: 'group',
            groupId: id,
            groupName: name,
        },
        createdAt: activityAt ?? createdAt,
    } satisfies AppEvent;

    return {
        id,
        name,
        inviteToken: `invite-${id}`,
        description: null,
        creator,
        members: balances.map((balancesByCurrency, index) => ({
            user: {
                ...creator,
                id: `${id}-user-${index}`,
                email: `${id}-user-${index}@example.com`,
            },
            balancesByCurrency: groupBalancesFromMap(balancesByCurrency),
        })),
        createdAt,
        updatedAt: createdAt,
        coverUrl: null,
        simplifyDebts: true,
        type: 'OTHER',
        role: 'OWNER',
        status: 'ACTIVE',
        lastUsedCurrency: null,
        recentActivities: {
            items: activityAt === undefined ? [] : [{ parent: activity, lastEvent: activity }],
            nextCursor: null,
        },
    };
};

const server = setupMswServer();

const renderGroups = (
    groups: Group[],
    selectedGroupId?: string,
    variant: 'list' | 'pane' = 'list',
) => {
    // A signed-in user whose groups list has loaded: the cards wait for nothing.
    seedGroupsList(groups);
    const client = createTestQueryClient();

    client.setQueryData(currencyRatesKeys.all, {
        base: 'USD',
        timestamp: NOW,
        fetchedAt: NOW,
        stale: false,
        rates: { EUR: '0.8', VND: '25900' },
    });
    return renderWithQueryClient(
        <MemoryRouter>
            <GroupsCards
                groups={groups}
                label="Groups"
                selectedGroupId={selectedGroupId}
                variant={variant}
            />
        </MemoryRouter>,
        client,
    );
};

beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(NOW * 1000);

    useAuthStore.setState({ status: 'authenticated' });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

/** A `matchMedia` that answers the desktop query (`lg`, 1280) as `isDesktop`. */
const stubDesktop = (isDesktop: boolean) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
        media: query,
        matches: isDesktop && query === '(min-width: 1280px)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
    }));
};

test('DSH-003 filters mixed-direction groups by their final group net', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const positive = createGroup({
        id: 'positive',
        name: 'Positive',
        balances: [{ USD: balance('USD', 20) }, { USD: balance('USD', -5) }],
    });
    const neutral = createGroup({
        id: 'neutral',
        name: 'Neutral',
        balances: [{ USD: balance('USD', 20) }, { USD: balance('USD', -20) }],
    });
    const negative = createGroup({
        id: 'negative',
        name: 'Negative',
        balances: [{ USD: balance('USD', 5) }, { USD: balance('USD', -20) }],
    });

    renderGroups([positive, neutral, negative]);

    return user
        .click(screen.getByRole('button', { name: 'summary.owedToYou' }))
        .then(() => {
            expect(screen.getByText('Positive')).toBeTruthy();
            expect(screen.queryByText('Neutral')).toBeNull();
            expect(screen.queryByText('Negative')).toBeNull();

            return user.click(screen.getByRole('button', { name: 'summary.youOwe' }));
        })
        .then(() => {
            expect(screen.queryByText('Positive')).toBeNull();
            expect(screen.queryByText('Neutral')).toBeNull();
            expect(screen.getByText('Negative')).toBeTruthy();
        });
});

test('DSH-004 keeps recent settled groups visible and collapses only >15-day inactive groups', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const active = createGroup({
        id: 'active',
        name: 'Active',
        balances: [{ USD: balance('USD', 10) }],
    });
    const recentSettled = createGroup({
        id: 'recent-settled',
        name: 'Recent settled',
    });
    const oldSettled = createGroup({
        id: 'old-settled',
        name: 'Old settled',
        createdAt: NOW - 30 * DAY_SECONDS,
    });

    renderGroups([active, recentSettled, oldSettled]);

    expect(screen.getByText('Recent settled')).toBeTruthy();
    expect(screen.queryByText('Old settled')).toBeNull();
    expect(screen.getByText('groups.settledAutoHide')).toBeTruthy();
    expect(screen.getByText('groups.settledCount:1')).toBeTruthy();

    return user
        .click(screen.getByRole('button', { name: /groups.showSettled/ }))
        .then(() => {
            const hiddenGroup = screen.getByText('Old settled');
            const hideButton = screen.getByRole('button', { name: /groups.hideSettled/ });

            expect(
                hideButton.compareDocumentPosition(hiddenGroup) & Node.DOCUMENT_POSITION_FOLLOWING,
            ).toBeTruthy();

            return user.click(screen.getByRole('button', { name: 'summary.owedToYou' }));
        })
        .then(() => {
            expect(screen.queryByText('Recent settled')).toBeNull();
            expect(screen.queryByText('Old settled')).toBeNull();
            expect(screen.queryByRole('button', { name: /groups.hideSettled/ })).toBeNull();
        });
});

test('DSH-004/DSH-005 search surfaces an auto-hidden settled group', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const active = createGroup({
        id: 'active',
        name: 'Vietnam',
        balances: [{ USD: balance('USD', 10) }],
    });
    const oldSettled = createGroup({
        id: 'old',
        name: 'Archive Thailand',
        createdAt: NOW - 30 * DAY_SECONDS,
    });

    renderGroups([active, oldSettled]);

    expect(screen.queryByText('Archive Thailand')).toBeNull();

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() =>
            user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'Thailand'),
        )
        .then(() => {
            expect(screen.getByText('Archive Thailand')).toBeTruthy();
            expect(screen.queryByText('Vietnam')).toBeNull();
        });
});

test('DSH-005 preserves the query after blur and clears it explicitly', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const vietnam = createGroup({
        id: 'vietnam',
        name: 'Vietnam',
        balances: [{ USD: balance('USD', 10) }],
    });
    const bali = createGroup({
        id: 'bali',
        name: 'Bali',
        balances: [{ USD: balance('USD', 5) }],
    });

    renderGroups([vietnam, bali]);

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() =>
            user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'Vietnam'),
        )
        .then(() => {
            expect(screen.queryByText('Bali')).toBeNull();
            return user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' }));
        })
        .then(() => {
            const collapsedSearch = screen.getByRole('button', {
                name: 'groups.searchActiveLabel:Vietnam',
            });

            expect(collapsedSearch.getAttribute('data-query-active')).toBe('true');
            expect(screen.queryByRole('textbox', { name: 'groups.searchLabel' })).toBeNull();

            return user.click(collapsedSearch);
        })
        .then(() => {
            const input = screen.getByRole<HTMLInputElement>('textbox', {
                name: 'groups.searchLabel',
            });

            expect(input.value).toBe('Vietnam');
            return user.click(screen.getByRole('button', { name: 'groups.clearSearch' }));
        })
        .then(() => {
            expect(screen.getByText('Vietnam')).toBeTruthy();
            expect(screen.getByText('Bali')).toBeTruthy();
        });
});

test('DSH-005 composes search with the selected debt filter', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const owedVietnam = createGroup({
        id: 'owed-vietnam',
        name: 'Vietnam trip',
        balances: [{ USD: balance('USD', 5) }],
    });
    const owesVietnam = createGroup({
        id: 'owes-vietnam',
        name: 'Vietnam work',
        balances: [{ USD: balance('USD', -5) }],
    });
    const owedHome = createGroup({
        id: 'owed-home',
        name: 'Home',
        balances: [{ USD: balance('USD', 10) }],
    });

    renderGroups([owedVietnam, owesVietnam, owedHome]);

    return user
        .click(screen.getByRole('button', { name: 'summary.owedToYou' }))
        .then(() => user.click(screen.getByRole('button', { name: 'groups.searchLabel' })))
        .then(() =>
            user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'Vietnam'),
        )
        .then(() => {
            expect(screen.getByText('Vietnam trip')).toBeTruthy();
            expect(screen.queryByText('Vietnam work')).toBeNull();
            expect(screen.queryByText('Home')).toBeNull();
        });
});

test('DSH-003 keeps a selected settled group in backend order without prepending', () => {
    const activeFirst = createGroup({
        id: 'first',
        name: 'First',
        balances: [{ USD: balance('USD', 10) }],
    });
    const selectedSettled = createGroup({
        id: 'selected',
        name: 'Selected',
    });
    const activeLast = createGroup({
        id: 'last',
        name: 'Last',
        balances: [{ USD: balance('USD', -5) }],
    });

    renderGroups([activeFirst, selectedSettled, activeLast], selectedSettled.id);

    expect(
        screen.getAllByTestId('group-card').map(element => element.getAttribute('data-group-id')),
    ).toEqual(['first', 'selected', 'last']);
});

test('uses one full-width thick settled toggle with state chevrons', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const oldSettled = createGroup({
        id: 'old-settled-control',
        name: 'Old settled control',
        createdAt: NOW - 30 * DAY_SECONDS,
    });

    renderGroups([oldSettled]);

    const toggle = screen.getByRole('button', { name: /groups.showSettled/ });
    expect(toggle.textContent).toContain('groups.settledCount:1');
    expect(toggle.textContent).toContain('groups.showSettled');
    expect(toggle.dataset.size).toBe('md');
    expect(toggle.querySelector('.lucide-chevron-down')).not.toBeNull();
    expect(toggle.querySelector('.lucide-chevron-up')).toBeNull();

    return user.click(toggle).then(() => {
        expect(
            screen
                .getByRole('button', { name: /groups.hideSettled/ })
                .querySelector('.lucide-chevron-up'),
        ).not.toBeNull();
    });
});

test('DSH-027 below the desktop layout Create shows its icon and label, named Create group', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const group = createGroup({
        id: 'header-actions',
        name: 'Header actions',
        balances: [{ USD: balance('USD', 1) }],
    });

    renderGroups([group]);

    const search = screen.getByRole('button', { name: 'groups.searchLabel' });
    const create = screen.getByRole('button', { name: 'common:buttons.createGroup' });

    // #450: both 36 high (sm) like the filter chips; Search stays icon-only.
    expect(search.dataset.variant).toBe('neutral-soft');
    expect(search.dataset.size).toBe('sm');
    expect(create.dataset.size).toBe('sm');
    expect(create.textContent).toBe('common:buttons.create');
    expect(create.querySelector('.lucide-user-round-plus')).not.toBeNull();
    expect(create.querySelector('.lucide-plus')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();

    return user.click(create).then(() => {
        expect(screen.getByRole('dialog', { name: 'modal:create' })).toBeTruthy();
    });
});

test('DSH-027 the search still opens from its 36 button beside the labelled Create', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const vietnam = createGroup({
        id: 'vietnam',
        name: 'Vietnam trip',
        balances: [{ USD: balance('USD', 1) }],
    });
    const bali = createGroup({
        id: 'bali',
        name: 'Bali',
        balances: [{ USD: balance('USD', 1) }],
    });

    renderGroups([vietnam, bali]);

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() => {
            const input = screen.getByRole('textbox', { name: 'groups.searchLabel' });

            expect(document.activeElement).toBe(input);
            // Create stays beside the open search, with its label.
            expect(
                screen.getByRole('button', { name: 'common:buttons.createGroup' }).textContent,
            ).toBe('common:buttons.create');

            return user.type(input, 'viet');
        })
        .then(() => {
            expect(screen.getByText('Vietnam trip')).toBeTruthy();
            expect(screen.queryByText('Bali')).toBeNull();
        });
});

test('DSH-027 from the desktop layout the header keeps the 44 icon buttons', () => {
    stubDesktop(true);
    const group = createGroup({
        id: 'desktop-header',
        name: 'Desktop header',
        balances: [{ USD: balance('USD', 1) }],
    });

    renderGroups([group]);

    const search = screen.getByRole('button', { name: 'groups.searchLabel' });
    const create = screen.getByRole('button', { name: 'common:buttons.createGroup' });

    expect(search.dataset.size).toBeUndefined();
    expect(create.dataset.variant).toBe('neutral-soft');
    expect(create.dataset.size).toBeUndefined();
    expect(create.textContent).toBe('');
    expect(create.querySelector('.lucide-plus')).not.toBeNull();
});

test('DSH-027 the settled note says settled groups hide after 15 days of inactivity', () => {
    const oldSettled = createGroup({
        id: 'old-settled',
        name: 'Old settled',
        createdAt: NOW - 30 * DAY_SECONDS,
    });

    renderGroups([oldSettled]);

    // #451: body-sm (Radix size 2) below the desktop layout, the caption size from `lg`.
    // jsdom computes no styles, so the size is read from Radix's responsive size classes
    // (same approach as SegmentedControl.test.tsx); update them if a Radix upgrade renames them.
    const note = screen.getByText('groups.settledAutoHide');

    expect(note.className).toContain('rt-r-size-2');
    expect(note.className).toContain('lg:rt-r-size-1');
    expect(enDashboard.groups.settledAutoHide).toBe(
        'Settled groups are hidden after 15 days of inactivity.',
    );
    expect(ruDashboard.groups.settledAutoHide).toBe(
        'Группы без долгов скрываются после 15 дней без активности.',
    );
});

test('keeps clear search keyboard-accessible before collapsing on focus exit', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const vietnam = createGroup({
        id: 'keyboard-search',
        name: 'Vietnam keyboard',
        balances: [{ USD: balance('USD', 10) }],
    });

    renderGroups([vietnam]);

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() =>
            user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'Vietnam'),
        )
        .then(() => user.tab())
        .then(() => {
            const clearButton = screen.getByRole('button', {
                name: 'groups.clearSearch',
            });

            expect(document.activeElement).toBe(clearButton);
            expect(screen.getByRole('textbox', { name: 'groups.searchLabel' })).toBeTruthy();

            return user.keyboard('{Enter}');
        })
        .then(() => {
            const input = screen.getByRole('textbox', {
                name: 'groups.searchLabel',
            });

            expect(input).toBeTruthy();
            expect(document.activeElement).toBe(input);
        });
});

test('announces retained search state after collapse', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const vietnam = createGroup({
        id: 'retained-search',
        name: 'Vietnam retained',
        balances: [{ USD: balance('USD', 10) }],
    });

    renderGroups([vietnam]);

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() =>
            user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'Vietnam'),
        )
        .then(() => user.click(screen.getByRole('button', { name: 'common:buttons.createGroup' })))
        .then(() => {
            expect(
                screen.getByRole('button', {
                    name: 'groups.searchActiveLabel:Vietnam',
                }),
            ).toBeTruthy();
        });
});

test('DSH-006 DSH-022: the one empty line differs for a search and a debt filter', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const owed = createGroup({
        id: 'empty-copy',
        name: 'Vietnam',
        balances: [{ USD: balance('USD', 10) }],
    });

    renderGroups([owed]);

    return user
        .click(screen.getByRole('button', { name: 'summary.youOwe' }))
        .then(() => {
            const emptyDescription = screen.getByText('dashboard:groups.filterEmptyDescription');
            const emptyLine = emptyDescription.closest('[data-empty-state]');

            // DSH-022: one line in the list, no picture.
            expect(emptyLine?.getAttribute('data-empty-state')).toBe('inline');
            expect(screen.queryByText('dashboard:groups.searchEmptyDescription')).toBeNull();

            return user.click(screen.getByRole('button', { name: 'groups.searchLabel' }));
        })
        .then(() =>
            user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'missing'),
        )
        .then(() => {
            expect(screen.getByText('dashboard:groups.searchEmptyDescription')).toBeTruthy();
            expect(screen.queryByText('dashboard:groups.filterEmptyDescription')).toBeNull();
        });
});

test('DSH-006: Show all resets the debt filter and search', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const owed = createGroup({
        id: 'show-all-owed',
        name: 'Vietnam',
        balances: [{ USD: balance('USD', 10) }],
    });
    const owes = createGroup({
        id: 'show-all-owes',
        name: 'Lisbon',
        balances: [{ USD: balance('USD', -5) }],
    });

    renderGroups([owed, owes]);

    return user
        .click(screen.getByRole('button', { name: 'summary.youOwe' }))
        .then(() => user.click(screen.getByRole('button', { name: 'groups.searchLabel' })))
        .then(() =>
            user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'missing'),
        )
        .then(() => user.click(screen.getByRole('button', { name: 'activity:showAllAction' })))
        .then(() => {
            const allFilter = screen.getByRole('button', { name: 'groups.filterAll' });

            expect(screen.queryByText('dashboard:groups.filterEmptyDescription')).toBeNull();
            expect(screen.queryByRole('button', { name: 'activity:showAllAction' })).toBeNull();
            expect(allFilter.getAttribute('aria-pressed')).toBe('true');
            expect(document.activeElement).toBe(allFilter);
            expect(screen.getByRole('button', { name: 'groups.searchLabel' })).toBeTruthy();
            expect(screen.getByText('Vietnam')).toBeTruthy();
            expect(screen.getByText('Lisbon')).toBeTruthy();
        });
});

test('every debt filter is a FilterChip and only the active one is pressed (#1013)', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderGroups([
        createGroup({
            id: 'selected-filter',
            name: 'Vietnam',
            balances: [{ USD: balance('USD', 10) }],
        }),
    ]);

    const filters = within(screen.getByRole('group', { name: 'groups.filtersLabel' })).getAllByRole(
        'button',
    );
    const selectedOf = () =>
        filters.filter(filter => filter.getAttribute('aria-pressed') === 'true');

    expect(filters.map(filter => filter.getAttribute('type'))).toEqual([
        'button',
        'button',
        'button',
    ]);
    expect(filters.every(filter => filter.hasAttribute('aria-pressed'))).toBe(true);
    expect(selectedOf().map(filter => filter.textContent)).toEqual(['groups.filterAll']);

    return user.click(screen.getByRole('button', { name: 'summary.youOwe' })).then(() => {
        expect(selectedOf().map(filter => filter.textContent)).toEqual(['summary.youOwe']);
    });
});

test('DSH-006 DSH-022: with the All filter and no search the empty line says no groups found, no Show all', () => {
    renderGroups([]);

    const emptyLine = screen
        .getByText('dashboard:groups.filterEmptyTitle')
        .closest('[data-empty-state]');

    expect(emptyLine?.getAttribute('data-empty-state')).toBe('inline');
    expect(screen.queryByText('dashboard:groups.filterEmptyDescription')).toBeNull();
    expect(screen.queryByText('dashboard:groups.searchEmptyDescription')).toBeNull();
    expect(screen.queryByRole('button', { name: 'activity:showAllAction' })).toBeNull();
});

// #1123: one tap on the search button opens the search and focuses its input in the same gesture,
// so the on-screen keyboard opens at once.
test('#1123 one tap on the search button opens the search and focuses its input', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const group = createGroup({
        id: 'tap-search',
        name: 'Tap search',
        balances: [{ USD: balance('USD', 1) }],
    });

    // iOS opens the keyboard only for a focus inside the tap handler: a native listener on the
    // document runs after React's root listener in the same dispatch and records the focus there,
    // so a focus deferred to an effect or a microtask fails this test.
    let focusedInTap: Element | null = null;
    const recordFocus = () => {
        focusedInTap = document.activeElement;
    };

    renderGroups([group]);
    document.addEventListener('click', recordFocus);

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() => {
            document.removeEventListener('click', recordFocus);
            const container = screen.getByRole('search', { name: 'groups.searchLabel' });
            const input = screen.getByRole('textbox', { name: 'groups.searchLabel' });

            expect(container.contains(input)).toBe(true);
            expect(focusedInTap).toBe(input);
            expect(document.activeElement).toBe(input);
            // A tap inside the search area, off the input, keeps it open.
            return user.click(container);
        })
        .then(() => {
            expect(screen.getByRole('textbox', { name: 'groups.searchLabel' })).toBeTruthy();
            // A tap outside the search closes it.
            return user.click(document.body);
        })
        .then(() => {
            expect(screen.queryByRole('textbox', { name: 'groups.searchLabel' })).toBeNull();
        });
});

test('#1123 one tap on the collapsed active search re-expands it and focuses its input', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const group = createGroup({
        id: 'tap-active-search',
        name: 'Vietnam',
        balances: [{ USD: balance('USD', 1) }],
    });

    renderGroups([group]);

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() =>
            user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'Vietnam'),
        )
        .then(() => user.click(document.body))
        .then(() =>
            user.click(screen.getByRole('button', { name: 'groups.searchActiveLabel:Vietnam' })),
        )
        .then(() => {
            const input = screen.getByRole<HTMLInputElement>('textbox', {
                name: 'groups.searchLabel',
            });

            expect(input.value).toBe('Vietnam');
            expect(document.activeElement).toBe(input);
        });
});

test('returns focus to the search trigger on Escape from the input and the container', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const group = createGroup({
        id: 'escape-search',
        name: 'Escape search',
        balances: [{ USD: balance('USD', 1) }],
    });
    const searchButton = () => screen.getByRole('button', { name: 'groups.searchLabel' });

    renderGroups([group]);

    return user
        .click(searchButton())
        .then(() => {
            expect(document.activeElement).toBe(
                screen.getByRole('textbox', { name: 'groups.searchLabel' }),
            );
            return user.keyboard('{Escape}');
        })
        .then(() => {
            expect(screen.queryByRole('textbox', { name: 'groups.searchLabel' })).toBeNull();
            expect(document.activeElement).toBe(searchButton());
            return user.click(searchButton());
        })
        .then(() => {
            // The container itself (tabindex -1) can hold the focus too: Escape closes from there.
            const container = screen.getByRole('search', { name: 'groups.searchLabel' });

            container.focus();
            expect(document.activeElement).toBe(container);
            return user.keyboard('{Escape}');
        })
        .then(() => {
            expect(screen.queryByRole('textbox', { name: 'groups.searchLabel' })).toBeNull();
            expect(document.activeElement).toBe(searchButton());
        });
});

test('shows the skeleton while the first load of the groups list is pending', () => {
    const client = createTestQueryClient();

    mountAsUserClient('user-1', client);
    client.setQueryData(currencyRatesKeys.all, {
        base: 'USD',
        timestamp: NOW,
        fetchedAt: NOW,
        stale: false,
        rates: {},
    });
    // The list's first load never answers.
    server.use(http.get('*/groups', () => new Promise<never>(() => undefined)));

    renderWithQueryClient(
        <MemoryRouter>
            <GroupsCards groups={[]} label="Groups" />
        </MemoryRouter>,
        client,
    );

    expect(screen.queryByRole('group', { name: 'groups.filtersLabel' })).toBeNull();
    expect(client.getQueryState(groupsKeys.list())?.fetchStatus).toBe('fetching');
});

const paneGroups = (count: number) =>
    Array.from({ length: count }, (_, index) =>
        createGroup({
            id: `pane-${index + 1}`,
            name: `Pane group ${index + 1}`,
            // The third group is settled and inactive for 20 days: auto-hidden in the list.
            ...(index === 2
                ? { createdAt: NOW - 20 * DAY_SECONDS }
                : { balances: [{ USD: balance('USD', index + 1) }] }),
        }),
    );

const listedIds = () =>
    screen.getAllByTestId('group-row').map(row => row.getAttribute('data-group-id'));

test('DSH-031 the pane section has the title-2 heading, search and Create, and no debt filters', () => {
    stubDesktop(true);
    renderGroups(paneGroups(2), undefined, 'pane');

    const section = screen.getByRole('region', { name: 'Groups' });
    const search = within(section).getByRole('button', { name: 'groups.searchLabel' });
    const create = within(section).getByRole('button', { name: 'common:buttons.createGroup' });

    expect(within(section).getByRole('heading', { level: 2, name: 'Groups' })).toBeTruthy();
    expect(search.dataset.size).toBe('sm');
    expect(create.textContent).toBe('common:buttons.create');
    expect(create.querySelector('.lucide-plus')).not.toBeNull();
    expect(screen.queryByRole('group', { name: 'groups.filtersLabel' })).toBeNull();
    expect(screen.queryByText('groups.settledAutoHide')).toBeNull();
    // DSH-031: plain rows in the one section card, no stacked group cards.
    const rows = within(section).getAllByTestId('group-row');

    expect(rows).toHaveLength(2);
    expect(new Set(rows.map(row => row.parentElement)).size).toBe(1);
    expect(screen.queryAllByTestId('group-card')).toHaveLength(0);
});

test('DSH-031 the pane shows six groups in the source order, settled included, and expands in place', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const groups = paneGroups(8);

    renderGroups(groups, undefined, 'pane');

    expect(listedIds()).toEqual(groups.slice(0, 6).map(group => group.id));

    const expand = screen.getByRole('button', { name: 'pane.allGroups:8' });

    expect(expand.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(expand.getAttribute('aria-controls') ?? '')).not.toBeNull();

    return user
        .click(expand)
        .then(() => {
            expect(listedIds()).toEqual(groups.map(group => group.id));
            const collapse = screen.getByRole('button', { name: 'pane.showFewer' });

            expect(collapse.getAttribute('aria-expanded')).toBe('true');
            return user.click(collapse);
        })
        .then(() => {
            expect(listedIds()).toHaveLength(6);
        });
});

test('DSH-031 six groups or fewer show no All groups control', () => {
    renderGroups(paneGroups(6), undefined, 'pane');

    expect(listedIds()).toHaveLength(6);
    expect(screen.queryByRole('button', { name: /pane\.allGroups/ })).toBeNull();
});

test('DSH-031 one tap on the pane search focuses its field; a query lists every match', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let focusedInTap: Element | null = null;
    const recordFocus = () => {
        focusedInTap = document.activeElement;
    };

    renderGroups(paneGroups(8), undefined, 'pane');
    // Nothing is focused on open (no keyboard by itself).
    expect(document.activeElement).toBe(document.body);
    document.addEventListener('click', recordFocus);

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() => {
            document.removeEventListener('click', recordFocus);
            const input = screen.getByRole('textbox', { name: 'groups.searchLabel' });

            expect(focusedInTap).toBe(input);
            return user.type(input, 'Pane group');
        })
        .then(() => {
            expect(listedIds()).toHaveLength(8);
            expect(screen.queryByRole('button', { name: /pane\.allGroups/ })).toBeNull();
        });
});

test('DSH-031 DSH-006 Show all after a pane search with no match returns focus to the search button', () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    renderGroups(paneGroups(3), undefined, 'pane');

    return user
        .click(screen.getByRole('button', { name: 'groups.searchLabel' }))
        .then(() => user.type(screen.getByRole('textbox', { name: 'groups.searchLabel' }), 'zzz'))
        .then(() => {
            expect(screen.queryAllByTestId('group-row')).toHaveLength(0);
            return user.click(screen.getByRole('button', { name: 'activity:showAllAction' }));
        })
        .then(() => {
            expect(listedIds()).toHaveLength(3);
            expect(document.activeElement).toBe(
                screen.getByRole('button', { name: 'groups.searchLabel' }),
            );
        });
});
