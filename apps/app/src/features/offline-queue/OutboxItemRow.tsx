import { useEffect, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PlusIcon, RotateCcwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
    discardOutboxItem,
    type ExpenseDraft,
    type FailedOutboxItem,
    isRecreatableOutboxItem,
    ledgerEntryQueryOptions,
    type OutboxItemStatus,
    type PendingOutboxItem,
    recreatedOutboxExpense,
    retryOutboxItem,
} from 'entities/ledger';
import { toast } from 'helpers/toast';
import { useKnownUsers } from 'hooks/useKnownUsers';
import { useSelfUser } from 'hooks/useSelfUser';
import { useConnectivityStore } from 'store/connectivityStore';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Badge, type BadgeVariant } from 'basics/badges';
import { Button } from 'basics/buttons';
import { Amount } from 'basics/numbers';
import { BaseAlertDialog } from 'components/modals';

import styles from './OutboxItemRow.module.css';

type Item = PendingOutboxItem | FailedOutboxItem;

const isFailed = (item: Item): item is FailedOutboxItem => 'reason' in item;

// A pending op that the outbox sends without the user (#1140: "Sends by itself"); the other
// statuses wait for the user (sign in, update) or for a failed op of the entry, and say so.
const AUTO_SEND_STATUSES: ReadonlySet<OutboxItemStatus> = new Set([
    'queued',
    'waiting-network',
    'server-unavailable',
]);

type BadgeChip = 'waiting' | 'stale' | 'deletedRemotely' | 'failed';

/** The status badge of card layout B (#1140): Waiting, Too old, Deleted, Not sent. */
const badgeOf = (item: Item): { chip: BadgeChip; variant: BadgeVariant } => {
    if (!isFailed(item)) {
        return { chip: 'waiting', variant: 'neutral' };
    }
    switch (item.reason) {
        case 'stale':
            return { chip: 'stale', variant: 'warning' };
        case 'deletedRemotely':
            return { chip: 'deletedRemotely', variant: 'danger' };
        default:
            return { chip: 'failed', variant: 'danger' };
    }
};

// "Discard" (§2.5): confirmed; a create names the edits of its entry, cancelled with it all or
// nothing; so does an edit of an expense deleted by someone else, with the other unsent changes of
// the expense (#1274 S3). When the item was not cancelled (being sent, already sent or gone; for a
// create, nothing of its entry is cancelled then) the toast says it can no longer be cancelled.
const DiscardOperation = ({ item, name }: { item: Item; name: string }) => {
    const { t } = useTranslation(['common', 'toasts']);
    const client = useQueryClient();
    const [isOpened, setIsOpened] = useState(false);
    const related = item.relatedOpIds.length;
    const isDeletedEdit =
        isFailed(item) && item.kind === 'updateExpense' && item.reason === 'deletedRemotely';

    const onAction = (): Promise<void> =>
        discardOutboxItem(client, item).then(
            isDiscarded => {
                if (!isDiscarded) {
                    toast.error(t('toasts:offline.cancelRefused'));
                }
            },
            (error: unknown) => {
                toast.error(t('toasts:offline.actionFailed'));
                throw error;
            },
        );

    return (
        <BaseAlertDialog
            isOpened={isOpened}
            setIsOpened={setIsOpened}
            triggerElement={
                <Button
                    variant="tertiary"
                    size="sm"
                    className={styles.danger}
                    aria-label={t('outbox.discardItem', { name })}
                >
                    {t('outbox.discard')}
                </Button>
            }
            title={t('outbox.cancelTitle')}
            description={
                related === 0
                    ? t('outbox.cancelDescription')
                    : isDeletedEdit
                      ? t('outbox.cancelDescriptionDeletedEdit')
                      : t('outbox.cancelDescriptionRelated', { count: related })
            }
            actionLabel={t('outbox.discard')}
            actionColor={PROP_COLOR.danger}
            onAction={onAction}
        />
    );
};

