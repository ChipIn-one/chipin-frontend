import {
    EXPENSE_SPLIT_MODES,
    EXPENSE_SPLIT_STATUSES,
    EXPENSE_SUBMIT_BLOCKERS,
    type ExpenseSplitStatus,
    type ExpenseSubmitBlocker,
    MIN_GROUP_EXPENSE_PARTICIPANTS,
} from 'constants/chipin';
import type { ExpenseDraft, ExpenseDraftSharingMode } from 'entities/ledger';
import { canonicalDecimal } from 'entities/ledger';
import {
    abs,
    compare,
    type CurrencyCode,
    currencyCode,
    fromUnits,
    isApprox,
    isZero,
    LEDGER_SCALE,
    type MinorUnits,
    minorUnits,
    type Money,
    roundToMinor,
    sign,
    split as splitMoney,
    sub,
    toUnits,
} from 'shared/money';

import { resolveExpenseModalCurrency } from './expenseModalCurrency';
import type { ExpenseModalState, ExpenseParticipant } from './expenseModalTypes';
import { buildExpenseUpdateParams } from './expenseModalUpdate';

type AmountsBlocker =
    typeof EXPENSE_SUBMIT_BLOCKERS.AMOUNTS_UNDER | typeof EXPENSE_SUBMIT_BLOCKERS.AMOUNTS_OVER;

/** Assigned, total and |assigned − total| as exact `Money` (the Amounts blocker, the caption). */
export interface AmountsProgress {
    current: Money;
    required: Money;
    difference: Money;
}

/**
 * The first blocker of the submit. The Amounts blockers carry exact `Money`; the percent and
 * shares blockers carry their entered values (not money) as numbers.
 */
export type ExpenseSubmitFeedback =
    | ({ reason: AmountsBlocker } & AmountsProgress)
    | {
          reason: Exclude<ExpenseSubmitBlocker, AmountsBlocker>;
          current?: number;
          required?: number;
          difference?: number;
      };

const putCurrentUserFirst = (users: ExpenseParticipant[], currentUserId?: string) => {
    const otherUsers: ExpenseParticipant[] = [];
    let currentUser: ExpenseParticipant | undefined;

    for (const user of users) {
        if (user.id === currentUserId) {
            currentUser = user;
        } else {
            otherUsers.push(user);
        }
    }

    if (!currentUser) {
        return users;
    }

    return [currentUser, ...otherUsers];
};

const getDirectExpenseUsers = (state: ExpenseModalState) => {
    const currentUser = state.source.currentUser;

    if (!state.source.preferredFriendId) {
        return currentUser
            ? [currentUser, ...state.source.knownFriends]
            : state.source.knownFriends;
    }

    const selectedFriend = state.source.knownFriends.find(
        friend => friend.id === state.selectedFriendId,
    );

    return [currentUser, selectedFriend].filter((user): user is ExpenseParticipant =>
        Boolean(user),
    );
};

export const selectUsers = (state: ExpenseModalState) => {
    const users =
        state.targetMode === 'friends'
            ? getDirectExpenseUsers(state)
            : (state.source.groups.find(group => group.id === state.groupId)?.members ?? []);

    return putCurrentUserFirst(users, state.source.currentUser?.id);
};

export const selectIncludedUsers = (state: ExpenseModalState) => {
    const users = selectUsers(state);

    return users.filter(user => state.includedParticipantIds[user.id] !== false);
};

export const selectPayerUsers = (state: ExpenseModalState) =>
    state.targetMode === 'friends' ? selectIncludedUsers(state) : selectUsers(state);

const getPayerId = (state: ExpenseModalState, users: ExpenseParticipant[]) => {
    if (users.some(user => user.id === state.paidById)) {
        return state.paidById;
    }

    if (state.targetMode === 'friends' && state.source.currentUser) {
        return state.source.currentUser.id;
    }

    return users[0]?.id ?? '';
};

export const selectPayerId = (state: ExpenseModalState) =>
    getPayerId(state, selectPayerUsers(state));

