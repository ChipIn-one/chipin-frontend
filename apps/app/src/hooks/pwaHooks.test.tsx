import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { SECOND } from 'constants/time';
import type { Group } from 'entities/groups';
import { toast } from 'helpers/toast';
import { useInviteSharedStore } from 'store/inviteSharedStore';
import { usePwaStore } from 'store/pwaStore';

import { useCheckPwa, useFriendInvite, useGroupInvite } from './pwaHooks';

const hookMocks = vi.hoisted(() => ({
    copyTextToClipboard: vi.fn((): Promise<'copied' | 'unsupported'> => Promise.resolve('copied')),
    detectNativeShare: vi.fn(() => false),
    shareInvite: vi.fn((): Promise<'shared' | 'copied' | 'cancelled' | 'unsupported'> =>
        Promise.resolve('shared'),
    ),
}));

vi.mock('helpers/clipboard', () => ({
    copyTextToClipboard: hookMocks.copyTextToClipboard,
}));

vi.mock('helpers/share', () => ({
    detectNativeShare: hookMocks.detectNativeShare,
    shareInvite: hookMocks.shareInvite,
}));

vi.mock('i18next', () => ({
    default: {
        t: (key: string) => key,
    },
}));

vi.mock('helpers/toast', () => ({
    toast: {
        dismiss: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
        warning: vi.fn(),
    },
}));

vi.mock('store/pwaStore', () => ({
    usePwaStore: vi.fn(),
}));

const group: Group = {
    id: 'group-id',
    name: 'Trip',
    inviteToken: 'invite-token',
    description: null,
    creator: {
        id: 'owner-id',
        email: 'owner@example.com',
        displayName: 'Owner',
        createdAt: 1,
        updatedAt: 1,
    },
    members: [],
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
};

beforeEach(() => {
    vi.clearAllMocks();
    hookMocks.copyTextToClipboard.mockResolvedValue('copied');
    useInviteSharedStore.getState().reset();
});

test('DSH-025 a failed copy exposes the copy error text; the next successful copy clears it', () => {
    hookMocks.copyTextToClipboard.mockResolvedValueOnce('unsupported');
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onCopyLink()))
        .then(() => {
            expect(result.current.copyError).toBe('toasts:group.inviteLinkCopyError');
            expect(result.current.isCopied).toBe(false);

            return Promise.resolve(act(() => result.current.onCopyLink()));
        })
        .then(() => {
            expect(result.current.copyError).toBeNull();
            expect(result.current.isCopied).toBe(true);
        });
});

test('a completed native share leaves no copy feedback or error', () => {
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onShare())).then(() => {
        expect(hookMocks.shareInvite).toHaveBeenCalledOnce();
        expect(result.current.isCopied).toBe(false);
        expect(result.current.copyError).toBeNull();
    });
});

test('uses the configured group share copy', () => {
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onShare())).then(() => {
        expect(hookMocks.shareInvite).toHaveBeenCalledWith({
            url: expect.stringContaining(group.inviteToken),
            title: 'group:qr.shareTitle',
            text: 'group:qr.shareText',
        });
        expect(result.current.qr).toEqual({ caption: 'group:inviteSheet.qrCaption' });
        expect(result.current.shareContent).toEqual({
            title: 'group:qr.shareTitle',
            text: 'group:qr.shareText',
        });
    });
});

test('shows copied feedback when native sharing falls back to clipboard', () => {
    hookMocks.shareInvite.mockResolvedValueOnce('copied');
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onShare())).then(() => {
        expect(result.current.isCopied).toBe(true);
        expect(vi.mocked(toast.success)).toHaveBeenCalledWith('toasts:group.inviteLinkCopied');
    });
});

test('shows copied feedback after a successful invite link copy', () => {
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onCopyLink())).then(() => {
        expect(hookMocks.copyTextToClipboard).toHaveBeenCalledWith(
            expect.stringContaining(group.inviteToken),
        );
        expect(result.current.isCopied).toBe(true);
        expect(vi.mocked(toast.success)).toHaveBeenCalledWith('toasts:group.inviteLinkCopied');
        expect(vi.mocked(toast.error)).not.toHaveBeenCalled();
    });
});

