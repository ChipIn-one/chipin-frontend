import { type ReactNode, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar as RadixAvatar } from '@radix-ui/themes';
import { ArrowLeftRightIcon, ChevronRightIcon, PencilIcon, ReceiptTextIcon } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { ACTIVITY_ACTIONS } from 'constants/activity';
import type {
    ActivityEvent,
    ExpenseActivityDetails,
    ExpenseActivityEvent,
    GroupActivityEvent,
    SettlementActivityEvent,
} from 'entities/activity';
import {
    useIsOfflineWriteAvailable,
    useLedgerEntryObserver,
    useOutboxOverlay,
} from 'entities/ledger';
import { isUserTime24H } from 'entities/users';
import { getActivityLedgerEntryId, getActivitySubeventsView } from 'helpers/activityEvent';
import { formatActivityDateTime } from 'helpers/time';
import { buildActivitySubeventsRoute } from 'helpers/url';
import { useActivityHistory } from 'hooks/useActivityHistory';
import { useSelfUser, useUserSetting } from 'hooks/useSelfUser';
import { abs, compare, fromUnits, isZero, type Money, negate, sign, sub } from 'shared/money';
import { prepareExpenseEdit, withConflictDraft } from 'store/activityExpenseEdit';
import { useConflictDraftStore } from 'store/conflictDraftStore';
import { useExpenseModalStore } from 'store/expenseModalStore';

import { Amount } from 'basics';
import { Avatar } from 'basics/avatar';
import { Button } from 'basics/buttons';
import { List, ListRow, ListRowSkeleton } from 'basics/list';
import { SkeletonGroup } from 'basics/skeleton';
import { EmptyStatePreset } from 'components/empty-state-preset';

import type { ActivitySelectionItem } from '../activity-event';
import { ExpenseIcon } from '../event-expense/components';
import { GroupUpdatedDetails } from '../group-updated-details/GroupUpdatedDetails';

import styles from './ActivityDetailsPane.module.css';

type SharingModeKey = 'auto' | 'exact' | 'percentage' | 'shares';

const SHARING_MODE_KEYS: Record<
    NonNullable<ExpenseActivityDetails['sharingMode']>['type'],
    SharingModeKey
> = {
    AUTO: 'auto',
    EXACT: 'exact',
    PERCENTAGE: 'percentage',
    SHARES: 'shares',
};

const isExpenseEvent = (event: ActivityEvent): event is ExpenseActivityEvent =>
    event.metadata?.type === 'expense';

const isSettlementEvent = (event: ActivityEvent): event is SettlementActivityEvent =>
    event.metadata?.type === 'settlement';

const isGroupUpdatedEvent = (event: ActivityEvent): event is GroupActivityEvent =>
    event.action === ACTIVITY_ACTIONS.GROUP_UPDATED && event.metadata?.type === 'group';

const isSameAmount = (first: Money, second: Money): boolean =>
    first.currency === second.currency && compare(first, second) === 0;

interface PaneCardProps {
    titleId: string;
    children: ReactNode;
}

/** The one card of the pane: a section named by its heading (the hero title or "Details"). */
const PaneCard = ({ titleId, children }: PaneCardProps) => (
    <section aria-labelledby={titleId} className={styles.card}>
        {children}
    </section>
);

// Keeps the expense's `ledger.entry(id)` read while it is shown (spec 03 §2.9 C2-33), as the
// expense history page does: an outbox edit needs it. Only while offline writes are available.
const LedgerEntryObserver = ({ entryId }: { entryId: string }) => {
    useLedgerEntryObserver(entryId);
    return null;
};

interface EditProps {
    parentEvent: ActivityEvent;
    childEvents: readonly ActivityEvent[];
    parentActivityId: string;
    /** False when the shown state may be stale (an unreadable event): no edit. */
    canChange: boolean;
}

