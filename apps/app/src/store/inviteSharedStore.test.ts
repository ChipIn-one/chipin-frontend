// #1213: the groups whose invite link the user shared or copied on this device.
import { beforeEach, expect, test, vi } from 'vitest';

import { LS_KEY_INVITE_SHARED_GROUPS } from 'constants/localstorage';

import { selectIsInviteShared, useInviteSharedStore } from './inviteSharedStore';

beforeEach(() => {
    useInviteSharedStore.getState().reset();
    localStorage.clear();
});

test('#1213 a group is not shared until it is marked; the mark is persisted as group ids only', () => {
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

test('#1213 the mark survives a reload: a fresh store reads it back', async () => {
    localStorage.setItem(LS_KEY_INVITE_SHARED_GROUPS, JSON.stringify(['group-1', 7, '']));
    vi.resetModules();

    const { useInviteSharedStore: reloaded } = await import('./inviteSharedStore');

    expect(reloaded.getState().groupIds).toEqual(['group-1']);
});

test('#1213 an unreadable stored value reads as nothing shared', async () => {
    localStorage.setItem(LS_KEY_INVITE_SHARED_GROUPS, '{not json');
    vi.resetModules();

    const { useInviteSharedStore: reloaded } = await import('./inviteSharedStore');

    expect(reloaded.getState().groupIds).toEqual([]);
});

test('#1213 reset (sign-out, account switch) forgets every shared group and its storage', () => {
    useInviteSharedStore.getState().markShared('group-1');

    useInviteSharedStore.getState().reset();

    expect(useInviteSharedStore.getState().groupIds).toEqual([]);
    expect(localStorage.getItem(LS_KEY_INVITE_SHARED_GROUPS)).toBeNull();
});

test('#1213 keeps only the most recently shared 50 groups', () => {
    for (let index = 0; index < 55; index += 1) {
        useInviteSharedStore.getState().markShared(`group-${index}`);
    }

    const stored: unknown = JSON.parse(localStorage.getItem(LS_KEY_INVITE_SHARED_GROUPS) ?? '[]');
    expect(Array.isArray(stored) ? stored.length : 0).toBe(50);
    expect(Array.isArray(stored) ? stored[0] : null).toBe('group-5');
    expect(useInviteSharedStore.getState().groupIds).toEqual(stored);
});