test('shows an error and keeps copied feedback off when invite link copy fails', () => {
    hookMocks.copyTextToClipboard.mockResolvedValueOnce('unsupported');
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onCopyLink())).then(() => {
        expect(result.current.isCopied).toBe(false);
        expect(vi.mocked(toast.error)).toHaveBeenCalledWith('toasts:group.inviteLinkCopyError', {
            duration: 10 * SECOND,
            action: { label: 'toasts:common.copyLinkAction', onClick: expect.any(Function) },
        });
        expect(vi.mocked(toast.success)).not.toHaveBeenCalled();
    });
});

interface ToastAction {
    label: unknown;
    onClick: () => void;
}

const isToastAction = (value: unknown): value is ToastAction =>
    typeof value === 'object' &&
    value !== null &&
    'label' in value &&
    'onClick' in value &&
    typeof value.onClick === 'function';

const readCopyRetryAction = (): ToastAction => {
    const action = vi.mocked(toast.error).mock.calls[0]?.[1]?.action;

    if (!isToastAction(action)) {
        throw new Error('The copy error toast has no action');
    }

    return action;
};

test('DSH-015 offers a Copy link action when the share sheet fails and the copy fallback fails', () => {
    hookMocks.shareInvite.mockResolvedValueOnce('unsupported');
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onShare())).then(() => {
        expect(vi.mocked(toast.error)).toHaveBeenCalledWith('toasts:group.inviteLinkCopyError', {
            duration: 10 * SECOND,
            action: { label: 'toasts:common.copyLinkAction', onClick: expect.any(Function) },
        });
        expect(result.current.isCopied).toBe(false);
    });
});

test('DSH-015 copies the invite link again from the toast action and shows copied feedback', () => {
    hookMocks.copyTextToClipboard.mockResolvedValueOnce('unsupported');
    const { result } = renderHook(() => useFriendInvite('friend-invite-token'));

    return Promise.resolve(act(() => result.current.onCopyLink()))
        .then(() => {
            const action = readCopyRetryAction();
            expect(action.label).toBe('toasts:common.copyLinkAction');

            return act(() => {
                action.onClick();
                // The retry copies inside the click, before any await.
                expect(hookMocks.copyTextToClipboard).toHaveBeenCalledTimes(2);

                return Promise.resolve();
            });
        })
        .then(() => {
            expect(hookMocks.copyTextToClipboard).toHaveBeenLastCalledWith(
                expect.stringContaining('/join/friend/friend-invite-token'),
            );
            expect(vi.mocked(toast.success)).toHaveBeenCalledWith('toasts:friend.inviteLinkCopied');
            expect(result.current.isCopied).toBe(true);
        });
});

test('DSH-015 shows the copy error without an action when the toast action copy fails again', () => {
    hookMocks.shareInvite.mockResolvedValueOnce('unsupported');
    hookMocks.copyTextToClipboard.mockResolvedValueOnce('unsupported');
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onShare()))
        .then(() =>
            act(() => {
                readCopyRetryAction().onClick();

                return Promise.resolve();
            }),
        )
        .then(() => {
            expect(vi.mocked(toast.error)).toHaveBeenCalledTimes(2);
            expect(vi.mocked(toast.error)).toHaveBeenLastCalledWith(
                'toasts:group.inviteLinkCopyError',
            );
            expect(vi.mocked(toast.success)).not.toHaveBeenCalled();
            expect(result.current.isCopied).toBe(false);
        });
});