/**
 * Edit of the selected expense: the same editor as the expense history page's Update (ACT-004),
 * opened on the latest state, or on the conflict draft when there is one (§2.6).
 */
const PaneEditButton = ({ parentEvent, childEvents, parentActivityId, canChange }: EditProps) => {
    const { t } = useTranslation('activity');
    const initializeEdit = useExpenseModalStore(state => state.initializeEdit);
    const isOfflineWritable = useIsOfflineWriteAvailable();
    const { pendingDeletes, conflictDraftEntryIds } = useOutboxOverlay();
    const entryId = getActivityLedgerEntryId(parentEvent);
    // A queued delete of the entry is its last word: no edit (03-16a A review N5).
    const isDeleteQueued = entryId !== undefined && pendingDeletes.has(entryId);
    const hasDraft = entryId !== undefined && conflictDraftEntryIds.has(entryId);
    const isEditable = entryId !== undefined && canChange && !isDeleteQueued;

    const onEdit = () => {
        if (entryId === undefined || !isEditable) {
            return;
        }
        const initialization = prepareExpenseEdit({ parentEvent, childEvents, parentActivityId });

        if (!initialization) {
            return;
        }
        const opened = hasDraft
            ? withConflictDraft(initialization)
            : { initialization, isDraft: false };

        useConflictDraftStore.getState().setOpened(opened.isDraft ? entryId : null);
        initializeEdit(opened.initialization);

        // R2-L1 (as ActivitySubeventsButtons): a manual Edit answers a waiting "Open my changes"
        // request of this entry too.
        const store = useConflictDraftStore.getState();

        if (store.requestedEntryId === entryId) {
            store.clearRequest();
        }
    };

    return (
        <>
            {isOfflineWritable && isEditable ? <LedgerEntryObserver entryId={entryId} /> : null}
            <Button
                variant="secondary"
                size="sm"
                leadingIcon={<PencilIcon />}
                disabled={!isEditable}
                onClick={onEdit}
            >
                {t('pane.edit')}
            </Button>
        </>
    );
};

/** The viewer's part of an expense: what they lent (positive) or borrowed (negative). */
const getUserDebt = (metadata: ExpenseActivityDetails, userId: string | undefined): Money => {
    const share =
        metadata.shares?.find(item => item.userId === userId)?.shareAmount ??
        fromUnits(0n, metadata.amount);

    return metadata.payerId === userId ? sub(metadata.amount, share) : negate(share);
};

interface OpenLinkProps {
    activityId: string;
    isSettlement: boolean;
}

/** Open: the selected entry's own page (ACT-004), the same as a row opens below `lg`. */
const OpenLink = ({ activityId, isSettlement }: OpenLinkProps) => {
    const { t } = useTranslation('activity');

    return (
        <Button variant="primary" size="sm" leadingIcon={<ReceiptTextIcon />} asChild>
            <Link to={buildActivitySubeventsRoute(activityId)}>
                {t(isSettlement ? 'pane.openSettlement' : 'pane.openExpense')}
            </Link>
        </Button>
    );
};

/**
 * The pane's one live region (always mounted at its root): the loaded selection's summary is
 * portalled into it, so selecting another row is announced while the focus stays on the row.
 */
const Announcement = ({ target, children }: { target: HTMLElement | null; children: ReactNode }) =>
    target ? createPortal(children, target) : null;

interface LedgerDetailsProps {
    activityId: string;
    /** The pane's live region. */
    statusTarget: HTMLElement | null;
    /** The selected row's kind: names Open before the chain has loaded. */
    isSettlement: boolean;
}

/**
 * ACT-043: the selected expense or settlement as it is now (its chain read like the expense history
 * page, ACT-004): the hero (icon, title, one meta line, the total and the viewer's part, Open and
 * Edit), the split with each share, and More details (who added it and the last edit), closed.
 */
