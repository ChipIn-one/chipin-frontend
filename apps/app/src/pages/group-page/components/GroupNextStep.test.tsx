// DSH-017 (#1069 board 3 a; #1180 boards o1180-Phone e, o1180-Desktop b): the waiting state of
// a group with one member.
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import enGroup from 'i18n/locales/en/group.json';
import ruDashboard from 'i18n/locales/ru/dashboard.json';
import ruGroup from 'i18n/locales/ru/group.json';
import { useInviteSharedStore } from 'store/inviteSharedStore';
import { usePinnedPrimaryStore } from 'store/pinnedPrimaryStore';
import { toTestGroup } from 'test/groupFixtures';

import { GroupNextStep } from './GroupNextStep';

const invite = vi.hoisted(() => ({
    inviteLink: 'https://chipin.one/join/group/invite-token',
    isNativeShareSupported: false,
    copyError: null,
    isCopied: false,
    qr: { caption: 'inviteSheet.qrCaption' },
    shareContent: { title: 'qr.shareTitle', text: 'qr.shareText' },
    onShare: vi.fn(() => Promise.resolve()),
    onCopyLink: vi.fn(() => Promise.resolve()),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('hooks/pwaHooks', () => ({
    useGroupInvite: () => invite,
}));

vi.mock('components/OfflineQRCode', () => ({
    OfflineQRCode: () => <div data-testid="qr-code" />,
}));

vi.mock('./GroupSettingsTab', () => ({
    GroupSettingsTab: ({ group }: { group: { id: string } }) => (
        <div data-testid="group-settings" data-group-id={group.id} />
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

const group = {
    id: 'group-1',
    name: 'Lisbon trip',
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

const onRefresh = vi.fn(() => Promise.resolve());

const renderStep = (hasRefreshError = false) =>
    render(
        <GroupNextStep
            group={toTestGroup(group)}
            onRefresh={onRefresh}
            hasRefreshError={hasRefreshError}
        />,
    );

beforeEach(() => {
    vi.clearAllMocks();
    invite.isNativeShareSupported = false;
    useInviteSharedStore.getState().reset();
});

test('DSH-017 #1180 the waiting state shows the guide at 1 of 3 with the status lines and the note', () => {
    useInviteSharedStore.getState().markShared(group.id);
    renderStep();

    const guide = screen.getByRole('region', { name: 'getStarted.title' });
    expect(within(guide).getByText('getStarted.progress')).toBeTruthy();
    const steps = within(guide).getAllByRole('listitem');
    expect(steps.map(step => step.dataset.state)).toEqual(['done', 'current', 'upcoming']);
    expect(steps[1]?.getAttribute('aria-current')).toBe('step');
    expect(within(guide).getByText('getStarted.waiting')).toBeTruthy();
    expect(within(guide).getByText('getStarted.needsTwo')).toBeTruthy();
    expect(screen.getByText('getStarted.note')).toBeTruthy();
    // The old next-step card is gone.
    expect(screen.queryByTestId('empty-group-scene')).toBeNull();
    expect(enGroup.getStarted.waiting).toBe('Link shared, waiting for someone to join');
    expect(ruGroup.getStarted.needsTwo).toBe('Для разделения нужны минимум двое');
});

test('DSH-017 #1213 after Skip for now (link never shared) step 2 has no waiting line and stays the current step', () => {
    useInviteSharedStore.getState().markShared('another-group');
    renderStep();

    const guide = screen.getByRole('region', { name: 'getStarted.title' });
    const steps = within(guide).getAllByRole('listitem');
    expect(steps.map(step => step.dataset.state)).toEqual(['done', 'current', 'upcoming']);
    expect(within(guide).queryByText('getStarted.waiting')).toBeNull();
    expect(within(guide).getByText('getStarted.needsTwo')).toBeTruthy();
    // Step 2 keeps its call to action.
    expect(screen.getByRole('button', { name: /getStarted\.steps\.invite\.title/ })).toBeTruthy();
});

test('DSH-017 #1213 step 2 says the link waits for someone to join right after it is shared', () => {
    renderStep();

    const guide = screen.getByRole('region', { name: 'getStarted.title' });
    expect(within(guide).queryByText('getStarted.waiting')).toBeNull();

    act(() => {
        useInviteSharedStore.getState().markShared(group.id);
    });

    expect(within(guide).getByText('getStarted.waiting')).toBeTruthy();
});

test('DSH-017 DSH-025 #1180 the one pinned primary Share invite link opens the InviteSheet, not the share at once', async () => {
    const user = userEvent.setup();
    renderStep();

    const primary = screen.getByRole('button', { name: 'inviteSheet.shareLink' });
    expect(primary.getAttribute('data-variant')).toBe('primary');
    expect(
        screen.getAllByRole('button').filter(button => button.dataset.variant === 'primary'),
    ).toHaveLength(1);

    await user.click(primary);

    const dialog = screen.getByRole('dialog', { name: 'inviteSheet.title' });
    expect(within(dialog).getByRole('textbox', { name: 'inviteSheet.linkLabel' })).toBeTruthy();
    expect(document.activeElement?.tagName).not.toBe('INPUT');
    expect(invite.onCopyLink).not.toHaveBeenCalled();
    expect(invite.onShare).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'inviteSheet.copy' }));
    expect(invite.onCopyLink).toHaveBeenCalledOnce();
    // The pinned primary keeps the tab-bar FAB hidden.
    expect(usePinnedPrimaryStore.getState().count).toBe(1);
});

test('DSH-017 #1180 the current step Invite people opens the InviteSheet on a phone', async () => {
    const user = userEvent.setup();
    renderStep();

    await user.click(screen.getByRole('button', { name: /getStarted\.steps\.invite\.title/ }));

    expect(screen.getByRole('dialog', { name: 'inviteSheet.title' })).toBeTruthy();
});

test('DSH-017 #1180 the group settings open from the Group settings row', async () => {
    const user = userEvent.setup();
    renderStep();

    expect(screen.queryByTestId('group-settings')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'getStarted.settings' }));

    const dialog = screen.getByRole('dialog', { name: 'getStarted.settings' });
    expect(within(dialog).getByTestId('group-settings').dataset.groupId).toBe(group.id);
    expect(enGroup.getStarted.settings).toBe('Group settings');
    expect(ruGroup.getStarted.settings).toBe('Настройки группы');
});

test('DSH-017 #1180 from lg the rail has Invite people with Copy invite link as the primary, nothing pinned', async () => {
    const user = userEvent.setup();
    render(<GroupNextStep group={toTestGroup(group)} onRefresh={onRefresh} isDesktop />);

    // The rail title is the guide's step 2 (RU "Пригласите людей"), not the old solo.invite.
    const rail = screen.getByRole('complementary', {
        name: 'dashboard:getStarted.steps.invite.title',
    });
    expect(ruDashboard.getStarted.steps.invite.title).toBe('Пригласите людей');
    const link = within(rail).getByRole('textbox', { name: 'inviteSheet.linkLabel' });
    expect(link.getAttribute('readonly')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'inviteSheet.shareLink' })).toBeNull();
    // On desktop the step is not a button: the rail is the way to invite.
    expect(screen.queryByRole('button', { name: /getStarted\.steps\.invite\.title/ })).toBeNull();
    expect(document.activeElement).toBe(document.body);

    await user.click(within(rail).getByRole('button', { name: 'inviteSheet.copyLink' }));
    expect(invite.onCopyLink).toHaveBeenCalledOnce();

    await user.click(within(rail).getByRole('button', { name: 'inviteSheet.showQr' }));
    expect(within(rail).getByTestId('qr-code')).toBeTruthy();
});

test('DSH-017 the next step keeps pull to refresh and the Retry line of a failed refetch', async () => {
    const user = userEvent.setup();
    const { container } = renderStep(true);

    // The pull indicator of PullToRefresh wraps the next step, as on the Expenses tab.
    expect(container.querySelector('[data-state="idle"]')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'refreshError.retry' }));

    expect(onRefresh).toHaveBeenCalledOnce();
});
