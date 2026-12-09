import { create } from 'zustand';

import { DEFAULT_EXPENSE_CATEGORY } from 'constants/category';
import { EXPENSE_SPLIT_MODES } from 'constants/chipin';
import { type ExpenseDraft, recreatedEntryId } from 'entities/ledger';
import { getLocalUser } from 'helpers/localStorage';
import { parseAmountInput } from 'helpers/numbers';
import { getUnixTimestampInSec } from 'helpers/time';

import {
    type ExpenseModalCurrencyTarget,
    resolveExpenseModalCurrency,
} from './expenseModalCurrency';
import { applyExpensePatchToEdit } from './expenseModalEditMapping';
import {
    selectAllUsersSelected,
    selectIncludedUsers,
    selectInputFractionDigits,
    selectUsers,
} from './expenseModalSelectors';
import type {
    ExpenseModalDraft,
    ExpenseModalSource,
    ExpenseModalState,
    ExpenseModalStore,
    ExpenseParticipant,
    ExpenseTargetMode,
} from './expenseModalTypes';

export type {
    ExpenseModalCurrencyTarget,
    InputCurrencyCandidates,
    InputCurrencyResolution,
    InputCurrencySource,
} from './expenseModalCurrency';
export { resolveExpenseModalCurrency, resolveInputCurrency } from './expenseModalCurrency';
export type {
    ExpenseModalContext,
    ExpenseModalDraft,
    ExpenseModalEditContext,
    ExpenseModalEditInitialization,
    ExpenseModalFriend,
    ExpenseModalGroup,
    ExpenseModalMode,
    ExpenseModalOpenOptions,
    ExpenseModalSource,
    ExpenseModalState,
    ExpenseModalStore,
    ExpenseParticipant,
    ExpenseTargetMode,
} from './expenseModalTypes';

const EMPTY_SOURCE: ExpenseModalSource = {
    context: 'dashboard',
    currentUser: null,
    defaultCurrency: null,
    defaultCategory: DEFAULT_EXPENSE_CATEGORY,
    skipCategory: false,
    groups: [],
    knownFriends: [],
};

const INITIAL_EXPENSE_MODAL_STATE: ExpenseModalState = {
    isOpened: false,
    mode: 'create',
    openingContext: undefined,
    openingFriendId: undefined,
    openingParticipantIds: undefined,
    source: EMPTY_SOURCE,
    targetMode: 'group',
    groupId: '',
    selectedFriendId: '',
    description: '',
    amount: '',
    date: 0,
    currency: '',
    isCurrencyManuallyEdited: false,
    category: DEFAULT_EXPENSE_CATEGORY,
    paidById: '',
    splitMode: EXPENSE_SPLIT_MODES.EQUAL,
    percentShares: {},
    amountShares: {},
    shareWeights: {},
    includedParticipantIds: {},
    isPercentManuallyEdited: false,
    editContext: null,
    clientEntryId: null,
    ownerId: null,
    isSubmitAttempted: false,
    isAmountTouched: false,
    recreatedOpId: null,
};

// `crypto.randomUUID` needs a secure context and a recent browser; without it there is no id (the
// online path never sends one).
const newClientEntryId = (): string | null =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : null;

const getDefaultFriendId = (source: ExpenseModalSource) => {
    if (
        source.preferredFriendId &&
        source.knownFriends.some(friend => friend.id === source.preferredFriendId)
    ) {
        return source.preferredFriendId;
    }

    return source.knownFriends[0]?.id ?? '';
};

// EXP-073: the automatic currency of a new expense follows its target; a picked one stays.
const getAutomaticCurrency = (
    state: Pick<ExpenseModalState, 'currency' | 'isCurrencyManuallyEdited'>,
    source: ExpenseModalSource,
    target: ExpenseModalCurrencyTarget,
): string =>
    // A direct target without a friend (deselected) keeps the automatic currency it had.
    state.isCurrencyManuallyEdited || (target.targetMode === 'friends' && !target.selectedFriendId)
        ? state.currency
        : resolveExpenseModalCurrency(source, target).currency;