// The share preview runs on `shared/money` (spec 03 §4.1, §4.4): ledger units of scale 4 and the
// backend's own `distributeAmount` (`split`), so each previewed share equals the `participantShares`
// the backend stores for the same request. Display numbers are `roundToMinor` of the exact shares.
// The backend takes amounts and share weights with at most 4 decimals ("must not have more than 4
// decimal places") and percentages with any (it only needs them to total exactly 100).
const MAX_PERCENT_SCALE = 30;
// Like the wire boundary (decimal(19,4)): at most 15 integer digits; non-negative.
const MAX_INTEGER_DIGITS = 15;
const DECIMAL_TEXT = /^(\d*)(?:\.(\d*))?$/;
const FALLBACK_CURRENCY = 'XXX';

const fractionDigits = (text: string | undefined): number =>
    DECIMAL_TEXT.exec((text ?? '').trim())?.[2]?.length ?? 0;

/** A non-negative decimal text as an integer at `scale` ("1.5", 4 → 15000n), or null. */
const parseScaled = (text: string | undefined, scale: number): bigint | null => {
    const match = DECIMAL_TEXT.exec((text ?? '').trim());
    const [, integer = '', fraction = ''] = match ?? [];

    if (
        !match ||
        integer + fraction === '' ||
        integer.length > MAX_INTEGER_DIGITS ||
        fraction.length > scale
    ) {
        return null;
    }

    return BigInt(`${integer || '0'}${fraction.padEnd(scale, '0')}`);
};

/** Empty input (a cleared field) counts as zero. */
const isBlank = (text: string | undefined): boolean => (text ?? '').trim() === '';

/** Zero when empty or unparseable; callers that validate check `parseScaled` themselves. */
const scaledOrZero = (text: string | undefined, scale: number): bigint =>
    parseScaled(text, scale) ?? 0n;

/**
 * Not money: a percent or weight split value, an integer at `scale`, as the decimal text `split`
 * takes as a weight and the payload carries (3333n, 2 → "33.33").
 */
const scaledToText = (value: bigint, scale: number): string => {
    const unit = 10n ** BigInt(scale);

    return scale === 0
        ? value.toString()
        : `${value / unit}.${(value % unit).toString().padStart(scale, '0')}`;
};

/**
 * Not money: a percent or weight split value (an integer at `scale`) as a display number for the
 * validation feedback, one rounding from its plain decimal text (spec 03 §4.3). Money stays
 * `Money` for `Amount`. Never on the write path: the payload is `Money` and decimal text
 * (`selectExpensePayload`).
 */
const splitValueToNumber = (value: bigint, scale: number): number =>
    Number(scaledToText(value, scale));

const percentTotal = (scale: number): bigint => 100n * 10n ** BigInt(scale);

const absValue = (value: bigint): bigint => (value < 0n ? -value : value);

/**
 * The money `Amount` renders with `precision = minorUnits`: the amount rounded to the currency
 * minor units (`roundToMinor`). A non-zero amount that rounds to zero is passed exactly, so it is
 * not shown as a settled 0: `Amount` renders it as "< 0.01 USD" ("< 1 JPY"), its own too-small
 * notation. Display only; `formatMoney`'s "< $0.01" comes when `Amount` moves to
 * `formatMoneyParts` (spec 03 §4.4).
 */
const toDisplayMoney = (money: Money): Money => {
    const rounded = roundToMinor(money);

    return isZero(rounded) ? money : rounded;
};

const isSameMoney = (a: Money, b: Money): boolean =>
    a.minor === b.minor && a.currency === b.currency && isApprox(a) === isApprox(b);

/**
 * `next`, or `previous` when it is the same amount: the display selectors run in `useShallow`,
 * which compares by reference, so an unchanged amount keeps its object from the previous split and
 * its component does not rerender (a number did this by value). The only memory is the previous
 * split (`cachedSplit`), replaced on every new state.
 */
const reuseMoney = (previous: Money | undefined, next: Money): Money =>
    previous && isSameMoney(previous, next) ? previous : next;

/**
 * Assigned, total and their difference, exact (shown with `precision={4}`): the one source of the
 * Amounts blocker message and the SplitEditor caption, so both show the same value. Equal values
 * keep the objects of `previous`.
 */
const getAmountsProgress = (
    previous: AmountsProgress | undefined,
    assigned: Money,
    total: Money,
): AmountsProgress => ({
    current: reuseMoney(previous?.current, assigned),
    required: reuseMoney(previous?.required, total),
    difference: reuseMoney(previous?.difference, abs(sub(assigned, total))),
});