const LedgerDetails = ({ activityId, isSettlement, statusTarget }: LedgerDetailsProps) => {
    const { t, i18n } = useTranslation(['activity', 'skeletons']);
    const titleId = useId();
    const user = useSelfUser();
    const isTime24H = useUserSetting(isUserTime24H);
    const history = useActivityHistory(activityId);
    const view = getActivitySubeventsView(history.parent, history.events);
    const locale = i18n.resolvedLanguage ?? i18n.language;

    if (history.isLoading) {
        return (
            <PaneCard titleId={titleId}>
                <h2 id={titleId} className={styles.visuallyHidden}>
                    {t('pane.details')}
                </h2>
                <SkeletonGroup label={t('skeletons:loading.activity')}>
                    <ListRowSkeleton />
                    <ListRowSkeleton />
                    <ListRowSkeleton />
                </SkeletonGroup>
                {/* The entry's page stays one click away while its details load. */}
                <div className={styles.footActions}>
                    <OpenLink activityId={activityId} isSettlement={isSettlement} />
                </div>
            </PaneCard>
        );
    }

    if (history.isError || history.isOffline || !view) {
        return (
            <PaneCard titleId={titleId}>
                <h2 id={titleId} className={styles.visuallyHidden}>
                    {t('pane.details')}
                </h2>
                <div className={styles.body}>
                    {history.isOffline ? (
                        <EmptyStatePreset name="offline" inline />
                    ) : (
                        <EmptyStatePreset
                            name="loadError"
                            title={t('subeventsParentLoadErrorTitle')}
                            description={t('subeventsParentLoadErrorDescription')}
                            onRetry={history.reload}
                        />
                    )}
                </div>
                <div className={styles.footActions}>
                    <OpenLink activityId={activityId} isSettlement={isSettlement} />
                </div>
            </PaneCard>
        );
    }

    const { originalEvent, currentEvent } = view;
    const expenseEvent = isExpenseEvent(currentEvent) ? currentEvent : undefined;
    const expense = expenseEvent?.metadata;
    const settlement = isSettlementEvent(currentEvent) ? currentEvent.metadata : undefined;

    if (!expense && !settlement) {
        return null;
    }

    const isReversed =
        currentEvent.action === ACTIVITY_ACTIONS.EXPENSE_REVERSED ||
        currentEvent.action === ACTIVITY_ACTIONS.SETTLEMENT_REVERSED;
    const formatTime = (event: ActivityEvent) =>
        formatActivityDateTime(event.createdAt, locale, isTime24H);
    const metadata = expense ?? settlement;
    const groupName = metadata?.groupName ?? null;
    const scope = metadata?.groupId && groupName ? groupName : t('event.betweenFriends');
    const amount = (expense ?? settlement)?.amount;
    const isEdited = currentEvent.id !== originalEvent.id;
    const originalAmount =
        isExpenseEvent(originalEvent) || isSettlementEvent(originalEvent)
            ? originalEvent.metadata.amount
            : undefined;

    const renderAmount = (money: Money) => (
        <Amount money={money} tokenCode={money.currency} type="summary" />
    );

    let icon: ReactNode;
    let title: string;
    let meta: string;
    let word: ReactNode = null;

    if (expenseEvent && expense) {
        const isPayer = expense.payerId === user?.id;

        icon = (
            <ExpenseIcon
                action={expenseEvent.action}
                category={expense.category}
                subcategory={expense.subcategory}
                hasCurrentUser={Boolean(user)}
                isCurrentUserPayer={isPayer}
            />
        );
        title = expense.description || t('pane.expenseTitle');
        meta = [
            scope,
            isPayer
                ? t('pane.youPaidMeta')
                : t('event.paidAmount', { payer: expense.payerDisplayName }),
            formatTime(originalEvent),
        ].join(' · ');

        const debt = getUserDebt(expense, user?.id);

        if (user && !isZero(debt)) {
            const isLender = sign(debt) > 0;

            word = (
                <span className={isLender ? styles.owed : styles.owing}>
                    {t(isLender ? 'pane.youLent' : 'pane.youBorrowed')} {renderAmount(abs(debt))}
                </span>
            );
        }
    } else if (settlement) {
        icon = (
            <RadixAvatar
                size="4"
                variant="soft"
                color={PROP_COLOR.success}
                fallback={<ArrowLeftRightIcon size={28} />}
            />
        );
        // Only the payer is known by id: the viewer who paid reads "You paid …".
        const isPayer = Boolean(user) && settlement.payerId === user?.id;

        title = isPayer
            ? t('pane.settlementTitleYou', { to: settlement.toDisplayName })
            : t('pane.settlementTitle', {
                  from: settlement.fromDisplayName,
                  to: settlement.toDisplayName,
              });
        meta = [scope, formatTime(originalEvent)].join(' · ');
        word = (
            <span className={styles.secondary}>
                {t(isPayer ? 'pane.youPaid' : 'event.payment')}
            </span>
        );
    } else {
        return null;
    }

    const sharingMode = expense?.sharingMode?.type ?? 'EXACT';
    const shares = expense?.shares ?? [];

    return (
        <PaneCard titleId={titleId}>
            <Announcement target={statusTarget}>
                {amount ? (
                    <Trans
                        t={t}
                        i18nKey="pane.announcement"
                        values={{ title }}
                        components={{ amount: renderAmount(amount) }}
                    />
                ) : (
                    title
                )}
            </Announcement>
            <div className={styles.hero}>
                <div className={styles.identity}>
                    <span className={styles.icon}>{icon}</span>
                    <div className={styles.main}>
                        <h2 id={titleId} className={styles.title}>
                            {title}
                        </h2>
                        <span className={styles.meta}>{meta}</span>
                    </div>
                </div>
                <div className={styles.amount}>
                    {amount ? (
                        <span className={isReversed ? styles.bigReversed : styles.big}>
                            {renderAmount(amount)}
                        </span>
                    ) : null}
                    {isReversed ? (
                        <span className={styles.secondary}>
                            {t(
                                expense
                                    ? 'event.expenseReversedDescription'
                                    : 'event.settlementReversedDescription',
                                { actor: currentEvent.actorSnapshot.displayName },
                            )}
                        </span>
                    ) : (
                        word
                    )}
                </div>
                <div className={styles.actions}>
                    <OpenLink activityId={activityId} isSettlement={!expense} />
                    {expense && !isReversed ? (
                        <PaneEditButton
                            parentEvent={originalEvent}
                            childEvents={history.events}
                            parentActivityId={activityId}
                            canChange={!history.hasInvalidEvents}
                        />
                    ) : null}
                </div>
            </div>

            {expense && shares.length > 0 ? (
                <>
                    <div className={styles.splitHead}>
                        {t('pane.split', {
                            mode: t(`subeventsSharingModes.${SHARING_MODE_KEYS[sharingMode]}`),
                            count: shares.length,
                        })}
                    </div>
                    <List className={styles.list}>
                        {shares.map(share => {
                            const isSelf = share.userId === user?.id;
                            const isPayer = share.userId === expense.payerId;

                            return (
                                <ListRow
                                    key={share.userId}
                                    leading={
                                        <Avatar
                                            name={share.displayName}
                                            seed={share.userId}
                                            size={32}
                                            decorative
                                        />
                                    }
                                    title={
                                        isSelf
                                            ? t('pane.you', { name: share.displayName })
                                            : share.displayName
                                    }
                                    titleWeight="regular"
                                    description={
                                        isPayer ? (
                                            <>
                                                {t('pane.paid')} {renderAmount(expense.amount)}
                                            </>
                                        ) : undefined
                                    }
                                    trailing={
                                        <span className={styles.share}>
                                            {renderAmount(share.shareAmount)}
                                        </span>
                                    }
                                />
                            );
                        })}
                    </List>
                </>
            ) : null}

            {/* Keyed by the entry: another selected row starts with More details closed. */}
            <details key={activityId} className={styles.more}>
                <summary className={styles.summary}>
                    {t('pane.moreDetails')}
                    <ChevronRightIcon className={styles.chevron} size={16} aria-hidden="true" />
                </summary>
                <dl className={styles.details}>
                    <dt>{t('pane.addedBy')}</dt>
                    <dd>
                        {t('pane.byAt', {
                            name: originalEvent.actorSnapshot.displayName,
                            time: formatTime(originalEvent),
                        })}
                    </dd>
                    {isEdited ? (
                        <>
                            <dt>{t('pane.lastEdit')}</dt>
                            <dd>
                                {t('pane.byAt', {
                                    name: currentEvent.actorSnapshot.displayName,
                                    time: formatTime(currentEvent),
                                })}
                            </dd>
                        </>
                    ) : null}
                    {isEdited &&
                    amount &&
                    originalAmount &&
                    !isSameAmount(originalAmount, amount) ? (
                        <>
                            <dt>{t('pane.change')}</dt>
                            <dd>
                                <Trans
                                    t={t}
                                    i18nKey="pane.amountChange"
                                    components={{
                                        from: renderAmount(originalAmount),
                                        to: renderAmount(amount),
                                    }}
                                />
                            </dd>
                        </>
                    ) : null}
                </dl>
            </details>
        </PaneCard>
    );
};

