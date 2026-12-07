import { useEffect, useRef, useState } from 'react';
import i18n from 'i18next';
import { useShallow } from 'zustand/react/shallow';

import { SECOND } from 'constants/time';
import type { Group } from 'entities/groups';
import { copyTextToClipboard } from 'helpers/clipboard';
import { detectNativeShare, type InviteShareContent, shareInvite } from 'helpers/share';
import { toast } from 'helpers/toast';
import { buildFriendInviteLink, buildGroupInviteLink } from 'helpers/url';
import { useInviteSharedStore } from 'store/inviteSharedStore';
import { usePwaStore } from 'store/pwaStore';

// Copy -> Copied for 2 s (#1036 InviteSheet).
const INVITE_FEEDBACK_DELAY_MS = 2 * SECOND;
// The Copy link retry toast stays longer than the default so the user can reach its action.
const INVITE_COPY_RETRY_TOAST_DURATION_MS = 10 * SECOND;

export const useCheckPwa = () => {
    const { setIsPwaInstalled, setPwaInstallPrompt } = usePwaStore(
        useShallow(state => ({
            setIsPwaInstalled: state.setIsPwaInstalled,
            setPwaInstallPrompt: state.setPwaInstallPrompt,
        })),
    );

    const onAppInstalled = () => {
        setIsPwaInstalled(true);
        setPwaInstallPrompt(null);
    };

    const onBeforeInstallPrompt = (e: BeforeInstallPromptEvent) => {
        e.preventDefault();
        setPwaInstallPrompt(e);
    };

    useEffect(() => {
        window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
        window.addEventListener('appinstalled', onAppInstalled);

        return () => {
            window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
            window.removeEventListener('appinstalled', onAppInstalled);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
};

/** The invite-specific copy of the InviteSheet's QR (group: "to join", friend: "to add me"). */
export interface InviteQrContent {
    caption: string;
}

export interface UseInviteResult {
    inviteLink: string;
    isNativeShareSupported: boolean;
    isCopied: boolean;
    /**
     * The copy error toast's text after a failed copy (or share fallback), else null; cleared by
     * the next attempt. The InviteSheet announces it: the toast is hidden behind the modal.
     */
    copyError: string | null;
    qr: InviteQrContent;
    /** The share sheet title and text; the InviteSheet's Share via email reuses them. */
    shareContent: InviteShareContent;
    onShare: () => Promise<void>;
    onCopyLink: () => Promise<void>;
    /**
     * The InviteSheet's Share via email (`mailto:`) row was opened (#1213): it counts as a share.
     * It does not stop the row's navigation to the mail client.
     */
    onEmailShare: () => void;
}

interface UseInviteParams {
    inviteLink: string;
    copySuccessMessage: string;
    copyErrorMessage: string;
    copyRetryLabel: string;
    shareContent: InviteShareContent;
    qr: InviteQrContent;
    /**
     * The link was shared or copied (#1213): a share sheet completed, or a copy succeeded. Not on a
     * cancel or a failure; called even after the invite surface unmounted.
     */
    onLinkShared?: () => void;
}

const useInvite = ({
    inviteLink,
    copySuccessMessage,
    copyErrorMessage,
    copyRetryLabel,
    shareContent,
    qr,
    onLinkShared,
}: UseInviteParams): UseInviteResult => {
    const [isCopied, setIsCopied] = useState(false);
    const [copyError, setCopyError] = useState<string | null>(null);
    const isMounted = useRef(true);
    const copyFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isNativeShareSupported = detectNativeShare();

    useEffect(() => {
        isMounted.current = true;

        return () => {
            isMounted.current = false;

            if (copyFeedbackTimer.current !== null) {
                clearTimeout(copyFeedbackTimer.current);
                copyFeedbackTimer.current = null;
            }
        };
    }, []);

    const showCopiedFeedback = (): void => {
        toast.success(copySuccessMessage);
        setCopyError(null);
        setIsCopied(true);

        if (copyFeedbackTimer.current !== null) {
            clearTimeout(copyFeedbackTimer.current);
        }

        copyFeedbackTimer.current = setTimeout(() => {
            setIsCopied(false);
            copyFeedbackTimer.current = null;
        }, INVITE_FEEDBACK_DELAY_MS);
    };

    const showCopyError = (canRetry: boolean): void => {
        if (isMounted.current) {
            setCopyError(copyErrorMessage);
        }

        if (!canRetry) {
            toast.error(copyErrorMessage);
            return;
        }

        // A failed copy (or a failed share sheet) has used up the user activation, so the retry
        // needs a fresh click: the toast action copies again inside that click.
        toast.error(copyErrorMessage, {
            duration: INVITE_COPY_RETRY_TOAST_DURATION_MS,
            action: {
                label: copyRetryLabel,
                onClick: () => {
                    void retryCopyFromToast();
                },
            },
        });
    };

    const retryCopyFromToast = (): Promise<void> => {
        return copyTextToClipboard(inviteLink).then(result => {
            if (result !== 'copied') {
                showCopyError(false);
                return;
            }

            onLinkShared?.();

            if (!isMounted.current) {
                toast.success(copySuccessMessage);
                return;
            }

            showCopiedFeedback();
        });
    };

    const onShare = (): Promise<void> => {
        setCopyError(null);

        return shareInvite({
            url: inviteLink,
            title: shareContent.title,
            text: shareContent.text,
        }).then(result => {
            if (result === 'shared' || result === 'copied') {
                onLinkShared?.();
            }

            if (!isMounted.current) {
                return;
            }

            if (result === 'copied') {
                showCopiedFeedback();
                return;
            }

            if (result === 'unsupported') {
                showCopyError(true);
            }
        });
    };

    const onCopyLink = (): Promise<void> => {
        setCopyError(null);

        return copyTextToClipboard(inviteLink).then(result => {
            if (result === 'copied') {
                onLinkShared?.();
            }

            if (!isMounted.current) {
                return;
            }

            if (result !== 'copied') {
                showCopyError(true);
                return;
            }

            showCopiedFeedback();
        });
    };

    return {
        inviteLink,
        isNativeShareSupported,
        isCopied,
        copyError,
        qr,
        shareContent,
        onShare,
        onCopyLink,
        onEmailShare: () => {
            onLinkShared?.();
        },
    };
};

export const useGroupInvite = (group: Group): UseInviteResult => {
    const markShared = useInviteSharedStore(state => state.markShared);

    return useInvite({
        inviteLink: buildGroupInviteLink({ inviteToken: group.inviteToken }),
        copySuccessMessage: i18n.t('toasts:group.inviteLinkCopied'),
        copyErrorMessage: i18n.t('toasts:group.inviteLinkCopyError'),
        copyRetryLabel: i18n.t('toasts:common.copyLinkAction'),
        shareContent: {
            title: i18n.t('group:qr.shareTitle', { groupName: group.name }),
            text: i18n.t('group:qr.shareText', { groupName: group.name }),
        },
        qr: {
            caption: i18n.t('group:inviteSheet.qrCaption'),
        },
        // #1213: the Get started guide says the link waits for someone to join only after this.
        onLinkShared: () => {
            markShared(group.id);
        },
    });
};

export const useFriendInvite = (inviteToken: string): UseInviteResult => {
    return useInvite({
        inviteLink: buildFriendInviteLink({ inviteToken }),
        copySuccessMessage: i18n.t('toasts:friend.inviteLinkCopied'),
        copyErrorMessage: i18n.t('toasts:friend.inviteLinkCopyError'),
        copyRetryLabel: i18n.t('toasts:common.copyLinkAction'),
        shareContent: {
            title: i18n.t('friends:invite.shareTitle'),
            text: i18n.t('friends:invite.shareText'),
        },
        qr: {
            caption: i18n.t('friends:invite.qrCaption'),
        },
    });
};
