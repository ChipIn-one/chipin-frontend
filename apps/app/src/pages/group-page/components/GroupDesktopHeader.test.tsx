// #1015 Flow-Group-Desktop: the group page header from `sm`; #1098: its desktop (`lg`) form;
// GRP-018 (#1112): the cover card, the row under it and the sticky compact bar.
import { Theme } from '@radix-ui/themes';
import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import type { Group as GroupModel } from 'entities/groups';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { toTestGroup } from 'test/groupFixtures';

import { type TitleFocusLatch, TopBar, useTitleFocusLatch } from 'basics/top-bar';

import { GroupCoverSection } from './GroupCoverSection';
import { GroupDesktopHeader } from './GroupDesktopHeader';
import headerCss from './GroupDesktopHeader.module.css?raw';
import { useGroupCover } from './useGroupCover';

const invite = vi.hoisted(() => ({ onShare: vi.fn(() => Promise.resolve()) }));
const INVITE_SHEET = 'invite sheet';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('hooks/pwaHooks', () => ({
    useGroupInvite: () => ({
        isNativeShareSupported: true,
        onShare: invite.onShare,
        onCopyLink: vi.fn(() => Promise.resolve()),
    }),
}));

// DSH-025: every invite entry opens the one InviteSheet (its own tests cover the content).
vi.mock('./GroupInviteSheet', () => ({
    GroupInviteSheet: ({ open }: { open: boolean }) =>
        open ? <div role="dialog" aria-label={INVITE_SHEET} /> : null,
}));

vi.mock('components/modals/settle-up-modal', () => ({
    SettleUpModal: () => <button type="button">{SETTLE_UP}</button>,
}));

vi.mock('components/AddExpenseButton', () => ({
    AddExpenseButton: ({ type }: { type: string }) => (
        <button type="button" data-type={type}>
            {ADD_EXPENSE}
        </button>
    ),
}));

// The dialogs the menu opens, controlled: each shows a named dialog while open.
interface ControlledDialogProps {
    isOpened?: boolean;
}

vi.mock('components/modals/create-update-group-modal', () => ({
    CreateUpdateGroupModal: ({
        isOpened,
        children,
    }: ControlledDialogProps & { children?: unknown }) =>
        isOpened ? <div role="dialog" aria-label="edit dialog" /> : (children ?? null),
}));

vi.mock('components/modals/leave-group-alert-dialog', () => ({
    LeaveGroupAlertDialog: ({ isOpened }: ControlledDialogProps) =>
        isOpened ? <div role="alertdialog" aria-label="leave dialog" /> : null,
}));

vi.mock('components/modals/remove-group-alert-dialog', () => ({
    RemoveGroupAlertDialog: ({ isOpened }: ControlledDialogProps) =>
        isOpened ? <div role="alertdialog" aria-label="delete dialog" /> : null,
}));

const SETTLE_UP = vi.hoisted(() => 'Settle up');
const ADD_EXPENSE = vi.hoisted(() => 'Add expense');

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
    name: 'Lisbon trip',
    inviteToken: 'invite-token',
    description: null,
    creator,
    members: [
        { user: creator, balancesByCurrency: {} },
        { user: { ...creator, id: 'user-2', displayName: 'Sam' }, balancesByCurrency: {} },
    ],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

// The page owns the cover state; the header renders it.
const Header = ({
    group: shown,
    isOneMember,
    isDesktop,
    onAddPeople,
    titleFocusLatch,
}: {
    group: GroupModel;
    isOneMember?: boolean;
    isDesktop?: boolean;
    onAddPeople?: () => void;
    titleFocusLatch?: TitleFocusLatch;
}) => (
    <GroupDesktopHeader
        group={shown}
        cover={useGroupCover(shown)}
        isOneMember={isOneMember}
        isDesktop={isDesktop}
        onAddPeople={onAddPeople}
        titleFocusLatch={titleFocusLatch}
    />
);

type ObserverCallback = (entries: Array<Partial<IntersectionObserverEntry>>) => void;

const observers: ObserverCallback[] = [];

// The card scrolls up under the top of the viewport (useIsScrolledPast), or back into view.
const scrollPastCard = (isPast = true) => {
    act(() => {
        observers.forEach(callback =>
            callback([
                {
                    isIntersecting: !isPast,
                    boundingClientRect: { top: isPast ? -10 : 200 } as DOMRect,
                },
            ]),
        );
    });
};

