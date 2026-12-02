// DSH-017 (#1069, board 3 a): the next step of a group with one member.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import enGroup from 'i18n/locales/en/group.json';
import ruGroup from 'i18n/locales/ru/group.json';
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
});

test('DSH-017 shows the decorative scene, the eyebrow, the title, the reason and the note', () => {
    renderStep();

    const scene = screen.getByTestId('empty-group-scene');
    expect(scene.getAttribute('aria-hidden')).toBe('true');
    expect(scene.getAttribute('focusable')).toBe('false');
    expect(scene.getAttribute('width')).toBe('280');
    expect(scene.getAttribute('height')).toBe('210');
    // #1059: the shipped illus-cast-invite.svg, inline with its art tokens.
    expect(scene.getAttribute('viewBox')).toBe('0 0 240 180');
    expect(scene.innerHTML).toContain('var(--cp-illus-line)');
    expect(screen.getByText('solo.eyebrow')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'solo.title' })).toBeTruthy();
    expect(screen.getByText('solo.description')).toBeTruthy();
    expect(screen.getByText('solo.note')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'solo.title' })).toBeTruthy();
});

test('DSH-017 DSH-025 one primary Invite people opens the InviteSheet, not the share at once', async () => {
    const user = userEvent.setup();
    renderStep();

    const primary = screen.getByRole('button', { name: 'solo.invite' });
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
});

test('DSH-017 the settings disclosure has its own action label, not the Settings tab name', () => {
    renderStep();

    // #1160: the disclosure says what it does; the Settings tab keeps page.tabs.settings.
    const toggle = screen.getByRole('button', { name: 'solo.editOrLeave' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'page.tabs.settings' })).toBeNull();
    expect(enGroup.solo.editOrLeave).toBe('Edit or leave group');
    expect(enGroup.solo.editOrLeave).not.toBe(enGroup.page.tabs.settings);
    expect(enGroup.page.tabs.settings).toBe('Settings');
    expect(ruGroup.solo.editOrLeave).toBe('Изменить или покинуть группу');
    expect(ruGroup.solo.editOrLeave).not.toBe(ruGroup.page.tabs.settings);
});

test('DSH-017 the group settings stay reachable through the Edit or leave group disclosure', async () => {
    const user = userEvent.setup();
    renderStep();

    const toggle = screen.getByRole('button', { name: 'solo.editOrLeave' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('group-settings')).toBeNull();

    await user.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const settings = screen.getByTestId('group-settings');
    expect(settings.dataset.groupId).toBe(group.id);
    expect(toggle.getAttribute('aria-controls')).toBe(settings.parentElement?.id);

    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('group-settings')).toBeNull();
});

test('DSH-017 the next step keeps pull to refresh and the Retry line of a failed refetch', async () => {
    const user = userEvent.setup();
    const { container } = renderStep(true);

    // The pull indicator of PullToRefresh wraps the next step, as on the Expenses tab.
    expect(container.querySelector('[data-state="idle"]')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'refreshError.retry' }));

    expect(onRefresh).toHaveBeenCalledOnce();
});
