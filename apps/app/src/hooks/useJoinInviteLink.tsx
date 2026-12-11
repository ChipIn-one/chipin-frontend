import { useCallback, useEffect } from 'react';
import i18n from 'i18next';
import { useNavigate, useParams } from 'react-router-dom';

import { ROUTES } from 'constants/routes';
import { type GroupInvitePreview, useGroupInvitePreviewQuery } from 'entities/groups';
import { getApiErrorStatus, resolveApiErrorMessageFromError } from 'helpers/errors';
import { isInviteToken } from 'helpers/inviteToken';

import { useJoinGroup } from './useGroupMutations';
import { type InviteConfirmationState, useInviteConfirmation } from './useInviteConfirmation';
import { useIsUserWriteEnabled } from './useUserMutations';

/** The JoinScreen state (#1289): the join confirmation and the group behind the link. */
export interface JoinInviteLinkState extends InviteConfirmationState {
    /** The group as the preview shows it; undefined until it loads (or when it cannot). */
    preview: GroupInvitePreview | undefined;
    /** The preview is loading: the screen shows its skeleton and Join waits. */
    isPreviewLoading: boolean;
}

const ignoreConfirm = (): void => undefined;

// A 400 (malformed token) or 404 (unknown token, deleted group) preview: the link is not valid.
const INVALID_LINK_STATUSES: ReadonlySet<number> = new Set([400, 404]);

export const useJoinInviteLink = (): JoinInviteLinkState => {
    const navigate = useNavigate();
    const joinGroup = useJoinGroup();
    const isAcceptEnabled = useIsUserWriteEnabled();
    const { inviteToken } = useParams<{ inviteToken: string }>();
    const validToken = isInviteToken(inviteToken) ? inviteToken : undefined;

    const onAccept = useCallback((token: string) => joinGroup(token), [joinGroup]);
    const onAccepted = useCallback(
        ({ id }: { id: string }) => {
            void navigate(`${ROUTES.GROUP}/${id}`, { replace: true });
        },
        [navigate],
    );

    const confirmation = useInviteConfirmation({
        inviteToken,
        errorFallbackMessage: i18n.t('toasts:group.inviteJoinError'),
        isAcceptEnabled,
        sessionLoadErrorMessage: i18n.t('group:join.sessionLoadError'),
        onAccept,
        onAccepted,
    });

    // The preview needs the signed-in client (GRP-030): before it, nothing is sent.
    const previewQuery = useGroupInvitePreviewQuery(validToken, { enabled: isAcceptEnabled });
    const preview = previewQuery.data;
    const alreadyMemberGroupId = preview?.isAlreadyMember ? preview.groupId : undefined;

    // #1289: a person who is already in the group gets the group, not a second join.
    useEffect(() => {
        if (alreadyMemberGroupId !== undefined) {
            void navigate(`${ROUTES.GROUP}/${alreadyMemberGroupId}`, { replace: true });
        }
    }, [alreadyMemberGroupId, navigate]);

    const { refetch } = previewQuery;
    const retryPreview = useCallback(() => {
        void refetch();
    }, [refetch]);

    // Not ready to read yet (session restore, a failed first-sign-in load) or the link is
    // malformed: the confirmation state as it is, the preview still loading.
    if (confirmation.status === 'invalid' || !isAcceptEnabled) {
        return {
            ...confirmation,
            preview: undefined,
            isPreviewLoading: confirmation.status !== 'invalid',
        };
    }

    if (previewQuery.isError && preview === undefined) {
        const status = getApiErrorStatus(previewQuery.error);

        if (status !== undefined && INVALID_LINK_STATUSES.has(status)) {
            return {
                ...confirmation,
                status: 'invalid',
                preview: undefined,
                isPreviewLoading: false,
            };
        }
        // A failed read (offline, 5xx, 429): an inline error whose Retry reads the preview again.
        return {
            status: previewQuery.isFetching ? 'waiting' : 'error',
            errorMessage: resolveApiErrorMessageFromError(
                previewQuery.error,
                i18n.t('group:join.previewError'),
            ),
            confirm: retryPreview,
            cancel: confirmation.cancel,
            preview: undefined,
            isPreviewLoading: false,
        };
    }

    // Loading, or opening the group of a member: Join waits, and a confirm (Enter on the busy
    // button) sends nothing, as in `useInviteConfirmation`'s own `waiting`.
    if (preview === undefined || alreadyMemberGroupId !== undefined) {
        return {
            ...confirmation,
            status: 'waiting',
            confirm: ignoreConfirm,
            preview,
            isPreviewLoading: preview === undefined,
        };
    }

    return { ...confirmation, preview, isPreviewLoading: false };
};
