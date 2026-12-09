import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PlusIcon, RotateCcwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
    discardOutboxItem,
    type FailedOutboxItem,
    isRecreatableOutboxItem,
    ledgerEntryQueryOptions,
    type OutboxItemStatus,
    type PendingOutboxItem,
    recreatedOutboxExpense,
    retryOutboxItem,
} from 'entities/ledger';
import { toast } from 'helpers/toast';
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
// nothing. When the item was not cancelled (being sent, already sent or gone; for a create,
// nothing of its entry is cancelled then) the toast says it can no longer be cancelled.
const DiscardOperation = ({ item, name }: { item: Item; name: string }) => {
    const { t } = useTranslation(['common', 'toasts']);
    const client = useQueryClient();
    const [isOpened, setIsOpened] = useState(false);
    const related = item.relatedOpIds.length;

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
                related > 0
                    ? t('outbox.cancelDescriptionRelated', { count: related })
                    : t('outbox.cancelDescription')
            }
            actionLabel={t('outbox.discard')}
            actionColor={PROP_COLOR.danger}
            onAction={onAction}
        />
    );
};

const RetryOperation = ({ item }: { item: FailedOutboxItem }) => {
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
        >
            {t(item.reason === 'stale' ? 'outbox.sendAnyway' : 'outbox.retry')}
        </Button>
    );
};

/**
 * KB NET-009 (#1140) "Add as new": a failed edit whose expense was deleted by someone else opens
 * the new expense form prefilled from the cached entry with its queued changes; saving it removes
 * the failed edit. The sheet stays open under the form.
 */
const RecreateOperation = ({ item }: { item: FailedOutboxItem }) => {
    const { t } = useTranslation(['common', 'toasts']);
    const client = useQueryClient();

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
            onClick={onRecreate}
        >
            {t('outbox.addAsNew')}
        </Button>
    );
};

/** The left slot of the actions row: the row's own action, or what the op waits for. */
const MainAction = ({
    item,
    canRecreate,
    isGone,
}: {
    item: Item;
    canRecreate: boolean;
    isGone: boolean;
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
    if (canRecreate) {
        return <RecreateOperation item={item} />;
    }
    if (isGone) {
        return null;
    }
    return item.canRetry ? <RetryOperation item={item} /> : null;
};

/**
 * One op of `OutboxSheet` (card layout B, #1140): the amount and a status badge, the expense, then
 * a hairline and the actions: the row's own action (Send anyway, Retry, Add as new) or what it
 * waits for ("Sends by itself"), and Discard. A deleted expense this device has not saved offers
 * only Discard (KB NET-009).
 */
export const OutboxItemRow = ({ item }: { item: Item }) => {
    const { t } = useTranslation('common');
    // R1 N3: an edit without a new description and a delete name the expense as cached; observed
    // (a later read updates the row) but never fetched here (R2 N2).
    const { data: cached } = useQuery({
        ...ledgerEntryQueryOptions(item.entryId),
        enabled: false,
    });
    const failed = isFailed(item) ? item : null;
    const name = item.description ?? cached?.expense?.description ?? t(`outbox.kind.${item.kind}`);
    const amount = item.amount ?? cached?.expense?.amount ?? null;
    const badge = badgeOf(item);
    // KB NET-009: only with the cached expense to prefill from; without it the expense is gone for
    // good: no Retry, only Discard and a caption saying it cannot be restored.
    const hasCachedExpense = Boolean(cached?.expense);
    const canRecreate = failed !== null && isRecreatableOutboxItem(failed) && hasCachedExpense;
    const isGone =
        failed?.kind === 'updateExpense' &&
        failed.reason === 'deletedRemotely' &&
        !hasCachedExpense;
    // The reasons the badge does not name on its own (#1140 designs Too old and Deleted).
    const reason = isGone
        ? t('outbox.deletedNoRestore')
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
                <MainAction item={item} canRecreate={canRecreate} isGone={isGone} />
                {item.canCancel && <DiscardOperation item={item} name={name} />}
            </div>
        </article>
    );
};
