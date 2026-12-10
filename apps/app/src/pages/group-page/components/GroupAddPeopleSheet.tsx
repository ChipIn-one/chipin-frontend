import { useMemo, useRef, useState } from 'react';
import { ChevronRightIcon, Link2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { type Group, memberAddRefusal, type MemberAddRefusalReason } from 'entities/groups';
import { isNoResponseError } from 'helpers/errors';
import { toast, type ToastId } from 'helpers/toast';
import { useIsMobile } from 'hooks/common';
import {
    GroupWriteRefusedError,
    toastGroupWriteError,
    useAddGroupMembers,
} from 'hooks/useGroupMutations';
import { useKnownUsers } from 'hooks/useKnownUsers';
import { useSelfUser } from 'hooks/useSelfUser';

import { Banner } from 'basics/banner';
import { Button } from 'basics/buttons';
import { List, ListRow } from 'basics/list';
import { OverlayScroll, Sheet, StickyActionBar } from 'basics/overlays';
import {
    eligibleFriends,
    FriendPicker,
    friendShortName,
    joinFriendNames,
} from 'components/friend-picker';
import { OnlineOnly } from 'components/online-only';

import styles from './GroupAddPeopleSheet.module.css';

interface Props {
    group: Group;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Invite with a link: opens the group InviteSheet once this sheet has closed. */
    onInvite: () => void;
    /** After a success: the ids the request added (#1101 board 4 c "Added just now"). */
    onAdded?: (userIds: readonly string[]) => void;
}

/** The targets the server refused (GRP-061): they leave the picker and the banner names them. */
interface Refusal {
    reason: MemberAddRefusalReason;
    names: string[];
}

const NO_IDS: readonly string[] = [];

const REFUSAL_BODY_KEYS = {
    notConnected: 'addPeople.notConnectedBody',
    alreadyMember: 'addPeople.alreadyMemberBody',
    formerMember: 'addPeople.formerMemberBody',
} as const satisfies Record<MemberAddRefusalReason, string>;

/**
 * GRP-063 (#363, #1101 boards 2, 3 b, 4 c, 5 b): Add people to an existing group. The shared
 * FriendPicker offers the user's friends who are not members (the members and the user never);
 * the bar counts the picks and sends them in one request (`POST /groups/{id}/members`, all or
 * nothing). Invite with a link stays for people who are not friends. Below `sm` a Sheet, from it a
 * 480 Dialog with Cancel. Nothing is focused on open (AGENTS 22).
 *
 * After a success the sheet closes once the group was read again (the canonical members) and a
 * toast names who was added. Refused targets leave the picker and a banner names them; a network
 * failure keeps the sheet and the picks and offers Retry in a toast; any other backend refusal
 * shows a banner. The client never assumes a partial success.
 */
const GroupAddPeopleSheet = ({ group, open, onOpenChange, onInvite, onAdded }: Props) => {
    const { t } = useTranslation(['group', 'common', 'toasts']);
    const isPhone = useIsMobile();
    const { friends } = useKnownUsers();
    const self = useSelfUser();
    const { addGroupMembers, isPending } = useAddGroupMembers();
    const [pickedIds, setPickedIds] = useState<readonly string[]>(NO_IDS);
    const [refusedIds, setRefusedIds] = useState<readonly string[]>(NO_IDS);
    const [refusal, setRefusal] = useState<Refusal>();
    const [hasFailed, setHasFailed] = useState(false);
    // Invite with a link closes this sheet first; the InviteSheet opens once it has closed.
    const isInvitePending = useRef(false);
    // One send at a time: the primary button and the toast Retry share it.
    const isSending = useRef(false);
    // The network error toast with Retry: dismissed on the next send and when the sheet closes.
    const retryToastId = useRef<ToastId | undefined>(undefined);
    const joinNames = (names: readonly string[]): string =>
        joinFriendNames(names, parts => t('friendPicker.namesAnd', parts));

    const memberIds = useMemo(() => group.members.map(member => member.user.id), [group.members]);
    const excludedIds = useMemo(() => [...memberIds, ...refusedIds], [memberIds, refusedIds]);
    const eligible = useMemo(
        () => (friends ? eligibleFriends(friends, self?.id, excludedIds) : undefined),
        [friends, self?.id, excludedIds],
    );
    // A pick that is no longer offered (it became a member, or the friends reload dropped it) is
    // neither shown nor sent.
    const selectedIds = useMemo(() => {
        if (!eligible) {
            return pickedIds;
        }
        const offered = new Set(eligible.map(friend => friend.user.id));

        return pickedIds.filter(id => offered.has(id));
    }, [eligible, pickedIds]);
    const memberSet = new Set(memberIds);
    const hiddenCount = (friends ?? []).filter(
        friend => friend.user.id !== self?.id && memberSet.has(friend.user.id),
    ).length;
    const isNobodyToAdd = eligible?.length === 0;
    const count = selectedIds.length;

    const dismissRetryToast = () => {
        if (retryToastId.current !== undefined) {
            toast.dismiss(retryToastId.current);
            retryToastId.current = undefined;
        }
    };

    const reset = () => {
        dismissRetryToast();
        setPickedIds(NO_IDS);
        setRefusedIds(NO_IDS);
        setRefusal(undefined);
        setHasFailed(false);
    };

    const onSheetOpenChange = (next: boolean) => {
        if (!next) {
            reset();
        }
        onOpenChange(next);
    };

    const openInvite = () => {
        isInvitePending.current = true;
        onSheetOpenChange(false);
    };

    const onAfterClose = () => {
        if (isInvitePending.current) {
            isInvitePending.current = false;
            onInvite();
        }
    };

    const namesOf = (ids: readonly string[]): string[] => {
        const byId = new Map((friends ?? []).map(friend => [friend.user.id, friend]));

        return ids.flatMap(id => {
            const friend = byId.get(id);

            return friend ? [friendShortName(friend)] : [];
        });
    };

    const submit = (userIds: readonly string[]) => {
        if (userIds.length === 0 || isSending.current) {
            return;
        }
        isSending.current = true;
        dismissRetryToast();
        // The banners stay until the next submit.
        setRefusal(undefined);
        setHasFailed(false);
        const addedNames = namesOf(userIds);

        addGroupMembers({ groupId: group.id, userIds }).then(
            () => {
                isSending.current = false;
                onSheetOpenChange(false);
                onAdded?.(userIds);
                toast.success(t('toasts:group.membersAdded', { names: joinNames(addedNames) }));
            },
            (error: unknown) => {
                isSending.current = false;
                const refused = memberAddRefusal(error);

                if (refused) {
                    const ids = new Set(refused.ids);

                    setPickedIds(previous => previous.filter(id => !ids.has(id)));
                    setRefusedIds(previous => [
                        ...previous,
                        ...refused.ids.filter(id => !previous.includes(id)),
                    ]);
                    setRefusal({ reason: refused.reason, names: namesOf(refused.ids) });
                } else if (error instanceof GroupWriteRefusedError) {
                    toastGroupWriteError(error, t('toasts:group.addMembersNetworkError'));
                } else if (!isNoResponseError(error)) {
                    // A backend answer to the request itself (validation, authorization, a codeless
                    // 5xx or an unreadable 502): the generic failure, no Retry.
                    setHasFailed(true);
                } else {
                    // No answer (network): the sheet and the picks stay; Retry sends them again.
                    retryToastId.current = toast.error(t('toasts:group.addMembersNetworkError'), {
                        action: {
                            label: t('friendPicker.retry'),
                            onClick: () => submit(userIds),
                        },
                    });
                }
            },
        );
    };

    let primaryLabel = t('addPeople.submitNone');

    if (isPending) {
        primaryLabel = t('addPeople.adding');
    } else if (count > 0) {
        primaryLabel = t('addPeople.submit', { count });
    }

    const primary = isNobodyToAdd ? (
        <Button variant="primary" leadingIcon={<Link2Icon />} onClick={openInvite}>
            {t('addPeople.inviteLink')}
        </Button>
    ) : (
        <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupAddMembers} isFullWidth>
            <Button
                variant="primary"
                disabled={count === 0 || eligible === undefined}
                loading={isPending}
                onClick={() => submit(selectedIds)}
            >
                {primaryLabel}
            </Button>
        </OnlineOnly>
    );

    const refusalBanner = refusal ? (
        <Banner
            variant="danger"
            long
            title={
                refusal.names.length > 0
                    ? t('addPeople.refusedTitle', { names: joinNames(refusal.names) })
                    : t('addPeople.refusedTitleUnknown')
            }
        >
            {t(REFUSAL_BODY_KEYS[refusal.reason])}
        </Banner>
    ) : null;

    // Nobody to add: every friend is a member already, the rest were refused (a former member), or
    // there is no friend at all. A user with friends never reads "No friends on ChipIn yet".
    const hasFriends = (friends ?? []).some(friend => friend.user.id !== self?.id);
    let emptyTitle = t('friendPicker.emptyTitle');

    if (hasFriends) {
        emptyTitle =
            refusedIds.length === 0 ? t('addPeople.allHereTitle') : t('addPeople.noMoreTitle');
    }
    const emptyState = (
        <div className={styles.empty}>
            <h3 className={styles.emptyTitle}>{emptyTitle}</h3>
            <p className={styles.emptyDescription}>
                {hasFriends
                    ? t('addPeople.allHereDescription')
                    : t('addPeople.noFriendsDescription')}
            </p>
        </div>
    );

    return (
        <Sheet
            title={t('addPeople.title', { groupName: group.name })}
            open={open}
            onOpenChange={onSheetOpenChange}
            busy={isPending}
            onAfterClose={onAfterClose}
            ownBody
        >
            <OverlayScroll>
                <div className={styles.body}>
                    {refusalBanner}
                    {hasFailed ? (
                        <Banner variant="danger">{t('addPeople.failedTitle')}</Banner>
                    ) : null}
                    {isNobodyToAdd ? (
                        emptyState
                    ) : (
                        <>
                            <FriendPicker
                                selectedIds={selectedIds}
                                onSelectedIdsChange={setPickedIds}
                                excludedIds={excludedIds}
                                disabled={isPending}
                            />
                            <List>
                                <ListRow
                                    as="button"
                                    height="double"
                                    title={t('addPeople.inviteLink')}
                                    titleWeight="regular"
                                    description={t('addPeople.inviteLinkDescription')}
                                    trailing={<ChevronRightIcon size={16} aria-hidden />}
                                    disabled={isPending}
                                    onClick={openInvite}
                                />
                            </List>
                        </>
                    )}
                </div>
            </OverlayScroll>
            <StickyActionBar
                hint={
                    hiddenCount > 0 && !isNobodyToAdd
                        ? t('addPeople.hiddenMembers', { count: hiddenCount })
                        : undefined
                }
                primary={primary}
                tertiary={
                    isPhone ? undefined : (
                        <Button
                            variant="tertiary"
                            disabled={isPending}
                            onClick={() => onSheetOpenChange(false)}
                        >
                            {t('common:buttons.cancel')}
                        </Button>
                    )
                }
            />
        </Sheet>
    );
};

export { GroupAddPeopleSheet };