interface GroupUpdateDetailsProps {
    event: GroupActivityEvent;
    /** The pane's live region. */
    statusTarget: HTMLElement | null;
}

/** ACT-043: a selected group update shows what changed (ACT-042), as its event screen does. */
const GroupUpdateDetails = ({ event, statusTarget }: GroupUpdateDetailsProps) => {
    const { t } = useTranslation('activity');
    const titleId = useId();

    return (
        <PaneCard titleId={titleId}>
            <Announcement target={statusTarget}>{t('event.groupUpdatedTitle')}</Announcement>
            <h2 id={titleId} className={styles.visuallyHidden}>
                {t('event.groupUpdatedTitle')}
            </h2>
            <div className={styles.body}>
                <GroupUpdatedDetails event={event} />
            </div>
        </PaneCard>
    );
};

interface Props {
    /** The selected row; null shows the "select an activity" card. */
    selection: ActivitySelectionItem | null;
}

const PaneContent = ({ selection, statusTarget }: Props & { statusTarget: HTMLElement | null }) => {
    const { t } = useTranslation('activity');
    const titleId = useId();

    if (!selection) {
        return (
            <PaneCard titleId={titleId}>
                <div className={styles.head}>
                    <h2 id={titleId} className={styles.cardTitle}>
                        {t('pane.details')}
                    </h2>
                </div>
                <p className={styles.empty}>{t('pane.empty')}</p>
            </PaneCard>
        );
    }

    if (isGroupUpdatedEvent(selection.event)) {
        return <GroupUpdateDetails event={selection.event} statusTarget={statusTarget} />;
    }

    return (
        <LedgerDetails
            activityId={selection.activityId}
            statusTarget={statusTarget}
            isSettlement={isSettlementEvent(selection.event)}
        />
    );
};

/**
 * ACT-043 (#1235): the supporting pane of the desktop Activity page, list-detail: the details of
 * the row selected in the feed, or, with none, a card that asks to select one. Selecting moves
 * the pane's content, not the focus.
 */
const ActivityDetailsPane = ({ selection }: Props) => {
    // The live region stays mounted across every branch below, so a change of its text is announced.
    const [statusTarget, setStatusTarget] = useState<HTMLElement | null>(null);

    return (
        <>
            <div ref={setStatusTarget} role="status" className={styles.visuallyHidden} />
            <PaneContent selection={selection} statusTarget={statusTarget} />
        </>
    );
};

export { ActivityDetailsPane };
