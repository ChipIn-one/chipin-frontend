// #1289 (Q6 A): the "someone joined" banner of board o1180 f can be closed, and the close is
// remembered per group on this device; the pinned primary uses a plain plus.
import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { LS_KEY_JOINED_BANNER_DISMISSED } from 'constants/localstorage';
import { i18n } from 'i18n';
import { useJoinedBannerStore } from 'store/joinedBannerStore';
import { groupUser, testGroup } from 'test/groupFixtures';

import { GroupFirstExpense, GroupFirstExpenseBar } from './GroupFirstExpense';

vi.mock('store/pinnedPrimaryStore', () => ({ usePinnedPrimary: () => undefined }));

const GROUP_A = testGroup('group-a', { name: 'Lisbon trip' });
const GROUP_B = testGroup('group-b', { name: 'Flat' });
const SAM = groupUser('sam', 'Sam');

const joinedTitle = (groupName: string) =>
    i18n.t('group:getStarted.joinedTitle', { name: 'Sam', groupName });
const closeButton = () => screen.queryByRole('button', { name: i18n.t('common:buttons.close') });

const renderBlock = (group = GROUP_A) =>
    render(
        <Theme>
            <GroupFirstExpense group={group} joinedMember={SAM} canAddExpense />
        </Theme>,
    );

beforeEach(async () => {
    useJoinedBannerStore.getState().reset();
    localStorage.clear();
    await i18n.changeLanguage('en');
});

test('#1289 the joined banner has a Close button; closing it hides the banner and keeps the guide', async () => {
    const user = userEvent.setup();

    renderBlock();

    expect(screen.getByText(joinedTitle('Lisbon trip'))).toBeTruthy();
    const close = closeButton();
    expect(close).not.toBeNull();

    await user.click(close as HTMLElement);

    expect(screen.queryByText(joinedTitle('Lisbon trip'))).toBeNull();
    expect(closeButton()).toBeNull();
    expect(screen.getByTestId('group-first-expense')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(LS_KEY_JOINED_BANNER_DISMISSED) ?? 'null')).toEqual([
        'group-a',
    ]);
});

test('#1289 the close is remembered for that group only, across a remount', async () => {
    const user = userEvent.setup();

    const first = renderBlock();
    await user.click(closeButton() as HTMLElement);
    first.unmount();

    // The same group again (a reload reads the store from storage): the banner stays closed.
    const again = renderBlock();
    expect(screen.queryByText(joinedTitle('Lisbon trip'))).toBeNull();
    again.unmount();

    // Another group keeps its banner.
    renderBlock(GROUP_B);
    expect(screen.getByText(joinedTitle('Flat'))).toBeTruthy();
    expect(closeButton()).not.toBeNull();
});

test('#1289 a stored close survives a reload of the store', async () => {
    localStorage.setItem(LS_KEY_JOINED_BANNER_DISMISSED, JSON.stringify(['group-a', 7, '']));
    vi.resetModules();

    const { useJoinedBannerStore: reloaded } = await import('store/joinedBannerStore');

    expect(reloaded.getState().groupIds).toEqual(['group-a']);
});

test('#1289 reset (sign-out, account switch) forgets the closed banners and their storage', () => {
    useJoinedBannerStore.getState().dismiss('group-a');

    useJoinedBannerStore.getState().reset();

    expect(useJoinedBannerStore.getState().groupIds).toEqual([]);
    expect(localStorage.getItem(LS_KEY_JOINED_BANNER_DISMISSED)).toBeNull();
});

test('#1289 Add the first expense uses a plain plus, not a circled one', () => {
    render(
        <Theme>
            <GroupFirstExpenseBar />
        </Theme>,
    );

    const button = screen.getByRole('button', { name: i18n.t('group:getStarted.addFirst') });
    const icon = button.querySelector('svg');
    expect(icon?.classList.contains('lucide-plus')).toBe(true);
    expect(icon?.querySelector('circle')).toBeNull();
});
