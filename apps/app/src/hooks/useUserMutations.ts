// The users mutations for the UI (spec 03 §6 row 3). Like the queries (`useSelfUser`), they run
// only while signed in on the user's persisted client: never signed out, never on the anonymous
// client of a first sign-in. Offline they are refused before `mutate` (spec 03 §2.9: settings,
// the avatar and removing a friend need the network), so nothing waits paused for a reconnect.
import { useCallback } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import i18n from 'i18next';

import { DAY, SECOND } from 'constants/time';
import {
    type AcceptedFriend,
    acceptFriendInviteMutationOptions,
    removeKnownUserMutationOptions,
    type SelfUser,
    updateSelfMutationOptions,
    type UpdateSelfParams,
    uploadAvatarMutationOptions,
    type UploadAvatarParams,
    usersKeys,
    type UserWriteRefusal,
    UserWriteRefusedError,
} from 'entities/users';
import { getAuthSessionVersion, isAuthSessionCurrent } from 'helpers/authSession';
import { normalizeApiError } from 'helpers/errors';
import { getUnixTimestampInSec } from 'helpers/time';
import { toast, type ToastId } from 'helpers/toast';
import { ApiError } from 'shared/lib/apiError';
import { isNetworkUsable } from 'shared/offline/network';
import { isUserCacheClient } from 'shared/offline/userCaches';
import { AUTH_STATUS } from 'store/authConstants';
import { useAuthStore } from 'store/authStore';

/** Signed in on the user's persisted client: the only place user and group writes run. */
export const useIsUserWriteEnabled = (): boolean => {
    const isSignedIn = useAuthStore(state => state.status === AUTH_STATUS.AUTHENTICATED);
    const isUserClient = isUserCacheClient(useQueryClient());

    return isSignedIn && isUserClient;
};

const refuse = (reason: UserWriteRefusal): Promise<never> =>
    Promise.reject(new UserWriteRefusedError(reason));

/**
 * What a refused write shows, for the user and the group writes alike: offline says so; an ended
 * session (signed out, the anonymous client) shows nothing.
 */
export const toastWriteRefusal = (reason: UserWriteRefusal): void => {
    if (reason === 'offline') {
        toast.error(i18n.t('errors:network.offline'));
    }
};

// Spec 03 §2.9: `<OnlineOnly>` / `useRequiresOnline()` disable the controls offline, whether
// offline writes are on or off (03-16a part C, KB NET-006, #866). For a control used as the network
// went, an offline write is refused here with a toast.
const refuseOffline = (): Promise<never> => {
    toastWriteRefusal('offline');
    return refuse('offline');
};

// Refused before `mutate`: signed out or on the anonymous client (no toast), or offline.
const refusalBeforeMutate = (isEnabled: boolean): Promise<never> | null => {
    if (!isEnabled) {
        return refuse('session');
    }
    return isNetworkUsable() ? null : refuseOffline();
};

interface FailureRetry {
    onRetry?: (() => void) | undefined;
    /** The toast's fixed id, so the caller can dismiss it when a newer save starts. */
    toastId?: ToastId | undefined;
    /**
     * True once a newer save has replaced this one: its failure shows no toast then. A queued
     * newer save cannot dismiss a toast that does not exist yet (#470 R2).
     */
    isStale?: (() => boolean) | undefined;
}

const toastFailure = (message: string, { onRetry, toastId }: FailureRetry): void => {
    if (!onRetry && toastId === undefined) {
        toast.error(message);
        return;
    }
    toast.error(message, {
        ...(toastId !== undefined && { id: toastId }),
        ...(onRetry && {
            action: { label: i18n.t('toasts:common.retry'), onClick: onRetry },
        }),
    });
};

// Retry only helps when the request may pass next time: a network failure (no response), a 5xx, a
// 408 timeout or a 429 rate limit. Any other 4xx (a validation or permission error) would fail the
// same way again.
const isRetryable = (error: unknown): boolean =>
    !(error instanceof ApiError) ||
    error.status >= 500 ||
    error.status === 408 ||
    error.status === 429;

// A failure of a write made in `sessionVersion`: nothing is shown once that session has ended (a
// sign-out or an account switch is not this write's error). A backend error has its translated
// message; anything else (network, timeout, an invalid path segment) the generic one, or with
// `onRetry` (#470: a setting saved on tap) "Couldn't save". `onRetry` adds a Retry action only to a
// network failure, a 5xx, a 408 or a 429. A failure that `isStale` marks as replaced shows nothing.
const toastError =
    (sessionVersion: number, retry: FailureRetry = {}) =>
    (error: unknown): Promise<never> => {
        if (isAuthSessionCurrent(sessionVersion) && !retry.isStale?.()) {
            const failure = isRetryable(error)
                ? { onRetry: retry.onRetry, toastId: retry.toastId }
                : { toastId: retry.toastId };

            if (error instanceof UserWriteRefusedError) {
                toastWriteRefusal(error.reason);
            } else if (error instanceof ApiError) {
                toastFailure(normalizeApiError(error).message, failure);
            } else {
                toastFailure(
                    i18n.t(
                        retry.onRetry ? 'toasts:common.saveFailed' : 'toasts:common.requestFailed',
                    ),
                    failure,
                );
            }
        }
        return Promise.reject(error);
    };