/**
 * Not money: the progress bar ratio assigned / total in percent, the same double as the legacy
 * amounts gave (`units / 10⁴` is the correctly rounded decimal amount below 2^53 units).
 */
const progressPercentOf = (assigned: Money, total: Money): number => {
    const unit = 10 ** LEDGER_SCALE;

    return (Number(toUnits(assigned)) / unit / (Number(toUnits(total)) / unit)) * 100;
};

/** The expense currency; before one is chosen, 'XXX' (shares do not depend on it, only rounding). */
export const selectCurrencyCode = (state: ExpenseModalState): CurrencyCode => {
    try {
        return currencyCode(state.currency);
    } catch {
        return currencyCode(FALLBACK_CURRENCY);
    }
};

/** `precision` for the `Amount` that renders preview money: the currency minor units. */
export const selectAmountPrecision = (state: ExpenseModalState): MinorUnits =>
    minorUnits(selectCurrencyCode(state));

/**
 * Fraction digits a money input accepts: the currency minor units, or more while `current` already
 * has more (an edit-loaded scale-4 value, a currency switch), so such a value can still be erased.
 */
export const selectInputFractionDigits = (
    state: ExpenseModalState,
    current: string | undefined,
): number => Math.max(minorUnits(selectCurrencyCode(state)), fractionDigits(current));

/** The expense total as Money (zero when empty or not a decimal). */
const getTotalMoney = (state: ExpenseModalState): Money =>
    fromUnits(scaledOrZero(state.amount, LEDGER_SCALE), selectCurrencyCode(state));

/** The per-user values of the split mode as integers at one `scale`, and their sum. */
interface SplitValues {
    readonly scale: number;
    readonly byUserId: ReadonlyMap<string, bigint>;
    readonly total: bigint;
    /** Some non-empty value is not a decimal the backend accepts ("1e3", ".", > 4 decimals). */
    readonly hasInvalid: boolean;
}

const getSplitValues = (
    state: ExpenseModalState,
    includedUsers: readonly ExpenseParticipant[],
): SplitValues => {
    let texts: Record<string, string> = {};
    let scale = LEDGER_SCALE;

    switch (state.splitMode) {
        case EXPENSE_SPLIT_MODES.PERCENT:
            texts = state.percentShares;
            scale = Math.min(
                MAX_PERCENT_SCALE,
                Math.max(0, ...includedUsers.map(user => fractionDigits(texts[user.id]))),
            );
            break;
        case EXPENSE_SPLIT_MODES.AMOUNTS:
            texts = state.amountShares;
            break;
        case EXPENSE_SPLIT_MODES.SHARES:
            texts = state.shareWeights;
            break;
        case EXPENSE_SPLIT_MODES.EQUAL:
            break;
    }

    const byUserId = new Map<string, bigint>();
    let total = 0n;
    let hasInvalid = false;

    for (const user of includedUsers) {
        const text = texts[user.id];
        const value = parseScaled(text, scale);

        hasInvalid ||= value === null && !isBlank(text);
        byUserId.set(user.id, value ?? 0n);
        total += value ?? 0n;
    }

    return { scale, byUserId, total, hasInvalid };
};

/** `money × percent / 100`, floored to a ledger unit: a percentage split that is not 100 % in total. */
const percentOf = (money: Money, percent: bigint, scale: number): Money =>
    fromUnits((toUnits(money) * percent) / percentTotal(scale), money.currency);

/**
 * The share of every included user (backend `ShareCalculationStrategies.kt`): AUTO splits by
 * weights '1', SHARES by the weights, PERCENTAGE by the percentages (when they total exactly 100),
 * EXACT takes the entered amounts. An invalid split previews what it can: zero shares without a
 * positive weight, `total × p / 100` per user when the percentages do not total 100.
 */