test('DSH-025 GRP-018 below lg: back, the heading on the card, members under it, Settle up, Add expense primary, invite (opens the InviteSheet) and More', async () => {
    const { container } = render(
        <MemoryRouter>
            <Header group={toTestGroup(group)} />
        </MemoryRouter>,
    );

    // A plain block, not a `<header>`: outside `<main>` that would become a page banner landmark.
    expect(screen.queryByRole('banner')).toBeNull();
    const header = container;
    const back = within(header).getByRole('link', { name: 'buttons.back' });

    expect(back.getAttribute('href')).toBe('/dashboard');
    expect(within(header).getByRole('heading', { level: 1, name: 'Lisbon trip' })).toBeTruthy();
    expect(within(header).getByText('dashboard:groupsCard.members')).toBeTruthy();
    expect(within(header).getByRole('button', { name: SETTLE_UP })).toBeTruthy();
    expect(
        within(header).getByRole('button', { name: ADD_EXPENSE }).getAttribute('data-type'),
    ).toBe('desktop');
    expect(within(header).getByRole('button', { name: 'group:page.moreActions' })).toBeTruthy();
    expect(within(header).queryByRole('button', { name: 'modal.titleEdit' })).toBeNull();

    await userEvent.click(
        within(header).getByRole('button', { name: 'common:buttons.invitePeople' }),
    );
    expect(screen.getByRole('dialog', { name: INVITE_SHEET })).toBeTruthy();
    expect(invite.onShare).not.toHaveBeenCalled();
});

test('DSH-017 a one-member group has no Settle up in the header; invite and More stay', () => {
    render(
        <MemoryRouter>
            <Header
                group={toTestGroup({
                    ...group,
                    members: [{ user: creator, balancesByCurrency: {} }],
                })}
                isOneMember
            />
        </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: SETTLE_UP })).toBeNull();
    expect(screen.getByRole('button', { name: 'common:buttons.invitePeople' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'group:page.moreActions' })).toBeTruthy();
});

const MORE = 'group:page.moreActions';

const renderDesktop = (target: Group = group, onAddPeople?: () => void) =>
    render(
        <MemoryRouter>
            <Header group={toTestGroup(target)} isDesktop onAddPeople={onAddPeople} />
        </MemoryRouter>,
        { wrapper: Theme },
    );

// From `sm` up to `lg` the card keeps invite and More group actions (GRP-018).
const renderTablet = (target: Group = group) =>
    render(
        <MemoryRouter>
            <Header group={toTestGroup(target)} />
        </MemoryRouter>,
        { wrapper: Theme },
    );

// Opens the menu from the keyboard: focus the trigger, then Enter.
const openMenuByKeyboard = async (user: ReturnType<typeof userEvent.setup>) => {
    act(() => {
        screen.getByRole('button', { name: MORE }).focus();
    });
    await user.keyboard('{Enter}');

    return screen.findByRole('menu');
};

const menuItemNames = (menu: HTMLElement): string[] =>
    within(menu)
        .getAllByRole('menuitem')
        .map(item => item.textContent ?? '');

beforeEach(() => {
    invite.onShare.mockClear();
    observers.length = 0;
    vi.stubGlobal(
        'IntersectionObserver',
        class {
            constructor(callback: ObserverCallback) {
                observers.push(callback);
            }

            observe() {}

            disconnect() {}
        },
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
    act(() => {
        onlineManager.setOnline(true);
        useExpenseModalStore.getState().close();
    });
});

test('GRP-018 from lg: no back link (#1146); the name on the card stays the level-1 heading', () => {
    renderDesktop();

    expect(screen.queryByRole('link', { name: 'buttons.back' })).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Lisbon trip' })).toBeTruthy();
});

test('GRP-064 from lg: no buttons on the card; the 32 avatars, a round Add people, Settle up and Add expense under it', async () => {
    const onAddPeople = vi.fn();

    renderDesktop(group, onAddPeople);

    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'common:buttons.invitePeople' })).toBeNull();
    // More group actions stays only in the compact bar (hidden until the card has gone).
    expect(screen.queryByRole('button', { name: MORE })).toBeNull();
    expect(screen.getByRole('button', { name: SETTLE_UP })).toBeTruthy();
    expect(screen.getByRole('button', { name: ADD_EXPENSE }).getAttribute('data-type')).toBe(
        'desktop',
    );

    const stack = screen.getByRole('img', { name: 'members.stackLabel' });
    const addPeople = screen.getByRole('button', { name: 'group:addPeople.row' });

    expect(stack.dataset.size).toBe('32');
    // Add people comes right after the avatars.
    expect(stack.nextElementSibling).toBe(addPeople);
    expect(addPeople.dataset.variant).toBe('neutral-soft');

    await userEvent.click(addPeople);

    expect(onAddPeople).toHaveBeenCalledTimes(1);
});