interface UpdateSelfOptions {
    /**
     * Adds Retry to the failure toast of a network failure, a 5xx, a 408 or a 429 (not to another
     * 4xx, an offline or a session refusal).
     */
    onRetry?: () => void;
    /** A fixed id for the failure toast (see `FailureRetry.toastId`). */
    toastId?: ToastId;
    /** Checked when the write fails: true skips the failure toast (see `FailureRetry.isStale`). */
    isStale?: () => boolean;
}

/** `updateSelf` never rejects: a failure is a toast and the change is rolled back. */
export const useUpdateSelf = () => {
    const isEnabled = useIsUserWriteEnabled();
    const { mutateAsync, isPending } = useMutation(updateSelfMutationOptions());
    const updateSelf = useCallback(
        (changes: UpdateSelfParams, options?: UpdateSelfOptions): Promise<void> => {
            const sessionVersion = getAuthSessionVersion();
            const write =
                refusalBeforeMutate(isEnabled) ??
                mutateAsync({ changes, sessionVersion }).catch(toastError(sessionVersion, options));

            return write.then(
                () => undefined,
                () => undefined,
            );
        },
        [isEnabled, mutateAsync],
    );

    return { updateSelf, isPending };
};

/**
 * KB USR-114 (first-run step 1): one settings update whose failure the caller shows in place with
 * Retry. Resolves when the server confirmed it; rejects on a failure or a refusal (signed out,
 * offline), with no toast. The optimistic change is rolled back on a failure, as in `useUpdateSelf`.
 */
export const useUpdateSelfSettings = () => {
    const isEnabled = useIsUserWriteEnabled();
    const { mutateAsync, isPending } = useMutation(updateSelfMutationOptions());
    const updateSettings = useCallback(
        (settings: NonNullable<UpdateSelfParams['settings']>): Promise<void> => {
            if (!isEnabled) {
                return refuse('session');
            }
            if (!isNetworkUsable()) {
                return refuse('offline');
            }
            return mutateAsync({
                changes: { settings },
                sessionVersion: getAuthSessionVersion(),
            }).then(() => undefined);
        },
        [isEnabled, mutateAsync],
    );

    return { updateSettings, isPending };
};

/** Rejects on a failure (after a toast), so the caller keeps its draft. */
export const useUploadAvatar = () => {
    const isEnabled = useIsUserWriteEnabled();
    const { mutateAsync, isPending } = useMutation(uploadAvatarMutationOptions());
    const uploadAvatar = useCallback(
        (params: UploadAvatarParams): Promise<SelfUser> => {
            const sessionVersion = getAuthSessionVersion();

            return (
                refusalBeforeMutate(isEnabled) ??
                mutateAsync({ ...params, sessionVersion }).catch(toastError(sessionVersion))
            );
        },
        [isEnabled, mutateAsync],
    );

    return { uploadAvatar, isPending };
};

/** Rejects on a failure (after a toast); settles once the friends list has reloaded. */
export const useRemoveKnownUser = () => {
    const isEnabled = useIsUserWriteEnabled();
    const { mutateAsync, isPending } = useMutation(removeKnownUserMutationOptions());
    const removeKnownUser = useCallback(
        (userId: string): Promise<void> => {
            const sessionVersion = getAuthSessionVersion();

            return (
                refusalBeforeMutate(isEnabled) ??
                mutateAsync({ userId }).catch(toastError(sessionVersion))
            );
        },
        [isEnabled, mutateAsync],
    );

    return { removeKnownUser, isPending };
};

/** Rejects on a failure: the invite page shows the error itself. */
export const useAcceptFriendInvite = () => {
    const isEnabled = useIsUserWriteEnabled();
    const { mutateAsync } = useMutation(acceptFriendInviteMutationOptions());

    return useCallback(
        (inviteToken: string): Promise<AcceptedFriend> =>
            isEnabled && isNetworkUsable()
                ? mutateAsync({ inviteToken })
                : refuse(isEnabled ? 'offline' : 'session'),
        [isEnabled, mutateAsync],
    );
};

/** Dev menu only: the shown subscription runs one day longer (in the cache, not on the server). */
export const useExtendSubscriptionByDay = () => {
    const client = useQueryClient();
    const isEnabled = useIsUserWriteEnabled();

    return useCallback(() => {
        if (!isEnabled) {
            return;
        }
        void client.cancelQueries({ queryKey: usersKeys.self() }).then(() => {
            client.setQueryData<SelfUser>(usersKeys.self(), user =>
                user
                    ? {
                          ...user,
                          subscriptionUntil:
                              (user.subscriptionUntil ?? getUnixTimestampInSec()) + DAY / SECOND,
                      }
                    : user,
            );
        });
    }, [client, isEnabled]);
};