const getShares = (
    state: ExpenseModalState,
    total: Money,
    includedUsers: readonly ExpenseParticipant[],
    values: SplitValues,
): Map<string, Money> => {
    const zero = fromUnits(0n, total.currency);
    const valueOf = (userId: string) => values.byUserId.get(userId) ?? 0n;
    // `includedUsers` is the order of the payload's `participantIds`: the tie-break order.
    const byWeights = (weight: (userId: string) => string) => {
        const shares = splitMoney(
            total,
            includedUsers.map(user => ({ userId: user.id, weight: weight(user.id) })),
        );

        return new Map(includedUsers.map((user, index) => [user.id, shares[index] ?? zero]));
    };
    const byWeightValues = () => byWeights(userId => scaledToText(valueOf(userId), values.scale));

    if (includedUsers.length === 0) {
        return new Map();
    }

    switch (state.splitMode) {
        case EXPENSE_SPLIT_MODES.EQUAL:
            return byWeights(() => '1');
        case EXPENSE_SPLIT_MODES.SHARES:
            return values.total > 0n
                ? byWeightValues()
                : new Map(includedUsers.map(user => [user.id, zero]));
        case EXPENSE_SPLIT_MODES.PERCENT:
            return values.total === percentTotal(values.scale)
                ? byWeightValues()
                : new Map(
                      includedUsers.map(user => [
                          user.id,
                          percentOf(total, valueOf(user.id), values.scale),
                      ]),
                  );
        case EXPENSE_SPLIT_MODES.AMOUNTS:
            return new Map(
                includedUsers.map(user => [user.id, fromUnits(valueOf(user.id), total.currency)]),
            );
    }
};

const getSplitStatus = (assigned: Money, total: Money): ExpenseSplitStatus => {
    const difference = compare(assigned, total);

    if (difference === 0) {
        return EXPENSE_SPLIT_STATUSES.EXACT;
    }

    return difference < 0 ? EXPENSE_SPLIT_STATUSES.UNDER : EXPENSE_SPLIT_STATUSES.OVER;
};

const getAssigned = (
    state: ExpenseModalState,
    total: Money,
    includedUserCount: number,
    values: SplitValues,
): Money => {
    const zero = fromUnits(0n, total.currency);

    if (includedUserCount === 0) {
        return zero;
    }

    switch (state.splitMode) {
        case EXPENSE_SPLIT_MODES.EQUAL:
            return total;
        case EXPENSE_SPLIT_MODES.SHARES:
            return values.total > 0n ? total : zero;
        case EXPENSE_SPLIT_MODES.PERCENT:
            return values.total === percentTotal(values.scale)
                ? total
                : percentOf(total, values.total, values.scale);
        case EXPENSE_SPLIT_MODES.AMOUNTS:
            return fromUnits(values.total, total.currency);
    }
};

const isSplitValid = (state: ExpenseModalState, total: Money, values: SplitValues): boolean => {
    if (values.hasInvalid) {
        return false;
    }

    switch (state.splitMode) {
        case EXPENSE_SPLIT_MODES.EQUAL:
            return true;
        case EXPENSE_SPLIT_MODES.PERCENT:
            return values.total === percentTotal(values.scale);
        case EXPENSE_SPLIT_MODES.AMOUNTS:
            // The backend compares with `compareTo`: the sum must equal the amount exactly.
            return values.total === toUnits(total);
        case EXPENSE_SPLIT_MODES.SHARES:
            return values.total > 0n;
    }
};

/** The display `Money` of a split: rounded amounts for `Amount`, exact Amounts progress. */
interface SplitDisplay {
    readonly zero: Money;
    readonly assigned: Money;
    readonly total: Money;
    readonly yourShare: Money;
    readonly shares: ReadonlyMap<string, Money>;
    readonly amountsProgress: AmountsProgress;
    readonly enteredAmountsProgress: AmountsProgress;
}