test('GRP-065 from lg the card shows the name, the description and the member count, in that order', () => {
    renderDesktop({ ...group, description: 'Spring trip' });

    const cover = card();
    const heading = within(cover).getByRole('heading', { level: 1, name: 'Lisbon trip' });
    const description = within(cover).getByText('Spring trip');
    const count = within(cover).getByText('dashboard:groupsCard.members');

    expect(heading.nextElementSibling).toBe(description);
    expect(description.nextElementSibling).toBe(count);
    expect(description.className).toMatch(/description/);
    expect(count.className).toMatch(/memberCount/);
});

test('GRP-065 from lg without a description the member count follows the name', () => {
    renderDesktop();

    const heading = within(card()).getByRole('heading', { level: 1, name: 'Lisbon trip' });

    expect(heading.nextElementSibling?.textContent).toBe('dashboard:groupsCard.members');
});

test('GRP-065 the desktop card clamps the description to two lines; the tones keep their colours', () => {
    // jsdom applies no CSS: the rule text of one selector.
    const rule = (selector: string): string => {
        const start = headerCss.indexOf(`\n${selector} {`);

        return start === -1 ? '' : headerCss.slice(start, headerCss.indexOf('}', start));
    };

    expect(rule('.card[data-desktop] .description')).toContain('-webkit-line-clamp: 2');
    expect(rule('.card[data-desktop] .description')).toContain('font: var(--cp-type-body-sm)');
    expect(rule('.memberCount')).toContain('font: var(--cp-type-caption)');
    expect(rule(".card[data-desktop][data-tone='plain'] .memberCount")).toContain(
        'var(--cp-text-muted)',
    );
    expect(rule(".card[data-desktop][data-tone='photo'] .memberCount")).toContain(
        'var(--cp-media-on)',
    );
});

test('DSH-021 GRP-018 below lg the card menu opens by keyboard: Edit, Leave and, for the owner, Delete; no second Invite', async () => {
    const user = userEvent.setup();
    renderTablet();

    const menu = await openMenuByKeyboard(user);

    expect(menuItemNames(menu)).toEqual([
        'group:modal.titleEdit',
        'common:buttons.leaveGroup',
        'group:removeModal.title',
    ]);
});

test('DSH-021 a member who is not the owner has no Delete group', async () => {
    const user = userEvent.setup();
    renderTablet({ ...group, role: 'MEMBER' });

    const menu = await openMenuByKeyboard(user);

    expect(menuItemNames(menu)).toEqual(['group:modal.titleEdit', 'common:buttons.leaveGroup']);
});