const RetryOperation = ({ item, name }: { item: FailedOutboxItem; name: string }) => {
    const { t } = useTranslation(['common', 'toasts']);
    const [isRequesting, setIsRequesting] = useState(false);

    const onRetry = (): void => {
        setIsRequesting(true);
        retryOutboxItem(item)
            .then(
                isRequested => {
                    if (!isRequested) {
                        toast.error(t('toasts:offline.actionFailed'));
                    }
                },
                () => {
                    toast.error(t('toasts:offline.actionFailed'));
                },
            )
            .finally(() => {
                setIsRequesting(false);
            });
    };

    return (
        <Button
            variant="tertiary"
            size="sm"
            leadingIcon={<RotateCcwIcon aria-hidden="true" />}
            loading={isRequesting}
            disabled={isRequesting}
            onClick={onRetry}
            aria-label={t(item.reason === 'stale' ? 'outbox.sendAnywayItem' : 'outbox.retryItem', {
                name,
            })}
        >
            {t(item.reason === 'stale' ? 'outbox.sendAnyway' : 'outbox.retry')}
        </Button>
    );
};

/**
 * KB NET-009 (#1140) "Add as new": a failed edit whose expense was deleted by someone else opens
 * the new expense form prefilled from the copy saved when the edit was queued, with its queued
 * changes; saving it removes the failed edit. The sheet stays open under the form; while that form
 * is open the action is disabled (L3: one new expense per failed edit).
 */
const RecreateOperation = ({ item, name }: { item: FailedOutboxItem; name: string }) => {
    const { t } = useTranslation(['common', 'toasts']);
    const client = useQueryClient();
    const isOpenForItem = useExpenseModalStore(
        state => state.isOpened && state.recreatedOpId === item.opId,
    );

    const onRecreate = (): void => {
        const prefill = recreatedOutboxExpense(client, item);

        if (prefill === null) {
            toast.error(t('toasts:offline.actionFailed'));
            return;
        }
        useExpenseModalStore.getState().openRecreate(prefill, item.opId);
    };

    return (
        <Button
            variant="tertiary"
            size="sm"
            leadingIcon={<PlusIcon aria-hidden="true" />}
            disabled={isOpenForItem}
            onClick={onRecreate}
            aria-label={t('outbox.addAsNewItem', { name })}
        >
            {t('outbox.addAsNew')}
        </Button>
    );
};

/**
 * #1274 S4: whether an "Add as new" save (of any tab) holds the failed edit now. The claim expires
 * without a write (a closed tab), so the row re-renders itself when it does.
 */
const useIsRecreating = (until: number | null): boolean => {
    const [now, setNow] = useState(Date.now);

    useEffect(() => {
        if (until === null || now >= until) {
            return undefined;
        }
        // A timer may fire a little before Date.now() reaches `until`; `now` then changes and
        // this effect arms the timer again until the claim has really expired (#1304).
        const timer = setTimeout(
            () => {
                setNow(Date.now());
            },
            Math.max(1, until - Date.now()),
        );

        return () => {
            clearTimeout(timer);
        };
    }, [until, now]);

    return until !== null && now < until;
};

/** The left slot of the actions row: the row's own action, or what the op waits for. */
const MainAction = ({
    item,
    name,
    canRecreate,
    isGone,
    isRecreating,
}: {
    item: Item;
    name: string;
    canRecreate: boolean;
    isGone: boolean;
    isRecreating: boolean;
}) => {
    const { t } = useTranslation('common');

    if (!isFailed(item)) {
        return (
            <span className={styles.note}>
                {AUTO_SEND_STATUSES.has(item.status)
                    ? t('outbox.autoSend')
                    : t(`outbox.status.${item.status}`)}
            </span>
        );
    }
    if (item.isRetrying) {
        return <span className={styles.note}>{t('outbox.retrying')}</span>;
    }
    if (isRecreating) {
        return <span className={styles.note}>{t('outbox.recreating')}</span>;
    }
    if (canRecreate) {
        return <RecreateOperation item={item} name={name} />;
    }
    if (isGone) {
        return null;
    }
    return item.canRetry ? <RetryOperation item={item} name={name} /> : null;
};

type RestoreState = 'restorable' | 'gone' | 'loading' | 'offline' | 'notLoaded';

/**
 * KB NET-009 (M1): whether "Add as new" can restore the expense: a copy to prefill from, on a
 * target the form can open. A group expense opens on its group; a direct one only with its friend
 * among the known friends (never another person): while they load it is `loading`; not loaded and
 * not loading it is `offline` (after a reload) or `notLoaded` (online: a failed load), and the row
 * says why (#1274 F6, N1); without the friend there is no restorable copy.
 */
