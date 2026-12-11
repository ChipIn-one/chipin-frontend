import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { matchPath, useLocation } from 'react-router-dom';

import { EXPENSE_SUBMIT_BLOCKERS } from 'constants/chipin';
import { ROUTES } from 'constants/routes';
import {
    claimRecreatedOutboxOp,
    discardConflictDraft,
    discardRecreatedOutboxOp,
    isRecreatedEntryDeleted,
    RecreateClaimLostError,
    type RecreateClaimOutcome,
    recreatedEntryId,
    releaseRecreatedOutboxOp,
    reportConflictDraftFailure,
} from 'entities/ledger';
import { type SelfUserSettings, userDefaultCategory, userSkipCategory } from 'entities/users';
import { toast } from 'helpers/toast';
import { useGroups } from 'hooks/useGroupsList';
import { useKnownUsers } from 'hooks/useKnownUsers';
import {
    toastLedgerWriteError,
    useCreateExpense,
    useUpdateExpense,
} from 'hooks/useLedgerMutations';
import { useSelfUser, useUserSetting } from 'hooks/useSelfUser';
import { useConflictDraftStore } from 'store/conflictDraftStore';
import { useCreatedExpenseStore } from 'store/createdExpenseStore';
import {
    type ExpenseSubmitFeedback,
    selectExpensePayload,
    selectExpenseSubmitFeedback,
} from 'store/expenseModalSelectors';
import { type ExpenseModalSource, useExpenseModalStore } from 'store/expenseModalStore';
import { buildExpenseUpdateParams } from 'store/expenseModalUpdate';
import { selectLastGroupId, useUiPrefsStore } from 'store/ui-prefs';

import { recordExpenseFormTipSave } from './expenseFormTip';

export const useExpenseModalOpenChange = (isOpened: boolean, onOpenChange: () => void): void => {
    const previousIsOpened = useRef(false);

    useEffect(() => {
        const hasOpenStateChanged = previousIsOpened.current !== isOpened;
        previousIsOpened.current = isOpened;

        if (hasOpenStateChanged) {
            onOpenChange();
        }
    }, [isOpened, onOpenChange]);
};

interface ExpenseModalSourceOptions {
    context?: 'friends';
    friendId?: string;
    /** GRP-064: the group expense's preselected members (`ExpenseModalOpenOptions`). */
    participantIds?: string[];
}

interface ExpenseModalSubmitResult {
    isSubmitting: boolean;
    onSubmit: () => void;
}

/** The id of the editor's amount input: a blocked submit scrolls it into view (KB EXP-064). */
export const EXPENSE_AMOUNT_INPUT_ID = 'expense-modal-amount';

const getExpenseModalContext = (
    context: ExpenseModalSourceOptions['context'],
    pathname: string,
): ExpenseModalSource['context'] => {
    if (context === 'friends' || pathname === ROUTES.FRIENDS) {
        return 'friends';
    }

    if (pathname.startsWith(`${ROUTES.GROUP}/`) && !pathname.startsWith(`${ROUTES.GROUP_JOIN}/`)) {
        return 'group';
    }

    return 'dashboard';
};

// The settings' own default currency, without the app fallback: the starting currency tells the two
// apart (`resolveInputCurrency`, EXP-072).
const defaultCurrencySetting = (settings: SelfUserSettings | null): string | null =>
    settings?.defaultCurrency || null;

/** The group of a `/group/:groupId` path. */
const getRouteGroupId = (pathname: string): string | undefined =>
    matchPath({ path: `${ROUTES.GROUP}/:groupId`, end: true }, pathname)?.params.groupId;

export const useExpenseModalSource = ({
    context,
    friendId,
    participantIds,
}: ExpenseModalSourceOptions): ExpenseModalSource => {
    const location = useLocation();
    const user = useSelfUser();
    const { friends } = useKnownUsers();
    const defaultCurrency = useUserSetting(defaultCurrencySetting);
    const defaultCategory = useUserSetting(userDefaultCategory);
    const skipCategory = useUserSetting(userSkipCategory);

    const groups = useGroups();
    const selectedGroupId = useUiPrefsStore(selectLastGroupId);
    const openingContext = getExpenseModalContext(context, location.pathname);

    return useMemo(
        () => ({
            context: openingContext,
            currentUser: user,
            defaultCurrency,
            // The viewer's own preferences (EXP-072), never the shared ledger `lastUsedCurrency`.
            lastSelectedCurrency: user?.lastSelectedCurrency ?? null,
            defaultCategory,
            skipCategory,
            groups: groups.map(group => ({
                id: group.id,
                name: group.name,
                members: group.members.map(member => member.user),
                lastSelectedCurrency: group.lastSelectedCurrency ?? null,
            })),
            knownFriends:
                friends?.map(friend => ({
                    ...friend.user,
                    lastSelectedCurrency: friend.lastSelectedCurrency ?? null,
                })) ?? [],
            // On a group page only the opened group: not the last one, not the first loaded.
            defaultGroupId:
                openingContext === 'group'
                    ? getRouteGroupId(location.pathname)
                    : (selectedGroupId ?? groups[0]?.id),
            preferredFriendId: friendId,
            ...(participantIds ? { preferredParticipantIds: participantIds } : {}),
        }),
        [
            defaultCurrency,
            defaultCategory,
            friendId,
            friends,
            groups,
            location.pathname,
            openingContext,
            participantIds,
            selectedGroupId,
            skipCategory,
            user,
        ],
    );
};