test('DSH-021 choosing Leave group opens the leave dialog', async () => {
    const user = userEvent.setup();
    renderTablet();

    const menu = await openMenuByKeyboard(user);
    await user.click(within(menu).getByRole('menuitem', { name: 'common:buttons.leaveGroup' }));

    expect(await screen.findByRole('alertdialog', { name: 'leave dialog' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog', { name: 'delete dialog' })).toBeNull();
});

test('DSH-021 Edit and Delete open their dialogs', async () => {
    const user = userEvent.setup();
    renderTablet();

    await user.click(
        within(await openMenuByKeyboard(user)).getByRole('menuitem', {
            name: 'group:modal.titleEdit',
        }),
    );
    expect(await screen.findByRole('dialog', { name: 'edit dialog' })).toBeTruthy();

    await user.click(
        within(await openMenuByKeyboard(user)).getByRole('menuitem', {
            name: 'group:removeModal.title',
        }),
    );
    expect(await screen.findByRole('alertdialog', { name: 'delete dialog' })).toBeTruthy();
});

test('DSH-021 NET-006 offline: Edit, Leave and Delete are disabled and say why; the Invite button stays', async () => {
    const user = userEvent.setup();
    act(() => {
        onlineManager.setOnline(false);
    });
    renderTablet();

    const menu = await openMenuByKeyboard(user);
    const item = (name: RegExp) => within(menu).getByRole('menuitem', { name });

    expect(
        // The open menu hides the rest of the page from assistive technology.
        screen
            .getByRole('button', { name: 'common:buttons.invitePeople', hidden: true })
            .hasAttribute('disabled'),
    ).toBe(false);
    for (const name of [/modal\.titleEdit/, /leaveGroup/, /removeModal\.title/]) {
        expect(item(name).getAttribute('aria-disabled')).toBe('true');
        expect(item(name).textContent).toContain('common:outbox.onlineRequired');
    }
});

const card = (): HTMLElement => {
    const element = screen.getByRole('heading', { level: 1 }).closest<HTMLElement>('[data-tone]');

    if (!element) {
        throw new Error('no cover card');
    }

    return element;
};

test('GRP-018 below lg the cover card: the photo under the scrim, name and description on it; members and page actions under it', () => {
    renderTablet({
        ...group,
        coverUrl: 'https://cdn.example.com/group.webp',
        description: 'Spring trip',
    });

    const cover = card();

    expect(cover.dataset.tone).toBe('photo');
    expect(cover.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(cover.querySelector('[class*="scrim"]')).not.toBeNull();
    expect(within(cover).getByText('Spring trip')).toBeTruthy();
    // Only icon buttons on the photo: the member count and the page actions are under the card.
    expect(within(cover).queryByText('dashboard:groupsCard.members')).toBeNull();
    expect(within(cover).queryByRole('button', { name: SETTLE_UP })).toBeNull();
    expect(within(cover).queryByRole('button', { name: ADD_EXPENSE })).toBeNull();
    expect(
        within(cover)
            .getAllByRole('button')
            .map(button => button.getAttribute('aria-label')),
    ).toEqual(['common:buttons.invitePeople', MORE]);
    expect(
        cover.compareDocumentPosition(screen.getByText('dashboard:groupsCard.members')) &
            Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
});

// GRP-019: the default cover's band (DefaultGroupCover), its type in `data-cover-type`.
const defaultCoverType = (): string | undefined =>
    card().querySelector<HTMLElement>('[data-cover-type]')?.dataset.coverType;

test('GRP-018 without a cover, or when it fails to load, the card shows the type default cover without "No image"', () => {
    const { unmount } = renderDesktop();

    expect(card().dataset.tone).toBe('plain');
    expect(card().querySelector('img')).toBeNull();
    expect(defaultCoverType()).toBe(toTestGroup(group).type);
    expect(screen.queryByText('media.noImage')).toBeNull();
    unmount();

    renderDesktop({ ...group, coverUrl: 'https://cdn.example.com/broken.webp' });
    expect(defaultCoverType()).toBeUndefined();
    fireEvent.error(card().querySelector('img') ?? document.body);

    expect(card().dataset.tone).toBe('plain');
    expect(card().querySelector('img')).toBeNull();
    expect(card().querySelector('[class*="scrim"]')).toBeNull();
    expect(defaultCoverType()).toBe(toTestGroup(group).type);
    expect(screen.queryByText('media.noImage')).toBeNull();
});

test('GRP-019 the desktop card without an uploaded cover shows the default cover of its type, OTHER without one', async () => {
    const { unmount } = renderDesktop({ ...group, coverUrl: null, type: 'COUPLE' });

    expect(card().dataset.tone).toBe('plain');
    expect(card().querySelector('[class*="scrim"]')).toBeNull();
    expect(defaultCoverType()).toBe('COUPLE');
    await waitFor(() =>
        expect(card().querySelector('[data-cover-type] svg[aria-hidden="true"]')).not.toBeNull(),
    );
    unmount();

    renderDesktop({ ...group, coverUrl: null });
    expect(defaultCoverType()).toBe('OTHER');
});

test('GRP-018 a long name without spaces is neither truncated nor clamped: the full text wraps', () => {
    const longName = `QA${'a'.repeat(98)}`;

    renderDesktop({ ...group, name: longName });

    const heading = screen.getByRole('heading', { level: 1, name: longName });

    expect(heading.textContent).toBe(longName);
    expect(heading.classList.contains('rt-truncate')).toBe(false);
    // jsdom applies no CSS: the title rule wraps inside words and has no clamp or ellipsis.
    const titleRule = /\.title \{([^}]*)\}/.exec(headerCss)?.[1] ?? '';

    expect(titleRule).toContain('overflow-wrap: anywhere');
    expect(titleRule).not.toMatch(/line-clamp|text-overflow|nowrap/);
});

test('GRP-018 below lg the back link is on the card; from lg there is none', () => {
    const { unmount } = render(
        <MemoryRouter>
            <Header group={toTestGroup(group)} />
        </MemoryRouter>,
    );

    expect(
        within(card()).getByRole('link', { name: 'buttons.back' }).getAttribute('data-variant'),
    ).toBe('on-media');
    unmount();

    renderDesktop();
    expect(screen.queryByRole('link', { name: 'buttons.back' })).toBeNull();
});

test('GRP-018 scrolled past the card, the compact bar keeps back below lg, the name, More, Settle up and Add expense', () => {
    render(
        <MemoryRouter>
            <Header group={toTestGroup(group)} />
        </MemoryRouter>,
    );

    // Mounted but hidden and inert while the card is in view.
    const bar = screen.getByTestId('group-compact-bar');

    expect(bar.dataset.collapsed).toBe('false');
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.hasAttribute('inert')).toBe(true);
    expect(within(bar).queryByRole('button')).toBeNull();

    scrollPastCard();

    expect(screen.getByTestId('group-compact-bar')).toBe(bar);
    expect(bar.dataset.collapsed).toBe('true');
    expect(bar.getAttribute('aria-hidden')).toBeNull();
    expect(bar.hasAttribute('inert')).toBe(false);
    expect(within(bar).getByRole('link', { name: 'buttons.back' })).toBeTruthy();
    // The name repeats the card heading, which stays the page heading.
    expect(within(bar).getByText('Lisbon trip').getAttribute('aria-hidden')).toBe('true');
    expect(within(bar).queryByRole('heading')).toBeNull();
    expect(within(bar).getByRole('button', { name: MORE })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: SETTLE_UP })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: ADD_EXPENSE })).toBeTruthy();
});

