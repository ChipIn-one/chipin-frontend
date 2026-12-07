// DSH-026 (#1213): the groups whose invite link the user shared or copied on this device.
import { beforeEach, expect, test, vi } from 'vitest';

import { LS_KEY_INVITE_SHARED_GROUPS } from 'constants/localstorage';
import { clearLocalUserIdentity, saveLocalUser } from 'helpers/localStorage';

import { selectIsInviteShared, useInviteSharedStore } from './inviteSharedStore';

beforeEach(() => {
    useInviteSharedStore.getState().reset();
    localStorage.clear();
});

test('DSH-026 a group is not shared until it is marked; the mark is persisted as group ids only', () => {
    expect(selectIsInviteShared('group-1')(useInviteSharedStore.getState())).toBe(false);

    useInviteSharedStore.getState().markShared('group-1');
    useInviteSharedStore.getState().markShared('group-2');
    useInviteSharedStore.getState().markShared('group-1');

    expect(selectIsInviteShared('group-1')(useInviteSharedStore.getState())).toBe(true);
    expect(selectIsInviteShared('group-3')(useInviteSharedStore.getState())).toBe(false);
    expect(JSON.parse(localStorage.getItem(LS_KEY_INVITE_SHARED_GROUPS) ?? 'null')).toEqual([
        'group-2',
        'group-1',
    ]);
});

test('DSH-026 the mark survives a reload: a fresh store reads it back', async () => {
    localStorage.setItem(LS_KEY_INVITE_SHARED_GROUPS, JSON.stringify(['group-1', 7, '']));
    vi.resetModules();

    const { useInviteSharedStore: reloaded } = await import('./inviteSharedStore');

    expect(reloaded.getState().groupIds).toEqual(['group-1']);
});

test('DSH-026 an unreadable stored value reads as nothing shared', async () => {
    localStorage.setItem(LS_KEY_INVITE_SHARED_GROUPS, '{not json');
    vi.resetModules();

    const { useInviteSharedStore: reloaded } = await import('./inviteSharedStore');

    expect(reloaded.getState().groupIds).toEqual([]);
});

test('DSH-026 reset (sign-out, account switch) forgets every shared group and its storage', () => {
    useInviteSharedStore.getState().markShared('group-1');

    useInviteSharedStore.getState().reset();

    expect(useInviteSharedStore.getState().groupIds).toEqual([]);
    expect(localStorage.getItem(LS_KEY_INVITE_SHARED_GROUPS)).toBeNull();
});

test('DSH-026 keeps only the most recently shared 50 groups', () => {
    for (let index = 0; index < 55; index += 1) {
        useInviteSharedStore.getState().markShared(`group-${index}`);
    }

    const stored: unknown = JSON.parse(localStorage.getItem(LS_KEY_INVITE_SHARED_GROUPS) ?? '[]');
    expect(Array.isArray(stored) ? stored.length : 0).toBe(50);
    expect(Array.isArray(stored) ? stored[0] : null).toBe('group-5');
    expect(useInviteSharedStore.getState().groupIds).toEqual(stored);
});

const storedGroups = (): unknown =>
    JSON.parse(localStorage.getItem(LS_KEY_INVITE_SHARED_GROUPS) ?? 'null');

// Another tab writes the shared list; this tab gets no `storage` event for it until one is sent.
const writeFromAnotherTab = (groupIds: string[] | null): void => {
    if (groupIds === null) {
        localStorage.removeItem(LS_KEY_INVITE_SHARED_GROUPS);
    } else {
        localStorage.setItem(LS_KEY_INVITE_SHARED_GROUPS, JSON.stringify(groupIds));
    }
};

test("DSH-026 a mark keeps another tab's marks made since this tab read the list", () => {
    useInviteSharedStore.getState().markShared('group-1');
    writeFromAnotherTab(['group-1', 'group-2']);

    useInviteSharedStore.getState().markShared('group-3');

    expect(storedGroups()).toEqual(['group-1', 'group-2', 'group-3']);
    expect(useInviteSharedStore.getState().groupIds).toEqual(['group-1', 'group-2', 'group-3']);
});

test("DSH-026 another tab's mark and reset reach this tab through the storage event", () => {
    writeFromAnotherTab(['group-2']);
    window.dispatchEvent(new StorageEvent('storage', { key: LS_KEY_INVITE_SHARED_GROUPS }));

    expect(selectIsInviteShared('group-2')(useInviteSharedStore.getState())).toBe(true);

    writeFromAnotherTab(null);
    window.dispatchEvent(new StorageEvent('storage', { key: LS_KEY_INVITE_SHARED_GROUPS }));

    expect(useInviteSharedStore.getState().groupIds).toEqual([]);
});

test('DSH-026 a storage event of another key leaves the list as it is', () => {
    useInviteSharedStore.getState().markShared('group-1');
    writeFromAnotherTab(null);

    window.dispatchEvent(new StorageEvent('storage', { key: 'another-key' }));

    expect(useInviteSharedStore.getState().groupIds).toEqual(['group-1']);
});

test("DSH-026 a change of this tab's user reads the list again", () => {
    useInviteSharedStore.getState().markShared('group-1');
    // Another tab's sign-out removed the list; this tab missed its storage event.
    writeFromAnotherTab(null);

    saveLocalUser({ id: 'user-2', settings: { language: 'en', theme: 'light' } });

    expect(useInviteSharedStore.getState().groupIds).toEqual([]);

    writeFromAnotherTab(['group-2']);
    clearLocalUserIdentity();

    expect(useInviteSharedStore.getState().groupIds).toEqual(['group-2']);
});