const samePreference = (a?: string | null, b?: string | null): boolean =>
    (a ?? null) === (b ?? null);

/**
 * The stored source with the preferences of the live one (EXP-073): the default currency, the
 * overall last selected currency, and that of each stored group and friend the live source has.
 * The stored source itself when nothing changed.
 */
const refreshPreferences = (
    stored: ExpenseModalSource,
    live: ExpenseModalSource,
): ExpenseModalSource => {
    const liveGroups = new Map(live.groups.map(group => [group.id, group]));
    const liveFriends = new Map(live.knownFriends.map(friend => [friend.id, friend]));
    let isChanged =
        stored.defaultCurrency !== live.defaultCurrency ||
        !samePreference(stored.lastSelectedCurrency, live.lastSelectedCurrency);
    const refresh = <Item extends { lastSelectedCurrency?: string | null }>(
        item: Item,
        liveItem: Item | undefined,
    ): Item => {
        if (!liveItem || samePreference(item.lastSelectedCurrency, liveItem.lastSelectedCurrency)) {
            return item;
        }
        isChanged = true;
        return { ...item, lastSelectedCurrency: liveItem.lastSelectedCurrency ?? null };
    };
    const groups = stored.groups.map(group => refresh(group, liveGroups.get(group.id)));
    const knownFriends = stored.knownFriends.map(friend =>
        refresh(friend, liveFriends.get(friend.id)),
    );

    return isChanged
        ? {
              ...stored,
              defaultCurrency: live.defaultCurrency,
              lastSelectedCurrency: live.lastSelectedCurrency ?? null,
              groups,
              knownFriends,
          }
        : stored;
};

const createUserValues = <Value extends string | boolean>(
    users: ExpenseParticipant[],
    value: Value,
): Record<string, Value> => Object.fromEntries(users.map(user => [user.id, value]));

const createEqualPercentages = (users: ExpenseParticipant[]) => {
    if (users.length === 0) {
        return {};
    }

    const percentage = Math.floor(100 / users.length);
    const remainder = 100 - percentage * users.length;

    return Object.fromEntries(
        users.map((user, index) => [
            user.id,
            String(index === 0 ? percentage + remainder : percentage),
        ]),
    );
};

/**
 * GRP-064: the viewer and the preferred members of a group expense opened from a member's menu,
 * for the opened group only (`defaultGroupId`); null (all members) without a preselection, for
 * another group, or when the viewer or every preferred member is not in the group.
 */
const getPreselectedGroupParticipantIds = (
    state: ExpenseModalState,
    members: ExpenseParticipant[],
): Set<string> | null => {
    const { currentUser, defaultGroupId, preferredParticipantIds } = state.source;

    if (
        state.targetMode !== 'group' ||
        !currentUser ||
        !preferredParticipantIds?.length ||
        state.groupId !== defaultGroupId
    ) {
        return null;
    }

    const memberIds = new Set(members.map(member => member.id));
    const preferredIds = preferredParticipantIds.filter(
        id => id !== currentUser.id && memberIds.has(id),
    );

    return memberIds.has(currentUser.id) && preferredIds.length > 0
        ? new Set([currentUser.id, ...preferredIds])
        : null;
};