test('GRP-018 from lg the compact bar has no back link; a one-member group has no Settle up in it', () => {
    render(
        <MemoryRouter>
            <Header
                group={toTestGroup({
                    ...group,
                    members: [{ user: creator, balancesByCurrency: {} }],
                })}
                isOneMember
                isDesktop
            />
        </MemoryRouter>,
        { wrapper: Theme },
    );

    scrollPastCard();

    const bar = screen.getByTestId('group-compact-bar');

    expect(within(bar).queryByRole('link')).toBeNull();
    expect(within(bar).queryByRole('button', { name: SETTLE_UP })).toBeNull();
    expect(within(bar).getByRole('button', { name: ADD_EXPENSE })).toBeTruthy();
});

test('GRP-018 the compact bar menu keeps Invite people (no Invite button next to it)', async () => {
    const user = userEvent.setup();
    renderDesktop();

    scrollPastCard();
    const bar = screen.getByTestId('group-compact-bar');

    await user.click(within(bar).getByRole('button', { name: MORE }));

    expect(menuItemNames(await screen.findByRole('menu'))[0]).toBe('common:buttons.invitePeople');
});

test('GRP-018 below sm there is no desktop compact bar (the phone TopBar is the bar)', () => {
    vi.stubGlobal(
        'matchMedia',
        (query: string) =>
            ({
                matches: query.includes('max-width'),
                media: query,
                addEventListener: () => undefined,
                removeEventListener: () => undefined,
            }) as unknown as MediaQueryList,
    );

    render(
        <MemoryRouter>
            <Header group={toTestGroup(group)} />
        </MemoryRouter>,
    );

    expect(screen.queryByTestId('group-compact-bar')).toBeNull();
    expect(screen.getAllByRole('button', { name: SETTLE_UP })).toHaveLength(1);
});

// The page wiring: one useGroupCover for the phone header, its on-cover TopBar and the card.
const CoverViews = ({ group: shown }: { group: GroupModel }) => {
    const cover = useGroupCover(shown);

    return (
        <>
            <TopBar
                variant="on-cover"
                title={shown.name}
                backTo="/dashboard"
                coverTone={cover.tone}
            />
            <GroupCoverSection group={shown} cover={cover} />
            <GroupDesktopHeader group={shown} cover={cover} />
        </>
    );
};