/** The split of `state`; `previous` is the display of the previous split, for reference reuse. */
const calculateSplit = (state: ExpenseModalState, previous: SplitDisplay | undefined) => {
    const users = selectUsers(state);
    const includedUsers: ExpenseParticipant[] = [];
    const total = getTotalMoney(state);
    const currentUserId = state.source.currentUser?.id;
    const includedUserIds = new Set<string>();
    const userIds: string[] = [];
    const usersById = new Map<string, ExpenseParticipant>();
    let directFriend: ExpenseParticipant | undefined;

    for (const user of users) {
        userIds.push(user.id);
        usersById.set(user.id, user);

        if (state.includedParticipantIds[user.id] === false) {
            continue;
        }

        includedUsers.push(user);
        includedUserIds.add(user.id);

        if (user.id !== currentUserId) {
            directFriend = user;
        }
    }

    const isDirectExpenseReady =
        state.targetMode !== 'friends' ||
        (includedUsers.length === 2 &&
            Boolean(currentUserId && includedUserIds.has(currentUserId)));
    const zero = fromUnits(0n, total.currency);
    const values = getSplitValues(state, includedUsers);
    const shares = getShares(state, total, includedUsers, values);
    const assigned = isDirectExpenseReady
        ? getAssigned(state, total, includedUsers.length, values)
        : zero;
    const yourShare =
        isDirectExpenseReady && currentUserId ? (shares.get(currentUserId) ?? zero) : zero;
    // Display `Money` is made once per split (the split is cached per state) and reuses the equal
    // objects of the previous split, so selectors that return it keep the same references and
    // `useShallow` sees no change.
    const display: SplitDisplay = {
        zero: reuseMoney(previous?.zero, zero),
        assigned: reuseMoney(previous?.assigned, toDisplayMoney(assigned)),
        total: reuseMoney(previous?.total, toDisplayMoney(total)),
        yourShare: reuseMoney(previous?.yourShare, toDisplayMoney(yourShare)),
        shares: new Map(
            Array.from(shares, ([userId, share]) => [
                userId,
                reuseMoney(previous?.shares.get(userId), toDisplayMoney(share)),
            ]),
        ),
        amountsProgress: getAmountsProgress(previous?.amountsProgress, assigned, total),
        enteredAmountsProgress: getAmountsProgress(
            previous?.enteredAmountsProgress,
            fromUnits(values.total, total.currency),
            total,
        ),
    };

    return {
        includedUsers,
        total,
        display,
        assigned,
        shares,
        yourShare,
        values,
        status: getSplitStatus(assigned, total),
        isReady: isDirectExpenseReady,
        progressPercent: sign(total) > 0 ? progressPercentOf(assigned, total) : 0,
        isValid: isSplitValid(state, total, values),
        includedUserIds,
        directFriend,
        userIds,
        users,
        usersById,
    };
};

let cachedSplitState: ExpenseModalState | undefined;
let cachedSplit: ReturnType<typeof calculateSplit> | undefined;

const getSplit = (state: ExpenseModalState) => {
    if (cachedSplitState === state && cachedSplit) {
        return cachedSplit;
    }

    cachedSplitState = state;
    cachedSplit = calculateSplit(state, cachedSplit?.display);

    return cachedSplit;
};

export const selectUserIds = (state: ExpenseModalState) => getSplit(state).userIds;

export const selectExpenseParticipant = (state: ExpenseModalState, userId: string) =>
    getSplit(state).usersById.get(userId);

export const selectAllUsersSelected = (state: ExpenseModalState) => {
    const users = selectUsers(state);

    return users.length > 0 && users.every(user => state.includedParticipantIds[user.id] !== false);
};

export const selectUserAmount = (state: ExpenseModalState, userId: string): Money => {
    const { display } = getSplit(state);

    return display.shares.get(userId) ?? display.zero;
};

/** One previewed share, in the order of the request body's `participantIds`. */
export interface PreviewShare {
    readonly userId: string;
    readonly share: Money;
}

/**
 * The exact share preview at ledger scale 4: what the backend will store as `participantShares`
 * for the payload this form submits (same participants, order, sharing mode and weights).
 */
export interface SharePreview {
    readonly total: Money;
    readonly assigned: Money;
    readonly yourShare: Money;
    readonly status: ExpenseSplitStatus;
    readonly isValid: boolean;
    readonly shares: readonly PreviewShare[];
}

export const selectSharePreview = (state: ExpenseModalState): SharePreview => {
    const split = getSplit(state);
    const zero = fromUnits(0n, split.total.currency);

    return {
        total: split.total,
        assigned: split.assigned,
        yourShare: split.yourShare,
        status: split.status,
        isValid: split.isValid,
        shares: split.includedUsers.map(user => ({
            userId: user.id,
            share: split.shares.get(user.id) ?? zero,
        })),
    };
};

export const selectIsUserLocked = (state: ExpenseModalState, userId: string) =>
    state.targetMode === 'friends' &&
    (Boolean(state.source.preferredFriendId) || userId === state.source.currentUser?.id);