const useRestoreState = (prefill: ExpenseDraft | null): RestoreState => {
    const selfUserId = useSelfUser()?.id;
    const { friends, isLoading } = useKnownUsers();
    const isOffline = useConnectivityStore(state => state.mode === 'offline');

    if (prefill === null) {
        return 'gone';
    }
    if (prefill.groupId !== undefined) {
        return 'restorable';
    }
    const friendId = prefill.participantIds.find(id => id !== selfUserId) ?? prefill.payerId;

    if (friends === undefined || selfUserId === undefined) {
        if (isLoading) {
            return 'loading';
        }
        return isOffline ? 'offline' : 'notLoaded';
    }
    return friends.some(friend => friend.user.id === friendId) ? 'restorable' : 'gone';
};

type RestoreCaption = 'deletedNoRestore' | 'restoreNeedsFriends' | 'restoreFriendsNotLoaded';

/** The caption of a deleted expense "Add as new" cannot restore now (KB NET-009, #1274 F6, N1). */
const RESTORE_CAPTIONS: Partial<Record<RestoreState, RestoreCaption>> = {
    gone: 'deletedNoRestore',
    offline: 'restoreNeedsFriends',
    notLoaded: 'restoreFriendsNotLoaded',
};

/**
 * One op of `OutboxSheet` (card layout B, #1140): the amount and a status badge, the expense, then
 * a hairline and the actions: the row's own action (Send anyway, Retry, Add as new) or what it
 * waits for ("Sends by itself"), and Discard. A deleted expense this device has not saved offers
 * only Discard (KB NET-009).
 */
export const OutboxItemRow = ({ item }: { item: Item }) => {
    const { t } = useTranslation('common');
    const client = useQueryClient();
    // R1 N3: an edit without a new description and a delete name the expense as cached; observed
    // (a later read updates the row) but never fetched here (R2 N2).
    const { data: cached } = useQuery({
        ...ledgerEntryQueryOptions(item.entryId),
        enabled: false,
    });
    const failed = isFailed(item) ? item : null;
    // KB NET-009: an edit of an expense deleted by someone else offers "Add as new" only with a
    // restorable copy (the op's snapshot, else the cached entry: `cached` re-renders the row when
    // it changes). Without one the expense is gone for good: no Retry, only Discard and a caption
    // saying it cannot be restored; with the friend list not loaded, a caption saying what it
    // waits for (#1274 F6). The copy also names the row when nothing is cached.
    const isDeletedEdit = failed?.kind === 'updateExpense' && failed.reason === 'deletedRemotely';
    const prefill =
        failed !== null && isRecreatableOutboxItem(failed)
            ? recreatedOutboxExpense(client, failed)
            : null;
    const name =
        item.description ??
        cached?.expense?.description ??
        prefill?.description ??
        t(`outbox.kind.${item.kind}`);
    const amount = item.amount ?? cached?.expense?.amount ?? prefill?.amount ?? null;
    const badge = badgeOf(item);
    const restore = useRestoreState(prefill);
    const canRecreate = isDeletedEdit && restore === 'restorable';
    const isGone = isDeletedEdit && restore !== 'restorable';
    const restoreCaption = isGone ? RESTORE_CAPTIONS[restore] : undefined;
    // #1274 S4: while an "Add as new" save holds it, the row says so: no "Add as new", no Discard.
    const isRecreating = useIsRecreating(failed?.recreatingUntil ?? null);
    // The reasons the badge does not name on its own (#1140 designs Too old and Deleted).
    const reason = restoreCaption
        ? t(`outbox.${restoreCaption}`)
        : failed && failed.reason !== 'stale' && failed.reason !== 'deletedRemotely'
          ? t(`outbox.reason.${failed.reason}`)
          : null;

    return (
        <article className={styles.root} role="listitem">
            <div className={styles.top}>
                <div className={styles.line}>
                    <span className={styles.amount}>
                        {amount && <Amount money={amount} tokenCode={amount.currency} />}
                    </span>
                    <Badge variant={badge.variant}>{t(`outbox.chip.${badge.chip}`)}</Badge>
                </div>
                <span className={styles.title}>{name}</span>
                {reason && <span className={styles.note}>{reason}</span>}
            </div>
            <div className={styles.actions}>
                <MainAction
                    item={item}
                    name={name}
                    canRecreate={canRecreate}
                    isGone={isGone}
                    isRecreating={isRecreating}
                />
                {item.canCancel && !isRecreating && <DiscardOperation item={item} name={name} />}
            </div>
        </article>
    );
};