test('GRP-018 a cover that fails to load turns the phone header, its TopBar and the desktop card to the fallback', () => {
    const { container } = render(
        <MemoryRouter>
            <CoverViews
                group={toTestGroup({ ...group, coverUrl: 'https://cdn.example.com/broken.webp' })}
            />
        </MemoryRouter>,
    );

    const bar = () => container.querySelector<HTMLElement>('[data-variant="on-cover"]');
    const tones = () =>
        Array.from(container.querySelectorAll<HTMLElement>('[data-tone]')).map(
            view => view.dataset.tone,
        );

    expect(bar()?.dataset.coverTone).toBe('photo');
    expect(tones()).toEqual(['photo', 'photo']);
    expect(container.querySelectorAll('img')).toHaveLength(2);

    // The phone header's image fails.
    fireEvent.error(container.querySelector('img') ?? document.body);

    expect(bar()?.dataset.coverTone).toBe('plain');
    expect(tones()).toEqual(['plain', 'plain']);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[class*="scrim"]')).toBeNull();
    expect(screen.queryByText('media.noImage')).toBeNull();
    // GRP-019: both views show the type's default cover instead.
    expect(container.querySelectorAll('[data-cover-type]')).toHaveLength(2);
});

// useCompactBarFocus: a blur clears the bar's focus hold a frame later (a manual frame queue).
const frames = new Map<number, FrameRequestCallback>();

const runFrames = () => {
    act(() => {
        const queued = [...frames.values()];

        frames.clear();
        queued.forEach(callback => callback(0));
    });
};

const stubFrames = () => {
    frames.clear();
    let nextId = 0;

    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        nextId += 1;
        frames.set(nextId, callback);

        return nextId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
};

const expectShown = (bar: HTMLElement, isShown: boolean) => {
    expect(bar.dataset.collapsed).toBe(String(isShown));
    expect(bar.hasAttribute('inert')).toBe(!isShown);
    expect(bar.getAttribute('aria-hidden')).toBe(isShown ? null : 'true');
};

// The card scrolled away, the focus on a bar button, then the card back in view.
const focusBarThenScrollBack = (name: string) => {
    stubFrames();
    renderDesktop();
    scrollPastCard();
    const bar = screen.getByTestId('group-compact-bar');
    const button = within(bar).getByRole('button', { name });

    act(() => {
        button.focus();
    });
    scrollPastCard(false);

    return { bar, button };
};

test('GRP-018 the compact bar stays shown while it holds focus when the card comes back, then hides a frame after the focus left', () => {
    const { bar, button } = focusBarThenScrollBack(ADD_EXPENSE);

    // Not inert or hidden under the focus: the focus stays on its button.
    expectShown(bar, true);
    expect(document.activeElement).toBe(button);

    act(() => {
        button.blur();
    });
    // The focus may still come back within the frame.
    expectShown(bar, true);

    runFrames();
    expectShown(bar, false);
});

test('GRP-018 moving the focus between two bar buttons keeps the bar shown', () => {
    const { bar, button } = focusBarThenScrollBack(MORE);
    const settleUp = within(bar).getByRole('button', { name: SETTLE_UP });

    fireEvent.blur(button, { relatedTarget: settleUp });
    expect(frames.size).toBe(0);
    act(() => {
        settleUp.focus();
    });
    runFrames();

    expectShown(bar, true);
    expect(document.activeElement).toBe(settleUp);
});

test('GRP-018 switching to another window keeps the bar shown under its focused button', () => {
    const { bar, button } = focusBarThenScrollBack(ADD_EXPENSE);
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);

    // The window lost the focus: focusout without a related target, the button stays active.
    fireEvent.blur(button, { relatedTarget: null });
    runFrames();

    expectShown(bar, true);
    hasFocus.mockRestore();
});

test('GRP-018 the expense dialog opened from the bar keeps it shown until the dialog closes', () => {
    const { bar, button } = focusBarThenScrollBack(ADD_EXPENSE);

    act(() => {
        useExpenseModalStore.getState().open();
    });
    // The dialog (outside the bar) takes the focus.
    act(() => {
        button.blur();
    });
    runFrames();
    expectShown(bar, true);

    act(() => {
        useExpenseModalStore.getState().close();
    });
    // The dialog returns the focus to the button: the bar is still there to take it.
    expectShown(bar, true);
    act(() => {
        button.focus();
    });
    runFrames();
    expectShown(bar, true);
    expect(document.activeElement).toBe(button);

    act(() => {
        button.blur();
    });
    runFrames();
    expectShown(bar, false);
});