export const selectIsDirectExpense = (state: ExpenseModalState) =>
    state.targetMode === 'friends' && getSplit(state).users.length === 2;

const isDirectExpenseValid = (
    state: ExpenseModalState,
    split: ReturnType<typeof getSplit>,
    payerId: string,
) => {
    if (state.targetMode !== 'friends') {
        return true;
    }

    const currentUserId = state.source.currentUser?.id;

    return (
        Boolean(currentUserId) &&
        split.includedUsers.length === 2 &&
        split.includedUserIds.size === 2 &&
        Boolean(currentUserId && split.includedUserIds.has(currentUserId)) &&
        split.includedUserIds.has(payerId) &&
        Boolean(
            split.directFriend &&
            state.source.knownFriends.some(
                knownFriend => knownFriend.id === split.directFriend?.id,
            ),
        )
    );
};

/** The previewed share of the non-payer of a valid direct expense (what they will owe), or null. */
const getDirectNonPayerShare = (
    state: ExpenseModalState,
    split: ReturnType<typeof getSplit>,
    payerId: string,
): Money | null => {
    if (
        state.targetMode !== 'friends' ||
        sign(split.total) <= 0 ||
        !split.isValid ||
        !isDirectExpenseValid(state, split, payerId)
    ) {
        return null;
    }

    const [first, second] = split.includedUsers;

    if (!first || !second) {
        return null;
    }

    return split.shares.get(payerId === first.id ? second.id : first.id) ?? null;
};

const toPayloadCurrency = (state: ExpenseModalState): CurrencyCode | null => {
    try {
        return currencyCode(state.currency);
    } catch {
        return null;
    }
};

const getSubmitState = (state: ExpenseModalState) => {
    const split = getSplit(state);
    const payerId = getPayerId(
        state,
        state.targetMode === 'friends' ? split.includedUsers : split.users,
    );
    const nonPayerShare = getDirectNonPayerShare(state, split, payerId);
    const hasNoDebt = nonPayerShare !== null && isZero(nonPayerShare);
    const isDirectValid = isDirectExpenseValid(state, split, payerId);
    const hasValidCurrency = toPayloadCurrency(state) !== null;
    const isDisabled =
        !hasValidCurrency ||
        hasNoDebt ||
        sign(split.total) <= 0 ||
        !payerId ||
        (state.targetMode === 'group' && !state.groupId) ||
        (state.targetMode === 'group' && split.users.length < MIN_GROUP_EXPENSE_PARTICIPANTS) ||
        !isDirectValid ||
        split.includedUsers.length === 0 ||
        !split.isValid;

    return { isDisabled, hasNoDebt, hasValidCurrency, isDirectValid, payerId, split };
};

export const selectShouldShowSelfOnlyCallout = (state: ExpenseModalState): boolean => {
    const { hasNoDebt, payerId } = getSubmitState(state);
    return hasNoDebt && payerId === state.source.currentUser?.id;
};

export const selectShouldShowOtherDirectZeroDebtWarning = (state: ExpenseModalState): boolean => {
    const { hasNoDebt, payerId } = getSubmitState(state);
    return hasNoDebt && payerId !== state.source.currentUser?.id;
};

export const selectIsSubmitDisabled = (state: ExpenseModalState) => {
    const { isDisabled } = getSubmitState(state);

    if (isDisabled) {
        return true;
    }

    if (state.mode !== 'edit' || !state.editContext) {
        return false;
    }

    const payload = selectExpensePayload(state);

    return (
        payload === null || buildExpenseUpdateParams(state.editContext.original, payload) === null
    );
};

/**
 * KB EXP-067: a new direct expense with no mutual known user to pick. The editor shows one empty
 * state (an invite) in place of the payer and split controls and of the submit feedback.
 */
export const selectIsDirectExpenseWithoutFriend = (state: ExpenseModalState): boolean =>
    state.mode === 'create' &&
    state.targetMode === 'friends' &&
    state.source.knownFriends.length === 0;

/**
 * KB EXP-067: the group the no-friend empty state offers instead, '' when none: the chosen group
 * if it can take an expense (two or more members), else the first such group. Only where the
 * editor can switch its target (the dashboard's Group/Friends control).
 */