const getSplitDefaults = (state: ExpenseModalState) => {
    const members = selectUsers(state);
    const preselectedIds = getPreselectedGroupParticipantIds(state, members);
    const includedParticipantIds =
        state.targetMode === 'group'
            ? preselectedIds
                ? Object.fromEntries(
                      members.map(member => [member.id, preselectedIds.has(member.id)]),
                  )
                : createUserValues(members, true)
            : Object.fromEntries(
                  members.map(member => [
                      member.id,
                      member.id === state.source.currentUser?.id ||
                          member.id === state.selectedFriendId,
                  ]),
              );
    const includedMembers = members.filter(member => includedParticipantIds[member.id]);
    const paidById =
        state.targetMode === 'friends' || preselectedIds
            ? (state.source.currentUser?.id ?? members[0]?.id ?? '')
            : (members[0]?.id ?? '');

    return {
        paidById,
        percentShares: createEqualPercentages(includedMembers),
        amountShares: createUserValues(members, '0'),
        shareWeights: createUserValues(members, '1'),
        includedParticipantIds,
        isPercentManuallyEdited: false,
    };
};

const getPercentShares = (
    state: ExpenseModalState,
    includedParticipantIds = state.includedParticipantIds,
    splitMode = state.splitMode,
) => {
    if (splitMode !== EXPENSE_SPLIT_MODES.PERCENT || state.isPercentManuallyEdited) {
        return state.percentShares;
    }

    return createEqualPercentages(
        selectIncludedUsers({
            ...state,
            includedParticipantIds,
        }),
    );
};

const getDefaultGroupId = (source: ExpenseModalSource): string => {
    const requestedGroup = source.defaultGroupId
        ? source.groups.find(group => group.id === source.defaultGroupId)
        : undefined;

    // A group page uses only its own group: one missing from the list is waited for, never
    // replaced by another group.
    if (source.context === 'group') {
        return source.defaultGroupId ? (requestedGroup?.id ?? '') : (source.groups[0]?.id ?? '');
    }

    const usableGroup =
        (requestedGroup && requestedGroup.members.length >= 2 ? requestedGroup : undefined) ??
        source.groups.find(group => group.members.length >= 2);

    return usableGroup?.id ?? requestedGroup?.id ?? source.groups[0]?.id ?? '';
};

const getInitializedState = (source: ExpenseModalSource): ExpenseModalState => {
    const groupId = getDefaultGroupId(source);
    const targetMode: ExpenseTargetMode =
        source.context === 'friends' ||
        (source.context === 'dashboard' &&
            source.knownFriends.length > 0 &&
            !source.groups.some(group => group.members.length >= 2))
            ? 'friends'
            : 'group';
    const selectedFriendId = getDefaultFriendId(source);
    const state: ExpenseModalState = {
        ...INITIAL_EXPENSE_MODAL_STATE,
        isOpened: true,
        mode: 'create',
        openingContext: source.context === 'friends' ? 'friends' : undefined,
        openingFriendId: source.preferredFriendId,
        openingParticipantIds: source.preferredParticipantIds,
        source,
        clientEntryId: newClientEntryId(),
        ownerId: source.currentUser?.id ?? getLocalUser()?.id ?? null,
        targetMode,
        groupId,
        selectedFriendId,
        currency: resolveExpenseModalCurrency(source, { targetMode, groupId, selectedFriendId })
            .currency,
        category: source.skipCategory ? '' : source.defaultCategory,
        date: getUnixTimestampInSec(),
    };

    return {
        ...state,
        ...getSplitDefaults(state),
    };
};

// Spec 04 §2.11 item 4 (04-2d): `app/pwa/expenseDraftReload.ts` saves the open draft to
// session storage before an app reload (an `onBeforeAppReload` callback; `editContext.original`
// holds `Money`, so it uses a bigint-safe codec) and restores it at startup through `restoreDraft`.
// A restored create draft waits here for the `initialize` of the modal that opens on mount.
let pendingCreateDraft: ExpenseModalDraft | null = null;

// KB NET-009 (#1140): the new expense "Add as new" opened, waiting for the `initialize` of the
// modal that opens on mount (as a restored create draft does).
let pendingCreatePrefill: ExpenseDraft | null = null;

// KB NET-009 (M1): the prefill of the open "Add as new" form (while `recreatedOpId` is set). Late
// groups or friends never replace its payer, participants or split.
let recreatePrefill: ExpenseDraft | null = null;