test('GRP-018 after the expense dialog closes without returning the focus, the bar hides a frame later', () => {
    const { bar, button } = focusBarThenScrollBack(ADD_EXPENSE);

    act(() => {
        useExpenseModalStore.getState().open();
    });
    act(() => {
        button.blur();
    });
    runFrames();
    act(() => {
        useExpenseModalStore.getState().close();
    });
    expectShown(bar, true);

    runFrames();
    expectShown(bar, false);
});

test('GRP-019 over the default cover the card text starts under the art; the photo tone is unchanged', () => {
    renderDesktop({ ...group, coverUrl: null, type: 'TRIP' });

    expect(card().dataset.tone).toBe('plain');
    // jsdom applies no CSS: only the plain tone pads the text past the art box.
    const plainRule =
        /\.card\[data-tone='plain'\] \.cardText \{([^}]*)\}/.exec(headerCss)?.[1] ?? '';

    expect(plainRule).toContain('min(25%, 120px)');
    expect(headerCss).not.toMatch(/data-tone='photo'\] \.cardText/);
});

test('GRP-064 DSH-029 from lg the focus goes to the page title when the group opens, never a field', () => {
    renderDesktop();

    const heading = screen.getByRole('heading', { level: 1, name: 'Lisbon trip' });

    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
});

test('GRP-064 below lg the title takes no focus on open', () => {
    renderTablet();

    const heading = screen.getByRole('heading', { level: 1, name: 'Lisbon trip' });

    expect(heading.hasAttribute('tabindex')).toBe(false);
    expect(document.activeElement).not.toBe(heading);
});

const OUTSIDE = 'Outside';

// The page around the header: it keeps the latch, and `layout` stands for its tree, which it
// swaps at `lg` (the header remounts).
const FocusPage = ({ target, isDesktop }: { target: Group; isDesktop: boolean }) => {
    const latch = useTitleFocusLatch();

    return (
        <MemoryRouter>
            <button type="button">{OUTSIDE}</button>
            <Header
                key={isDesktop ? 'desktop' : 'tablet'}
                group={toTestGroup(target)}
                isDesktop={isDesktop}
                titleFocusLatch={latch}
            />
        </MemoryRouter>
    );
};

const PORTO = { ...group, id: 'group-2', name: 'Porto trip' } satisfies Group;

test('GRP-064 opened below lg, widening the window across lg does not take the focus', () => {
    const view = render(<FocusPage target={group} isDesktop={false} />, { wrapper: Theme });
    const outside = screen.getByRole('button', { name: OUTSIDE });

    outside.focus();
    view.rerender(<FocusPage target={group} isDesktop />);

    expect(screen.getByRole('heading', { level: 1, name: 'Lisbon trip' })).toBeTruthy();
    expect(document.activeElement).toBe(outside);
});

test('GRP-064 opened from lg, the title is focused once: not again after narrowing and widening', () => {
    const view = render(<FocusPage target={group} isDesktop />, { wrapper: Theme });

    expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Lisbon trip' }),
    );

    const outside = screen.getByRole('button', { name: OUTSIDE });

    outside.focus();
    view.rerender(<FocusPage target={group} isDesktop={false} />);
    view.rerender(<FocusPage target={group} isDesktop />);

    expect(document.activeElement).toBe(outside);
});

test('GRP-064 from lg, going to another group on the same page focuses the new title', () => {
    const view = render(<FocusPage target={group} isDesktop />, { wrapper: Theme });

    screen.getByRole('button', { name: OUTSIDE }).focus();
    view.rerender(<FocusPage target={PORTO} isDesktop />);

    const heading = screen.getByRole('heading', { level: 1, name: 'Porto trip' });

    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
});

test('GRP-064 without a page latch the header still focuses once: isDesktop turning true later takes no focus', () => {
    const view = render(
        <MemoryRouter>
            <button type="button">{OUTSIDE}</button>
            <Header group={toTestGroup(group)} />
        </MemoryRouter>,
        { wrapper: Theme },
    );
    const outside = screen.getByRole('button', { name: OUTSIDE });

    outside.focus();
    view.rerender(
        <MemoryRouter>
            <button type="button">{OUTSIDE}</button>
            <Header group={toTestGroup(group)} isDesktop />
        </MemoryRouter>,
    );

    expect(document.activeElement).toBe(outside);
});