export const selectDirectExpenseFallbackGroupId = (state: ExpenseModalState): string => {
    if (state.source.context !== 'dashboard') {
        return '';
    }

    const eligibleGroups = state.source.groups.filter(
        group => group.members.length >= MIN_GROUP_EXPENSE_PARTICIPANTS,
    );

    return (
        (eligibleGroups.find(group => group.id === state.groupId) ?? eligibleGroups[0])?.id ?? ''
    );
};

export const selectExpenseSubmitFeedback = (
    state: ExpenseModalState,
): ExpenseSubmitFeedback | null => {
    // KB EXP-067 / EXP-064: the no-friend empty state is the one explanation.
    if (selectIsDirectExpenseWithoutFriend(state)) {
        return null;
    }

    const { split, payerId, hasNoDebt, hasValidCurrency, isDirectValid } = getSubmitState(state);

    if (sign(split.total) <= 0) {
        return { reason: EXPENSE_SUBMIT_BLOCKERS.AMOUNT };
    }

    if (state.targetMode === 'group' && !state.groupId) {
        return { reason: EXPENSE_SUBMIT_BLOCKERS.TARGET };
    }

    if (
        (state.targetMode === 'group' && split.users.length < MIN_GROUP_EXPENSE_PARTICIPANTS) ||
        !isDirectValid ||
        split.includedUsers.length === 0
    ) {
        return { reason: EXPENSE_SUBMIT_BLOCKERS.PARTICIPANTS };
    }

    if (!payerId) {
        return { reason: EXPENSE_SUBMIT_BLOCKERS.PAYER };
    }

    if (!split.isValid) {
        const { scale, total, hasInvalid } = split.values;

        if (hasInvalid) {
            return { reason: EXPENSE_SUBMIT_BLOCKERS.INVALID_VALUE };
        }

        if (state.splitMode === EXPENSE_SPLIT_MODES.PERCENT) {
            return {
                reason:
                    total < percentTotal(scale)
                        ? EXPENSE_SUBMIT_BLOCKERS.PERCENT_UNDER
                        : EXPENSE_SUBMIT_BLOCKERS.PERCENT_OVER,
                current: splitValueToNumber(total, scale),
                required: 100,
                difference: splitValueToNumber(absValue(total - percentTotal(scale)), scale),
            };
        }

        if (state.splitMode === EXPENSE_SPLIT_MODES.AMOUNTS) {
            const progress = split.display.enteredAmountsProgress;

            return {
                reason:
                    compare(progress.current, progress.required) < 0
                        ? EXPENSE_SUBMIT_BLOCKERS.AMOUNTS_UNDER
                        : EXPENSE_SUBMIT_BLOCKERS.AMOUNTS_OVER,
                ...progress,
            };
        }

        return {
            reason: EXPENSE_SUBMIT_BLOCKERS.SHARES,
            current: splitValueToNumber(total, scale),
        };
    }

    if (!hasValidCurrency) {
        return { reason: EXPENSE_SUBMIT_BLOCKERS.CURRENCY };
    }

    if (hasNoDebt) {
        return { reason: EXPENSE_SUBMIT_BLOCKERS.NO_DEBT };
    }

    return selectIsSubmitDisabled(state) ? { reason: EXPENSE_SUBMIT_BLOCKERS.UNCHANGED } : null;
};

// The payload carries the same parsed values the preview split, never a double: EXACT
// amounts as `Money`, percents and weights as their shortest decimal text.
const getPayloadParticipants = (
    state: ExpenseModalState,
    split: ReturnType<typeof getSplit>,
    currency: CurrencyCode,
): { participantIds: string[]; sharingMode: ExpenseDraftSharingMode } => {
    const participantIds = split.includedUsers.map(user => user.id);
    const valueOf = (userId: string) => split.values.byUserId.get(userId) ?? 0n;
    const decimals = () =>
        Object.fromEntries(
            participantIds.map(userId => {
                const text = scaledToText(valueOf(userId), split.values.scale);

                return [userId, canonicalDecimal(text) ?? text];
            }),
        );

    switch (state.splitMode) {
        case EXPENSE_SPLIT_MODES.PERCENT:
            return {
                participantIds,
                sharingMode: { type: 'PERCENTAGE', percentageShares: decimals() },
            };
        case EXPENSE_SPLIT_MODES.AMOUNTS:
            return {
                participantIds,
                sharingMode: {
                    type: 'EXACT',
                    customShares: Object.fromEntries(
                        participantIds.map(userId => [
                            userId,
                            fromUnits(valueOf(userId), currency),
                        ]),
                    ),
                },
            };
        case EXPENSE_SPLIT_MODES.SHARES:
            return { participantIds, sharingMode: { type: 'SHARES', shares: decimals() } };
        case EXPENSE_SPLIT_MODES.EQUAL:
            return { participantIds, sharingMode: { type: 'AUTO' } };
    }
};