/**
 * An unchanged edit opened on a conflict draft (§2.6): its blocker does not block the save, which
 * removes the draft.
 */
export const isUnchangedConflictDraft = (
    feedback: ExpenseSubmitFeedback,
    editedEntryId: string | undefined,
    openedDraftEntryId: string | null,
): boolean =>
    feedback.reason === EXPENSE_SUBMIT_BLOCKERS.UNCHANGED && openedDraftEntryId === editedEntryId;

export const useExpenseModalSubmit = (onClose: () => void): ExpenseModalSubmitResult => {
    const { t } = useTranslation('group');
    const client = useQueryClient();
    const { createExpense, isPending: isCreating } = useCreateExpense();
    const { updateExpense, isPending: isUpdating } = useUpdateExpense();
    // #1274 S4: an "Add as new" save from its claim until it settled; a second press meanwhile
    // does nothing (its own claim would find the first one's live).
    const isRecreatingRef = useRef(false);
    const [isRecreating, setIsRecreating] = useState(false);
    const isSubmitting = isCreating || isUpdating || isRecreating;

    const onSubmit = useCallback(() => {
        const state = useExpenseModalStore.getState();

        // KB EXP-064 (#1025): while a condition blocks it the primary is dimmed (`aria-disabled`)
        // but takes the press: it sends nothing and counts as a submit attempt, so the one
        // explanation of the first blocker shows (the amount below its field, any other in the
        // form-level status). The focus stays on the primary and the amount is only scrolled into
        // view: the keyboard opens only on the user's tap (#1123).
        // An unchanged edit opened on a conflict draft is not blocked: it removes the draft below.
        const feedback = selectExpenseSubmitFeedback(state);

        if (
            feedback &&
            !isUnchangedConflictDraft(
                feedback,
                state.editContext?.entryId,
                useConflictDraftStore.getState().openedEntryId,
            )
        ) {
            state.attemptSubmit();

            if (feedback.reason === EXPENSE_SUBMIT_BLOCKERS.AMOUNT) {
                document
                    .getElementById(EXPENSE_AMOUNT_INPUT_ID)
                    ?.scrollIntoView({ block: 'center' });
            }
            return;
        }

        const params = selectExpensePayload(state);

        if (!params) {
            return;
        }

        // A refusal (offline, an ended session) and a failed request alike: the modal stays open
        // with the form as it is, and only this session's own outcome is shown.
        const onMutationError = (error: unknown) => {
            toastLedgerWriteError(error, t('toasts:common.requestFailed'));
        };

        if (state.mode === 'edit' && state.editContext) {
            const { entryId } = state.editContext;
            const update = buildExpenseUpdateParams(state.editContext.original, params);
            // §2.6: the form opened on a conflict draft. A queued edit replaces the draft in its
            // own append write (`replacesConflictDraft`); an edit answered online (or nothing left
            // to change) removes it after.
            const isDraft = useConflictDraftStore.getState().openedEntryId === entryId;
            const settleDraft = (queued: boolean): void => {
                if (isDraft) {
                    useConflictDraftStore.getState().setOpened(null);
                }
                if (isDraft && !queued) {
                    void discardConflictDraft(entryId).catch(reportConflictDraftFailure);
                }
            };

            if (!update) {
                if (isDraft) {
                    settleDraft(false);
                    onClose();
                }
                return;
            }

            updateExpense({
                entryId,
                entry: update,
                groupId: state.editContext.groupId,
                parentActivityId: state.editContext.parentActivityId,
                replacesConflictDraft: isDraft,
                // KB NET-009: the outbox keeps the split as opened, for "Add as new".
                baseSplit: state.editContext.original,
            })
                .then(({ queued }) => {
                    settleDraft(queued);
                    onClose();
                    // A queued edit is not saved on the server yet: its toast is the outbox's (L5).
                    if (!queued) {
                        toast.success(t('toasts:expense.updated'));
                    }
                })
                .catch(onMutationError);
            return;
        }

        // #1180: the group page's Done sheet follows the user's own saved expense; the history it
        // waits for may arrive while this request is still in flight.
        const createdExpenses = useCreatedExpenseStore.getState();
        const groupId = params.groupId;
        // KB NET-009 (#1140): the failed edit this create adds back as new.
        const { recreatedOpId } = state;

        // #1274 S4: the failed edit is already added or discarded elsewhere: the form closes.
        const onRecreateGone = (): void => {
            toast.error(t('toasts:offline.recreateGone'));
            onClose();
        };

        const create = (outcome: RecreateClaimOutcome): Promise<void> => {
            // #1274 S4: nothing is created here. Another tab or window is adding the failed edit
            // (`taken`): the form stays open with the user's changes (R3 N-6), a later save finds
            // it added (`gone`) or free again. Already added or discarded (`gone`): it closes.
            if (outcome.status !== 'claimed') {
                if (outcome.status === 'taken') {
                    toast.error(t('toasts:offline.recreateTaken'));
                } else {
                    onRecreateGone();
                }
                return Promise.resolve();
            }
            const { claim } = outcome;

            if (groupId) {
                createdExpenses.startCreate(groupId);
            }

            // NET-009: the new expense is saved, queued or already added: the failed edit leaves
            // the outbox. L3: when it stays (refused, or the write failed), the toast says the
            // expense is saved and the old edit is still to discard, so it is not added twice.
            // R4 N-3, R5: `onDone` is the branch's own toast; when the failed edit stays, the
            // "discard the old change" toast shows instead (exactly one toast either way).
            const discardRecreated = (onDone?: () => void): void => {
                if (recreatedOpId === null) {
                    return;
                }
                const onNotDiscarded = (): void => {
                    toast.error(t('toasts:offline.recreatedNotDiscarded'));
                };

                void discardRecreatedOutboxOp(client, claim).then(isGone => {
                    if (isGone) {
                        onDone?.();
                    } else {
                        onNotDiscarded();
                    }
                }, onNotDiscarded);
            };

            // §2.7: the client entry id of this opening of the form; a repeated submit carries it.
            // #1274 S4: a queued create discards the claimed failed edit in its append write. R3
            // S-2: "Add as new" creates with the id derived from the failed edit (online too), so
            // a repeated create of it is the same create (EXP-008: 200 replay, 410 deleted since).
            return createExpense({
                expense: params,
                clientEntryId:
                    recreatedOpId !== null
                        ? recreatedEntryId(recreatedOpId)
                        : (state.clientEntryId ?? undefined),
                ...(claim && { recreates: claim }),
            })
                .then(({ queued, isDifferentReplay }) => {
                    // R4 SF-1: a 200 replay of the expense added earlier from this failed edit,
                    // stored with other values: nothing new was created, the stored one is to check.
                    if (isDifferentReplay) {
                        discardRecreated(() => {
                            toast.warning(t('toasts:offline.recreateReplayDiffers'));
                        });
                        createdExpenses.endCreate();
                        onClose();
                        return;
                    }
                    discardRecreated();
                    // KB USR-117: one more new expense saved on this device for the form tip.
                    recordExpenseFormTipSave(state.source.currentUser?.id);
                    onClose();
                    // A queued expense is not on the server yet: its toast is the outbox's (L5).
                    if (queued) {
                        // TODO(offline writes launch, VITE_FEATURE_OFFLINE_WRITES, 03-17): record
                        // the create when the outbox delivers it; the outbox has no delivery hook
                        // yet, so a queued first expense opens no Done sheet.
                        createdExpenses.endCreate();
                        return;
                    }
                    toast.success(
                        t(
                            recreatedOpId === null
                                ? 'toasts:expense.created'
                                : 'toasts:expense.recreated',
                        ),
                    );
                    if (groupId) {
                        createdExpenses.recordCreated(groupId);
                    }
                })
                .catch((error: unknown) => {
                    createdExpenses.endCreate();
                    // R3 S-2: the expense of this failed edit was added and deleted since (410 to
                    // a request that carried its id, R4 N-1): nothing is created again, the
                    // failed edit leaves; one toast says so (R4 N-3).
                    if (recreatedOpId !== null && isRecreatedEntryDeleted(error)) {
                        discardRecreated(() => {
                            toast.error(t('toasts:offline.recreateAlreadyAdded'));
                        });
                        onClose();
                        return;
                    }
                    // #1274 S4: nothing was created: the failed edit is offered again.
                    void releaseRecreatedOutboxOp(claim).catch(() => undefined);
                    // R3 N-1: the queued create's claim was lost: its toast says why; the form
                    // closes only once the failed edit is gone (R3 N-6).
                    if (error instanceof RecreateClaimLostError && error.reason === 'gone') {
                        onRecreateGone();
                        return;
                    }
                    onMutationError(error);
                });
        };

        if (recreatedOpId === null) {
            void create({ status: 'claimed', claim: null });
            return;
        }
        if (isRecreatingRef.current) {
            return;
        }
        isRecreatingRef.current = true;
        setIsRecreating(true);
        // #1274 S4: claim before create; a failed claim write creates nothing.
        void claimRecreatedOutboxOp(recreatedOpId)
            .then(create, () => {
                toast.error(t('toasts:offline.actionFailed'));
            })
            .finally(() => {
                isRecreatingRef.current = false;
                setIsRecreating(false);
            });
    }, [client, createExpense, onClose, t, updateExpense]);

    return {
        isSubmitting,
        onSubmit,
    };
};