/** The prefill's payer, participants and split: what a late group or friends load keeps. */
const prefilledSplit = ({ payerId, participantIds, sharingMode }: ExpenseDraft) => ({
    payerId,
    participantIds,
    sharingMode,
});

/** The friend of a direct prefill: the participant who is not the viewer, else the payer. */
const prefilledFriendId = (source: ExpenseModalSource, prefill: ExpenseDraft): string =>
    prefill.participantIds.find(id => id !== source.currentUser?.id) ?? prefill.payerId;

/**
 * KB NET-009: a new expense on the prefill's target (its group, else the friend in it) with the
 * prefill's fields; everything else as a new expense opens.
 */
const getPrefilledState = (
    source: ExpenseModalSource,
    prefill: ExpenseDraft,
): ExpenseModalState => {
    const {
        preferredFriendId: _preferredFriendId,
        preferredParticipantIds: _preferredParticipantIds,
        ...rest
    } = source;
    const friendId = prefilledFriendId(source, prefill);
    const target: ExpenseModalSource = prefill.groupId
        ? { ...rest, context: 'group', defaultGroupId: prefill.groupId }
        : { ...rest, context: 'friends', preferredFriendId: friendId };
    const initialized = getInitializedState(target);

    return {
        // M1: the prefill's friend, also before the friends are loaded (never another friend).
        ...applyExpensePatchToEdit(
            prefill.groupId ? initialized : { ...initialized, selectedFriendId: friendId },
            prefill,
        ),
        date: prefill.date,
        isCurrencyManuallyEdited: true,
    };
};