/**
 * The expense the form submits, built from `Money` (the amount and EXACT shares are the ledger
 * units the preview split); null while the form cannot be submitted or has no valid currency.
 */
export const selectExpensePayload = (
    state: ExpenseModalState,
    date = state.date,
): ExpenseDraft | null => {
    const { isDisabled, payerId, split } = getSubmitState(state);
    const currency = toPayloadCurrency(state);

    if (isDisabled || !currency) {
        return null;
    }

    const { participantIds, sharingMode } = getPayloadParticipants(state, split, currency);

    return {
        ...(state.targetMode === 'group' ? { groupId: state.groupId } : {}),
        description: state.description,
        amount: fromUnits(toUnits(split.total), currency),
        date,
        payerId,
        participantIds,
        category: state.category || null,
        sharingMode,
    };
};

const getValueStatus = (value: bigint, required: bigint): ExpenseSplitStatus => {
    if (value === required) {
        return EXPENSE_SPLIT_STATUSES.EXACT;
    }

    return value < required ? EXPENSE_SPLIT_STATUSES.UNDER : EXPENSE_SPLIT_STATUSES.OVER;
};

/**
 * The split totals for display (the SplitEditor progress line, #1012). `assignedExactAmount`,
 * `totalExactAmount` and `remainderAmount` (|assigned − total|) are the exact values of the Amounts
 * blocker message (`getAmountsProgress`); `isReady` is false for a direct expense that is not
 * exactly the viewer and one friend (nothing is assigned then). The percent and share fields are
 * the entered values of their mode (not money), meaningful only in that mode.
 */
export const selectSplitSummary = (state: ExpenseModalState) => {
    const split = getSplit(state);
    const { scale, total } = split.values;
    const requiredPercent = percentTotal(scale);
    const { display } = split;

    return {
        assignedAmount: display.assigned,
        totalAmount: display.total,
        assignedExactAmount: display.amountsProgress.current,
        totalExactAmount: display.amountsProgress.required,
        remainderAmount: display.amountsProgress.difference,
        status: split.status,
        isReady: split.isReady,
        progressPercent: split.progressPercent,
        yourShareAmount: display.yourShare,
        percentStatus: getValueStatus(total, requiredPercent),
        percentCurrent: splitValueToNumber(total, scale),
        percentDifference: splitValueToNumber(absValue(total - requiredPercent), scale),
        shareCount: splitValueToNumber(total, scale),
    };
};

/** The source of an automatic expense currency that the editor names (KB EXP-074). */
export type ExpenseCurrencySourceNote = 'group' | 'friend' | 'global' | 'default';

/**
 * The source of the currency of a new expense while it is automatic (EXP-073), from the one
 * EXP-072 resolver: null after a manual pick, in edit mode, for the app's fallback, for a direct
 * target without a friend, and when the stored currency is not the one the resolver gives (a
 * restored draft), so a note never names a source the currency did not come from.
 */
export const selectCurrencySourceNote = (
    state: ExpenseModalState,
): ExpenseCurrencySourceNote | null => {
    if (
        state.mode !== 'create' ||
        state.isCurrencyManuallyEdited ||
        (state.targetMode === 'friends' && !state.selectedFriendId)
    ) {
        return null;
    }

    const { currency, source } = resolveExpenseModalCurrency(state.source, state);

    if (currency !== state.currency) {
        return null;
    }

    switch (source) {
        case 'context':
            return state.targetMode === 'friends' ? 'friend' : 'group';
        case 'global':
        case 'default':
            return source;
        case 'fallback':
            return null;
    }
};