test('DSH-015 shows the copied toast when the toast action copies after the invite surface unmounted', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    hookMocks.copyTextToClipboard.mockResolvedValueOnce('unsupported');
    const { result, unmount } = renderHook(() => useFriendInvite('friend-invite-token'));

    return Promise.resolve(act(() => result.current.onCopyLink()))
        .then(() => {
            const action = readCopyRetryAction();
            unmount();
            action.onClick();
            expect(hookMocks.copyTextToClipboard).toHaveBeenCalledTimes(2);

            return Promise.resolve();
        })
        .then(() => {
            const consoleErrorCalls = [...consoleError.mock.calls];
            consoleError.mockRestore();

            expect(vi.mocked(toast.success)).toHaveBeenCalledWith('toasts:friend.inviteLinkCopied');
            expect(consoleErrorCalls).toEqual([]);
        });
});

const isGroupMarkedShared = (): boolean =>
    useInviteSharedStore.getState().groupIds.includes(group.id);

test.each(['shared', 'copied'] as const)(
    'DSH-026 a share that ends %s marks the group invite link shared',
    shareResult => {
        hookMocks.shareInvite.mockResolvedValueOnce(shareResult);
        const { result } = renderHook(() => useGroupInvite(group));

        return Promise.resolve(act(() => result.current.onShare())).then(() => {
            expect(isGroupMarkedShared()).toBe(true);
        });
    },
);

test.each(['cancelled', 'unsupported'] as const)(
    'DSH-026 a share that ends %s does not mark the group invite link shared',
    shareResult => {
        hookMocks.shareInvite.mockResolvedValueOnce(shareResult);
        const { result } = renderHook(() => useGroupInvite(group));

        return Promise.resolve(act(() => result.current.onShare())).then(() => {
            expect(isGroupMarkedShared()).toBe(false);
        });
    },
);

test('DSH-026 a successful copy marks the group invite link shared, a failed one does not', () => {
    hookMocks.copyTextToClipboard.mockResolvedValueOnce('unsupported');
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onCopyLink()))
        .then(() => {
            expect(isGroupMarkedShared()).toBe(false);

            return Promise.resolve(act(() => result.current.onCopyLink()));
        })
        .then(() => {
            expect(isGroupMarkedShared()).toBe(true);
        });
});

test('DSH-026 the copy retry from the toast marks the group invite link shared only when it copies', () => {
    hookMocks.copyTextToClipboard.mockResolvedValueOnce('unsupported');
    const { result } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onCopyLink()))
        .then(() => {
            expect(isGroupMarkedShared()).toBe(false);
            hookMocks.copyTextToClipboard.mockResolvedValueOnce('unsupported');

            return act(() => {
                readCopyRetryAction().onClick();

                return Promise.resolve();
            });
        })
        .then(() => {
            expect(isGroupMarkedShared()).toBe(false);

            return act(() => {
                readCopyRetryAction().onClick();

                return Promise.resolve();
            });
        })
        .then(() => {
            expect(isGroupMarkedShared()).toBe(true);
        });
});

test('DSH-026 a share that completes after the invite surface unmounted still marks the link shared', () => {
    let resolveShare: (value: 'shared') => void = () => undefined;
    hookMocks.shareInvite.mockReturnValueOnce(
        new Promise(resolve => {
            resolveShare = resolve;
        }),
    );
    const { result, unmount } = renderHook(() => useGroupInvite(group));

    const sharing = result.current.onShare();
    unmount();
    resolveShare('shared');

    return sharing.then(() => {
        expect(isGroupMarkedShared()).toBe(true);
    });
});

test('DSH-026 opening Share via email marks the group invite link shared; a friend invite marks no group', () => {
    const { result } = renderHook(() => useFriendInvite('friend-invite-token'));
    act(() => {
        result.current.onEmailShare();
    });
    expect(useInviteSharedStore.getState().groupIds).toEqual([]);

    const { result: groupResult } = renderHook(() => useGroupInvite(group));
    act(() => {
        groupResult.current.onEmailShare();
    });
    expect(isGroupMarkedShared()).toBe(true);
});

test('DSH-026 a friend invite share or copy marks no group', () => {
    const { result } = renderHook(() => useFriendInvite('friend-invite-token'));

    return Promise.resolve(act(() => result.current.onShare()))
        .then(() => Promise.resolve(act(() => result.current.onCopyLink())))
        .then(() => {
            expect(useInviteSharedStore.getState().groupIds).toEqual([]);
        });
});