export const useExpenseModalStore = create<ExpenseModalStore>((set, get) => ({
    ...INITIAL_EXPENSE_MODAL_STATE,
    open: options => {
        // GRP-064: an explicit preselection opens a new editor, never a create draft restored
        // before an app reload that no editor initialized yet.
        if (options?.participantIds) {
            pendingCreateDraft = null;
        }
        pendingCreatePrefill = null;
        recreatePrefill = null;
        set(state => ({
            ...state,
            isOpened: true,
            mode: 'create',
            editContext: null,
            isSubmitAttempted: false,
            isAmountTouched: false,
            openingContext: options?.context,
            openingFriendId: options?.friendId,
            openingParticipantIds: options?.participantIds,
            recreatedOpId: null,
        }));
    },
    openRecreate: (prefill, opId) => {
        pendingCreateDraft = null;
        pendingCreatePrefill = prefill;
        recreatePrefill = null;
        set(state => ({
            ...state,
            isOpened: true,
            mode: 'create',
            editContext: null,
            isSubmitAttempted: false,
            isAmountTouched: false,
            openingContext: undefined,
            openingFriendId: undefined,
            openingParticipantIds: undefined,
            recreatedOpId: opId,
        }));
    },
    close: () => {
        recreatePrefill = null;
        set(state => ({
            ...state,
            isOpened: false,
            isAmountTouched: false,
            openingContext: undefined,
            openingFriendId: undefined,
            openingParticipantIds: undefined,
            recreatedOpId: null,
        }));
    },
    setIsOpened: isOpened => {
        if (isOpened) {
            set(state => ({ ...state, isOpened: true }));
            return;
        }

        get().close();
    },
    initialize: source => {
        const restored = pendingCreateDraft;
        const prefill = pendingCreatePrefill;

        pendingCreateDraft = null;
        pendingCreatePrefill = null;
        recreatePrefill = prefill;
        if (prefill) {
            set(state => ({
                ...state,
                ...getPrefilledState(source, prefill),
                recreatedOpId: state.recreatedOpId,
                // #1274 S4 (R3 S-2): the entry id derived from the failed edit, so every save of
                // it (any tab, a reload) is one idempotent create (EXP-008).
                ...(state.recreatedOpId !== null && {
                    clientEntryId: recreatedEntryId(state.recreatedOpId),
                }),
            }));
            return;
        }
        set(state => ({
            ...state,
            ...getInitializedState(source),
            ...(restored
                ? {
                      ...restored,
                      source,
                      isOpened: true,
                      recreatedOpId: restored.recreatedOpId ?? null,
                  }
                : {}),
        }));
    },
    applyLateGroups: source => {
        set(state => {
            if (!state.isOpened || state.mode !== 'create') {
                return state;
            }

            // EXP-073: refreshed preferences (a reload after a create, a late self user or known
            // users) reach the stored source even when the groups are the same ones.
            const refreshed: ExpenseModalState = {
                ...state,
                source: refreshPreferences(state.source, source),
            };
            const storedGroupIds = new Set(state.source.groups.map(group => group.id));
            const hasNewGroups = source.groups.some(group => !storedGroupIds.has(group.id));
            // A friend target or a chosen group is the user's (or the opening's) choice: kept.
            const needsGroup = state.targetMode === 'group' && !state.groupId;
            // The group select lists the live groups: the store keeps the same list, so a group
            // picked later has its members.
            const withGroups: ExpenseModalState =
                hasNewGroups || needsGroup
                    ? {
                          ...refreshed,
                          source: {
                              ...refreshed.source,
                              groups: hasNewGroups ? source.groups : refreshed.source.groups,
                              // A modal opened on a group page keeps that page's group, even after
                              // a navigation away changed the source.
                              defaultGroupId:
                                  state.source.context === 'group'
                                      ? state.source.defaultGroupId
                                      : source.defaultGroupId,
                          },
                      }
                    : refreshed;
            const groupId = needsGroup ? getDefaultGroupId(withGroups.source) : '';

            // Nothing refreshed and no group or target to change: the draft stays as it is.
            if (!hasNewGroups && !groupId && refreshed.source === state.source) {
                return state;
            }

            // Nothing new to pick from: only the refreshed preferences are kept.
            const withTarget: ExpenseModalState = groupId
                ? { ...withGroups, groupId }
                : hasNewGroups
                  ? withGroups
                  : refreshed;
            const next: ExpenseModalState = {
                ...withTarget,
                // An untouched currency follows the newest data for the current target; a picked
                // one stays.
                currency: getAutomaticCurrency(state, withTarget.source, withTarget),
            };

            if (!groupId) {
                return next;
            }
            const withDefaults: ExpenseModalState = { ...next, ...getSplitDefaults(next) };

            // M1: the "Add as new" form gets its group late: its payer, participants and split
            // are the prefill's, not the group's defaults.
            return state.recreatedOpId !== null && recreatePrefill?.groupId === groupId
                ? applyExpensePatchToEdit(withDefaults, prefilledSplit(recreatePrefill))
                : withDefaults;
        });
    },
    applyLateKnownFriends: source => {
        set(state => {
            if (!state.isOpened || state.mode !== 'create') {
                return state;
            }

            const storedFriendIds = state.source.knownFriends.map(friend => friend.id);
            const isSameList =
                storedFriendIds.length === source.knownFriends.length &&
                source.knownFriends.every((friend, index) => friend.id === storedFriendIds[index]);

            if (isSameList) {
                return state;
            }

            const withFriends: ExpenseModalState = {
                ...state,
                source: { ...state.source, knownFriends: source.knownFriends },
            };
            // EXP-073: an untouched currency follows the friends' own preferences (the known users
            // are taken only here; `applyLateGroups` refreshes the stored ones).
            const withCurrency = (next: ExpenseModalState): ExpenseModalState => ({
                ...next,
                currency: getAutomaticCurrency(state, next.source, next),
            });

            if (state.targetMode !== 'friends') {
                return withFriends;
            }

            const isSelectedFriendKnown =
                state.selectedFriendId !== '' &&
                source.knownFriends.some(friend => friend.id === state.selectedFriendId);

            if (isSelectedFriendKnown) {
                // The chosen friend stays included (also when the stored list was empty, as in a
                // draft restored before the friends loaded); a newly known friend joins the list
                // unselected (EXP-006: exactly the current user and one friend).
                const storedIds = new Set(storedFriendIds);
                const currentUserId = state.source.currentUser?.id;

                return withCurrency({
                    ...withFriends,
                    includedParticipantIds: {
                        ...state.includedParticipantIds,
                        ...Object.fromEntries(
                            source.knownFriends
                                .filter(
                                    friend =>
                                        !storedIds.has(friend.id) &&
                                        friend.id !== state.selectedFriendId,
                                )
                                .map(friend => [friend.id, false]),
                        ),
                        ...(currentUserId ? { [currentUserId]: true } : {}),
                        [state.selectedFriendId]: true,
                    },
                });
            }

            // M1: the "Add as new" form keeps the prefill's friend (never another one) and its split.
            if (state.recreatedOpId !== null && recreatePrefill !== null) {
                return withFriends;
            }

            const next: ExpenseModalState = {
                ...withFriends,
                selectedFriendId: getDefaultFriendId(withFriends.source),
            };

            return withCurrency({ ...next, ...getSplitDefaults(next) });
        });
    },
    initializeEdit: initialization => {
        recreatePrefill = null;
        set(state => ({
            ...state,
            ...initialization,
            clientEntryId: null,
            recreatedOpId: null,
            ownerId: initialization.source.currentUser?.id ?? getLocalUser()?.id ?? null,
            isOpened: true,
            isCurrencyManuallyEdited: true,
            isSubmitAttempted: false,
            isAmountTouched: false,
            openingContext: undefined,
            openingFriendId: undefined,
            openingParticipantIds: undefined,
        }));
    },
    reset: () => {
        pendingCreateDraft = null;
        pendingCreatePrefill = null;
        recreatePrefill = null;
        set(state => ({
            ...state,
            ...INITIAL_EXPENSE_MODAL_STATE,
        }));
    },
    restoreDraft: draft => {
        pendingCreateDraft = draft.mode === 'create' ? draft : null;
        set(state => ({
            ...state,
            ...INITIAL_EXPENSE_MODAL_STATE,
            ...draft,
            source: draft.source ?? EMPTY_SOURCE,
            isOpened: true,
            // #1274 S4: a restored "Add as new" form still re-creates its failed edit.
            recreatedOpId: draft.recreatedOpId ?? null,
            // Transient press state never comes back from a stored draft.
            isSubmitAttempted: false,
            isAmountTouched: false,
        }));
    },
    setDescription: description => {
        set(state => ({ ...state, description }));
    },
    setAmount: amount => {
        set(state => ({ ...state, amount }));
    },
    attemptSubmit: () => {
        set(state => ({ ...state, isSubmitAttempted: true }));
    },
    markAmountTouched: () => {
        set(state => (state.isAmountTouched ? state : { ...state, isAmountTouched: true }));
    },
    setDate: date => {
        set(state => ({ ...state, date }));
    },
    setCurrency: currency => {
        set(state => ({
            ...state,
            currency,
            isCurrencyManuallyEdited: true,
        }));
    },
    setCategory: category => {
        set(state => ({ ...state, category }));
    },
    setPaidById: paidById => {
        set(state => ({ ...state, paidById }));
    },
    setTargetMode: targetMode => {
        set(state => {
            const selectedFriendId = state.selectedFriendId || getDefaultFriendId(state.source);

            return {
                ...state,
                targetMode,
                selectedFriendId,
                currency: getAutomaticCurrency(state, state.source, {
                    targetMode,
                    groupId: state.groupId,
                    selectedFriendId,
                }),
                ...getSplitDefaults({
                    ...state,
                    targetMode,
                    selectedFriendId,
                }),
            };
        });
    },
    setGroupId: groupId => {
        set(state => ({
            ...state,
            targetMode: 'group',
            groupId,
            currency: getAutomaticCurrency(state, state.source, {
                targetMode: 'group',
                groupId,
                selectedFriendId: state.selectedFriendId,
            }),
            ...getSplitDefaults({
                ...state,
                targetMode: 'group',
                groupId,
            }),
        }));
    },
    setSplitMode: splitMode => {
        set(state => ({
            ...state,
            splitMode,
            percentShares: getPercentShares(state, state.includedParticipantIds, splitMode),
        }));
    },
    // Kept for tests and compat: the UI calls `setAllParticipantsIncluded` (Select all, Clear
    // selection, #469).
    toggleAllParticipants: () => {
        get().setAllParticipantsIncluded(!selectAllUsersSelected(get()));
    },
    setAllParticipantsIncluded: isIncluded => {
        set(state => {
            const includedParticipantIds = createUserValues(selectUsers(state), isIncluded);

            return {
                ...state,
                includedParticipantIds,
                percentShares: getPercentShares(state, includedParticipantIds),
            };
        });
    },
    setParticipantIncluded: (participantId, isIncluded) => {
        set(state => {
            if (state.targetMode === 'friends') {
                if (
                    participantId === state.source.currentUser?.id ||
                    state.source.preferredFriendId
                ) {
                    return state;
                }

                const selectedFriendId = isIncluded ? participantId : '';
                const includedParticipantIds = Object.fromEntries(
                    selectUsers(state).map(member => [
                        member.id,
                        member.id === state.source.currentUser?.id ||
                            member.id === selectedFriendId,
                    ]),
                );
                return {
                    ...state,
                    selectedFriendId,
                    currency: getAutomaticCurrency(state, state.source, {
                        targetMode: 'friends',
                        groupId: state.groupId,
                        selectedFriendId,
                    }),
                    includedParticipantIds,
                    paidById: includedParticipantIds[state.paidById]
                        ? state.paidById
                        : (state.source.currentUser?.id ?? ''),
                    percentShares: getPercentShares(state, includedParticipantIds),
                };
            }

            const includedParticipantIds = {
                ...state.includedParticipantIds,
                [participantId]: isIncluded,
            };

            return {
                ...state,
                includedParticipantIds,
                shareWeights: isIncluded
                    ? {
                          ...state.shareWeights,
                          [participantId]: state.shareWeights[participantId] ?? '1',
                      }
                    : state.shareWeights,
                percentShares: getPercentShares(state, includedParticipantIds),
            };
        });
    },
    setSplitValue: (participantId, value) => {
        const splitMode = get().splitMode;

        if (splitMode === EXPENSE_SPLIT_MODES.PERCENT) {
            if (!/^\d{0,3}$/.test(value)) {
                return;
            }

            set(state => ({
                ...state,
                percentShares: {
                    ...state.percentShares,
                    [participantId]: value,
                },
                isPercentManuallyEdited: true,
            }));
            return;
        }

        if (splitMode === EXPENSE_SPLIT_MODES.AMOUNTS) {
            // Input is limited to the currency minor units (spec 03 §4.2 `parseMoneyInput`), or to
            // the digits the current text already has, so an edit-loaded value can be erased.
            const draft = get();
            const current = draft.amountShares[participantId];
            const parsedValue = parseAmountInput(
                value,
                selectInputFractionDigits(draft, current),
                current,
            );

            if (parsedValue === null) {
                return;
            }

            set(state => ({
                ...state,
                amountShares: {
                    ...state.amountShares,
                    [participantId]: parsedValue,
                },
            }));
            return;
        }

        if (splitMode === EXPENSE_SPLIT_MODES.SHARES && /^\d{0,4}$/.test(value)) {
            set(state => ({
                ...state,
                shareWeights: {
                    ...state.shareWeights,
                    [participantId]: value,
                },
            }));
        }
    },
}));