test('uses friend-specific share and QR copy', () => {
    const { result } = renderHook(() => useFriendInvite('friend-invite-token'));

    return Promise.resolve(act(() => result.current.onShare())).then(() => {
        expect(hookMocks.shareInvite).toHaveBeenCalledWith({
            url: expect.stringContaining('/join/friend/friend-invite-token'),
            title: 'friends:invite.shareTitle',
            text: 'friends:invite.shareText',
        });
        expect(result.current.qr).toEqual({ caption: 'friends:invite.qrCaption' });
        expect(result.current.shareContent).toEqual({
            title: 'friends:invite.shareTitle',
            text: 'friends:invite.shareText',
        });
    });
});

test('builds and copies the personal friend invite link', () => {
    const { result } = renderHook(() => useFriendInvite('friend-invite-token'));

    return Promise.resolve(act(() => result.current.onCopyLink())).then(() => {
        expect(hookMocks.copyTextToClipboard).toHaveBeenCalledWith(
            expect.stringContaining('/join/friend/friend-invite-token'),
        );
        expect(vi.mocked(toast.success)).toHaveBeenCalledWith('toasts:friend.inviteLinkCopied');
    });
});

test('clears the pending copy feedback timer on unmount', () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const { result, unmount } = renderHook(() => useGroupInvite(group));

    return Promise.resolve(act(() => result.current.onCopyLink())).then(() => {
        expect(result.current.isCopied).toBe(true);
        expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), SECOND * 2);

        const clearedBeforeUnmount = clearTimeoutSpy.mock.calls.length;
        unmount();

        expect(clearTimeoutSpy).toHaveBeenCalledTimes(clearedBeforeUnmount + 1);
    });
});

// `useCheckPwa` stores the install prompt and records `appinstalled` on every host.
const pwaStoreActions = {
    setIsPwaInstalled: vi.fn(),
    setPwaInstallPrompt: vi.fn(),
};
const pwaStoreState: Parameters<Parameters<typeof usePwaStore>[0]>[0] = {
    isPwaInstalled: false,
    pwaInstallPrompt: null,
    isSwUpdateAvailable: false,
    setIsSwUpdateAvailable: vi.fn(),
    callPWAInstall: vi.fn(() => Promise.resolve('unavailable' as const)),
    ...pwaStoreActions,
};

const renderCheckPwaOn = (hostname: string) => {
    vi.stubGlobal('location', { ...window.location, hostname });
    vi.mocked(usePwaStore).mockImplementation(selector => selector(pwaStoreState));
    return renderHook(() => useCheckPwa());
};

const fireBeforeInstallPrompt = () => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.dispatchEvent(event);
    return event;
};

afterEach(() => {
    vi.unstubAllGlobals();
});

test.each(['app.chipin.one', 'app-dev.chipin.one', 'chipin-git-x.vercel.app', 'localhost'])(
    'on %s stores the install prompt',
    hostname => {
        const { unmount } = renderCheckPwaOn(hostname);

        const event = fireBeforeInstallPrompt();

        expect(pwaStoreActions.setPwaInstallPrompt).toHaveBeenCalledExactlyOnceWith(event);
        expect(event.defaultPrevented).toBe(true);
        unmount();
        fireBeforeInstallPrompt();
        expect(pwaStoreActions.setPwaInstallPrompt).toHaveBeenCalledOnce();
    },
);

test.each(['app.chipin.one', 'localhost'])('on %s records appinstalled', hostname => {
    const { unmount } = renderCheckPwaOn(hostname);

    window.dispatchEvent(new Event('appinstalled'));

    expect(pwaStoreActions.setIsPwaInstalled).toHaveBeenCalledExactlyOnceWith(true);
    expect(pwaStoreActions.setPwaInstallPrompt).toHaveBeenCalledExactlyOnceWith(null);
    unmount();
});
