import type { SelfUser, ThemeName, UserRole, UserSettings } from 'api/chipin.types';
import { DEFAULT_EXPENSE_CATEGORY } from 'constants/category';
import { DEFAULT_CURRENCY_CODE } from 'constants/currencies';
import {
    LS_KEY_AUTH_SESSION_HINT,
    LS_KEY_EXPENSE_MORE_OPTIONS,
    LS_KEY_INVITE_SHARED_GROUPS,
    LS_KEY_JOINED_BANNER_DISMISSED,
    LS_KEY_KEPT_OUTBOX_USERS,
    type LS_KEY_LOCALE,
    LS_KEY_PWA_INSTALL,
    LS_KEY_SIDEBAR_COLLAPSED,
    type LS_KEY_SW_UPDATE_DISMISSED_AT,
    type LS_KEY_SW_WAITING_SINCE,
    type LS_KEY_THEME,
    LS_KEY_USER,
    lsKeyEarlySupporterPromo,
    lsKeyExpenseFormTip,
    lsKeyOnboardingPending,
    type SS_KEY_EXPENSE_DRAFT,
    type SS_KEY_ROUTE_CHUNK_RELOAD,
} from 'constants/localstorage';

export interface LocalUser {
    /** The signed-in user: picks the per-user query cache before `users/self` loads (spec 03 §1.5). */
    id?: string;
    role?: UserRole;
    settings: UserSettings;
}

/** The settings that outlive a sign-out or an account switch (invariant 12). */
type DisplaySettings = Pick<UserSettings, 'language' | 'theme'>;

/**
 * What `LS_KEY_USER` holds: a signed-in user's full settings, or only `DisplaySettings` after a
 * sign-out or an account switch. `getLocalUser` fills the missing settings with their defaults.
 */
interface StoredLocalUser extends Omit<LocalUser, 'settings'> {
    settings: UserSettings | DisplaySettings;
}

const pickDisplaySettings = ({ language, theme }: DisplaySettings): DisplaySettings => ({
    language,
    theme,
});

// The stored user is validated on read (invariant 6) by a hand-written reader, not zod: this
// module is on the landing path (theme, language), and zod would add ~15 KB gz (zod/mini) to
// ~23 KB gz (zod) to what the landing loads. Lenient per field: a user stored by an older build
// that lacks a field, or has an unknown value, keeps every valid field, so the landing
// language/theme survive (fallbacks below). An invalid `id`/`role` is dropped; only a structurally
// broken record (not an object, no `settings` object) reads as absent.
type UnknownRecord = Partial<Record<string, unknown>>;

const isRecord = (value: unknown): value is UnknownRecord =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const stringOr = (value: unknown, fallback: string): string =>
    typeof value === 'string' ? value : fallback;

const booleanOr = (value: unknown, fallback: boolean): boolean =>
    typeof value === 'boolean' ? value : fallback;

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.find(option => option === value) ?? fallback;

const TIME_FORMATS = ['12h', '24h'] as const;
const THEMES = ['light', 'dark', 'system'] as const;
const SEXES = ['male', 'female'] as const;
const ROLES = ['USER', 'ADMIN'] as const;

// The fallbacks are the ones the app already applies to a missing setting: the default currency
// and category constants and the `users-store` selectors (`selectUserSettings(s)?.x ?? …`, where a
// missing `timeFormat` reads as 12h). One exception: language `''` (unset; locale detection
// decides) instead of the selector's `'en'`, so the landing locale is not forced.
const parseUserSettings = (value: UnknownRecord): UserSettings => ({
    defaultCurrency: stringOr(value.defaultCurrency, DEFAULT_CURRENCY_CODE),
    defaultCategory: stringOr(value.defaultCategory, DEFAULT_EXPENSE_CATEGORY),
    timeFormat: oneOf(value.timeFormat, TIME_FORMATS, '12h'),
    language: stringOr(value.language, ''),
    theme: oneOf(value.theme, THEMES, 'system'),
    simplifyDebts: booleanOr(value.simplifyDebts, true),
    skipCategory: booleanOr(value.skipCategory, false),
    soloModeByDefault: booleanOr(value.soloModeByDefault, false),
    saveGroupExpensesToSolo: booleanOr(value.saveGroupExpensesToSolo, false),
    sex: oneOf(value.sex, SEXES, 'male'),
});

const parseLocalUser = (value: unknown): LocalUser | null => {
    if (!isRecord(value) || !isRecord(value.settings)) {
        return null;
    }
    const id = typeof value.id === 'string' && value.id !== '' ? value.id : undefined;
    const role = ROLES.find(option => option === value.role);

    return {
        ...(id === undefined ? {} : { id }),
        ...(role === undefined ? {} : { role }),
        settings: parseUserSettings(value.settings),
    };
};

type StorageSchema = {
    [LS_KEY_AUTH_SESSION_HINT]: boolean;
    [LS_KEY_USER]: StoredLocalUser;
    [LS_KEY_LOCALE]: string;
    [LS_KEY_THEME]: ThemeName;
    [LS_KEY_SW_UPDATE_DISMISSED_AT]: number;
    [LS_KEY_SW_WAITING_SINCE]: number;
    [LS_KEY_KEPT_OUTBOX_USERS]: string[];
    [LS_KEY_EXPENSE_MORE_OPTIONS]: boolean;
    [LS_KEY_INVITE_SHARED_GROUPS]: string[];
    [LS_KEY_JOINED_BANNER_DISMISSED]: string[];
    [LS_KEY_PWA_INSTALL]: PwaInstallRecord;
    [LS_KEY_SIDEBAR_COLLAPSED]: boolean;
};

type StorageKey = keyof StorageSchema;

const LocalStorage = {
    get<K extends StorageKey>(key: K, fallback: StorageSchema[K]): StorageSchema[K] {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) {
                return fallback;
            }
            return JSON.parse(raw) as StorageSchema[K];
        } catch {
            return fallback;
        }
    },

    set<K extends StorageKey>(key: K, value: StorageSchema[K]): void {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            // ignore write errors (storage full, private mode, etc.)
        }
    },

    remove(key: StorageKey): void {
        try {
            localStorage.removeItem(key);
        } catch {
            // ignore
        }
    },

    clear(): void {
        try {
            localStorage.clear();
        } catch {
            // ignore
        }
    },

    getRaw(key: StorageKey): string | null {
        try {
            return localStorage.getItem(key);
        } catch {
            return null;
        }
    },

    /** Like `getRaw`, but `undefined` when the storage cannot be read (blocked, no storage). */
    tryGetRaw(key: StorageKey): string | null | undefined {
        try {
            return localStorage.getItem(key);
        } catch {
            return undefined;
        }
    },

    /** Writes the value as is, not as JSON: the theme key holds the raw theme name (the format saved before 05-3). */
    setRaw(key: typeof LS_KEY_THEME, value: ThemeName): void {
        try {
            localStorage.setItem(key, value);
        } catch {
            // ignore write errors (storage full, private mode, etc.)
        }
    },
};

type SessionStorageKey = typeof SS_KEY_EXPENSE_DRAFT | typeof SS_KEY_ROUTE_CHUNK_RELOAD;

// sessionStorage holds raw text only: its readers decode and validate it themselves (the expense
// draft restore: bigint codec + zod; the flags compare with '1'). Blocked or full storage is
// ignored like above.
const SessionStorage = {
    getRaw(key: SessionStorageKey): string | null {
        try {
            return sessionStorage.getItem(key);
        } catch {
            return null;
        }
    },

    /** False when the write failed (storage blocked or full); the caller may fall back. */
    setRaw(key: SessionStorageKey, value: string): boolean {
        try {
            sessionStorage.setItem(key, value);
            return true;
        } catch {
            return false;
        }
    },

    remove(key: SessionStorageKey): void {
        try {
            sessionStorage.removeItem(key);
        } catch {
            // ignore
        }
    },
};

const getStorageValue = <T>(key: StorageKey): T | null => {
    try {
        const raw = localStorage.getItem(key);

        if (!raw) {
            return null;
        }

        return JSON.parse(raw) as T;
    } catch {
        LocalStorage.remove(key);
        return null;
    }
};

const toLocalUser = (user: Pick<SelfUser, 'id' | 'role' | 'settings'>): LocalUser => {
    return {
        id: user.id,
        role: user.role,
        settings: user.settings,
    };
};

const getLocalUser = (): LocalUser | null => {
    return parseLocalUser(getStorageValue<unknown>(LS_KEY_USER));
};

// The user of this tab (spec 03 §1.5): it picks the tab's QueryClient. Read from `LocalUser.id` on
// first use, then changed only by this tab's own writes (`saveLocalUser`, `clearLocalUserIdentity`):
// another tab that switches the shared `LocalUser` does not move this tab onto that user's cache,
// so no `storage` listener. Once read or written, a cleared id (a sign-out) stays cleared.
let tabUserId: string | undefined;
let isTabUserIdKnown = false;
const tabUserIdListeners = new Set<() => void>();

const setTabUserId = (userId: string | undefined): void => {
    if (isTabUserIdKnown && tabUserId === userId) {
        return;
    }
    tabUserId = userId;
    isTabUserIdKnown = true;
    tabUserIdListeners.forEach(listener => {
        listener();
    });
};

/** The signed-in (or last) user of this tab; undefined after a sign-out or before any sign-in. */
const getTabUserId = (): string | undefined => {
    if (!isTabUserIdKnown) {
        tabUserId = getLocalUser()?.id;
        isTabUserIdKnown = true;
    }
    return tabUserId;
};

/** Calls `listener` when this tab's user changes; returns the unsubscribe. */
const subscribeTabUserId = (listener: () => void): (() => void) => {
    tabUserIdListeners.add(listener);
    return () => {
        tabUserIdListeners.delete(listener);
    };
};

/** Tests only: forget this tab's user, the next read takes `LocalUser.id` again. */
const resetTabUserId = (): void => {
    tabUserId = undefined;
    isTabUserIdKnown = false;
};

/** Writes the cached user; its `id` becomes this tab's user. */
const saveLocalUser = (user: StoredLocalUser) => {
    LocalStorage.set(LS_KEY_USER, user);
    setTabUserId(user.id);
};

// Drop only the cached role; settings (language/theme) must survive. The `id` stays (spec 03
// §1.5: session expiry keeps the user's cache), and so does this tab's user.
const clearLocalUserRole = () => {
    const localUser = getLocalUser();

    if (localUser) {
        LocalStorage.set(
            LS_KEY_USER,
            localUser.id === undefined
                ? { settings: localUser.settings }
                : { id: localUser.id, settings: localUser.settings },
        );
    }
};

// KB EXP-075: the More options choice belongs to the signed-in person; it goes at sign-out and at
// an account switch.
const clearExpenseMoreOptionsOpen = (): void => {
    LocalStorage.remove(LS_KEY_EXPENSE_MORE_OPTIONS);
};

// Sign-out (spec 03 §1.5, invariant 12): only `{ settings: { language, theme } }` remains, the
// landing language/theme; a signed-out reader gets the defaults for the rest. This tab has no user
// from now on. The person's
// More options choice of the expense editor (KB EXP-075) goes too.
const clearLocalUserIdentity = () => {
    const localUser = getLocalUser();

    if (localUser) {
        LocalStorage.set(LS_KEY_USER, { settings: pickDisplaySettings(localUser.settings) });
    }
    clearExpenseMoreOptionsOpen();
    setTabUserId(undefined);
};

// Only a stored JSON `true` is a hint (spec 03 §1.6: the offline cold start checks `=== true`).
const hasAuthSessionHint = (): boolean => {
    return LocalStorage.getRaw(LS_KEY_AUTH_SESSION_HINT) === 'true';
};

const setAuthSessionHint = (hasSession: boolean): boolean => {
    if (hasSession) {
        try {
            localStorage.setItem(LS_KEY_AUTH_SESSION_HINT, JSON.stringify(true));
            return localStorage.getItem(LS_KEY_AUTH_SESSION_HINT) === 'true';
        } catch {
            return false;
        }
    }

    try {
        localStorage.removeItem(LS_KEY_AUTH_SESSION_HINT);
    } catch {
        try {
            localStorage.setItem(LS_KEY_AUTH_SESSION_HINT, JSON.stringify(false));
        } catch {
            return false;
        }
    }

    try {
        return localStorage.getItem(LS_KEY_AUTH_SESSION_HINT) !== 'true';
    } catch {
        return false;
    }
};

// Spec 03 §1.5 (03-16a part C): the users whose data a refresh switch detached from this tab but
// whose non-empty (or unreadable) outbox it kept in IndexedDB. Ids only; the next sign-out or
// account switch counts and deletes their data, a sign-in of one of them takes it off the list.
// Validated on read: anything but a list of non-empty strings reads as empty.
const getKeptOutboxUsers = (): string[] => {
    const value = getStorageValue<unknown>(LS_KEY_KEPT_OUTBOX_USERS);

    return Array.isArray(value)
        ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id !== ''))]
        : [];
};

const setKeptOutboxUsers = (userIds: readonly string[]): void => {
    if (userIds.length === 0) {
        LocalStorage.remove(LS_KEY_KEPT_OUTBOX_USERS);
    } else {
        LocalStorage.set(LS_KEY_KEPT_OUTBOX_USERS, [...new Set(userIds)]);
    }
};

const addKeptOutboxUser = (userId: string): void => {
    setKeptOutboxUsers([...getKeptOutboxUsers(), userId]);
};

const removeKeptOutboxUsers = (userIds: readonly string[]): void => {
    const kept = getKeptOutboxUsers();

    if (kept.some(id => userIds.includes(id))) {
        setKeptOutboxUsers(kept.filter(id => !userIds.includes(id)));
    }
};

// KB EXP-075: the last open or closed choice of the new-expense More options on this device. Only a
// stored JSON `true` reads as open; anything else (absent, unreadable, another value) is closed.
const getExpenseMoreOptionsOpen = (): boolean =>
    getStorageValue<unknown>(LS_KEY_EXPENSE_MORE_OPTIONS) === true;

const setExpenseMoreOptionsOpen = (isOpen: boolean): void => {
    LocalStorage.set(LS_KEY_EXPENSE_MORE_OPTIONS, isOpen);
};

/** #1213: at most this many groups are kept, the most recently shared last. */
const INVITE_SHARED_GROUPS_LIMIT = 50;

// #1213: the groups whose invite link was shared or copied on this device. Validated on read:
// anything but a list of non-empty strings reads as empty.
const getInviteSharedGroups = (): string[] => {
    const value = getStorageValue<unknown>(LS_KEY_INVITE_SHARED_GROUPS);

    return Array.isArray(value)
        ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id !== ''))]
        : [];
};

/**
 * Writes the list (deduplicated, the last `INVITE_SHARED_GROUPS_LIMIT`, the one place of that cap);
 * an empty list removes the key. Returns the list as written.
 */
const setInviteSharedGroups = (groupIds: readonly string[]): string[] => {
    const unique = [...new Set(groupIds)].slice(-INVITE_SHARED_GROUPS_LIMIT);

    if (unique.length === 0) {
        LocalStorage.remove(LS_KEY_INVITE_SHARED_GROUPS);
    } else {
        LocalStorage.set(LS_KEY_INVITE_SHARED_GROUPS, unique);
    }
    return unique;
};

/**
 * KB USR-037: the early supporter promo of one user on this device. `pending` until the promo is
 * shown, then `seen` for good. The place in the promo (`position` of `limit`) is kept when the
 * server gave it, for the Premium detail in Settings (USR-039).
 */
interface EarlySupporterPromoRecord {
    status: 'pending' | 'seen';
    position?: number;
    limit?: number;
}

const isPositiveInteger = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value > 0;

// Validated on read (invariant 6): anything but a known status reads as absent; a place out of
// range is dropped, the status stays.
const parseEarlySupporterPromo = (value: unknown): EarlySupporterPromoRecord | null => {
    if (!isRecord(value) || (value.status !== 'pending' && value.status !== 'seen')) {
        return null;
    }
    const { position, limit } = value;
    const hasPlace = isPositiveInteger(position) && isPositiveInteger(limit) && position <= limit;

    return hasPlace ? { status: value.status, position, limit } : { status: value.status };
};

/** The user's promo record; null when absent, undefined when the storage cannot be read. */
const getEarlySupporterPromo = (userId: string): EarlySupporterPromoRecord | null | undefined => {
    try {
        const raw = localStorage.getItem(lsKeyEarlySupporterPromo(userId));
        return raw === null ? null : parseEarlySupporterPromo(JSON.parse(raw));
    } catch (error) {
        // A blocked storage is unknown (no promo); an unreadable value is absent.
        return error instanceof SyntaxError ? null : undefined;
    }
};

/** False when the write failed (storage blocked or full). */
const setEarlySupporterPromo = (userId: string, record: EarlySupporterPromoRecord): boolean => {
    try {
        localStorage.setItem(lsKeyEarlySupporterPromo(userId), JSON.stringify(record));
        return true;
    } catch {
        return false;
    }
};

/** Invariant 12: the user's promo record goes with the rest of their data (sign-out, switch). */
const clearEarlySupporterPromo = (userId: string): void => {
    try {
        localStorage.removeItem(lsKeyEarlySupporterPromo(userId));
    } catch {
        // ignore
    }
};

/** KB USR-117: the new-expense form tip of one user on this device. */
interface ExpenseFormTipRecord {
    /** New expenses this user saved on this device while the tip was counting. */
    savedCount: number;
    /** The tip was closed with its ×: hidden for good on this device. */
    isDismissed: boolean;
}

const EMPTY_EXPENSE_FORM_TIP: ExpenseFormTipRecord = { savedCount: 0, isDismissed: false };

// Validated on read (invariant 6): an invalid count reads as 0, anything but `true` as not closed.
const parseExpenseFormTip = (value: unknown): ExpenseFormTipRecord => {
    if (!isRecord(value)) {
        return EMPTY_EXPENSE_FORM_TIP;
    }
    const { savedCount, isDismissed } = value;

    return {
        savedCount:
            typeof savedCount === 'number' && Number.isInteger(savedCount) && savedCount > 0
                ? savedCount
                : 0,
        isDismissed: isDismissed === true,
    };
};

/** The user's tip record; an absent, unreadable or blocked value reads as a fresh record. */
const getExpenseFormTip = (userId: string): ExpenseFormTipRecord => {
    try {
        const raw = localStorage.getItem(lsKeyExpenseFormTip(userId));
        return raw === null ? EMPTY_EXPENSE_FORM_TIP : parseExpenseFormTip(JSON.parse(raw));
    } catch {
        return EMPTY_EXPENSE_FORM_TIP;
    }
};

const setExpenseFormTip = (userId: string, record: ExpenseFormTipRecord): void => {
    try {
        localStorage.setItem(lsKeyExpenseFormTip(userId), JSON.stringify(record));
    } catch {
        // ignore write errors (storage full, private mode, etc.)
    }
};

/** Invariant 12: the user's tip record goes with the rest of their data (sign-out, switch). */
const clearExpenseFormTip = (userId: string): void => {
    try {
        localStorage.removeItem(lsKeyExpenseFormTip(userId));
    } catch {
        // ignore
    }
};

/**
 * KB USR-110: the "onboarding pending" mark of one user on this device. Validated on read
 * (invariant 6): only a stored JSON `true` is pending; absent, unreadable or blocked reads as not.
 */
const getOnboardingPending = (userId: string): boolean => {
    try {
        const raw = localStorage.getItem(lsKeyOnboardingPending(userId));
        return raw !== null && JSON.parse(raw) === true;
    } catch {
        return false;
    }
};

const setOnboardingPending = (userId: string): void => {
    try {
        localStorage.setItem(lsKeyOnboardingPending(userId), JSON.stringify(true));
    } catch {
        // ignore write errors (storage full, private mode, etc.)
    }
};

/**
 * KB USR-114: only a saved step 1 removes the mark. The sign-out cleanup deliberately does not
 * (USR-110, the one exception to invariant 12).
 */
const clearOnboardingPending = (userId: string): void => {
    try {
        localStorage.removeItem(lsKeyOnboardingPending(userId));
    } catch {
        // ignore
    }
};

/**
 * #1133 (KB USR-100, USR-103): the install suggestion on this device. Times are epoch ms.
 * `dismissCount` counts the dismissals of the Home card (×, a cancelled install dialog, closed
 * iOS steps); `dismissedAt` is the last one.
 */
interface PwaInstallRecord {
    expenseSavedAt?: number;
    firstSeenAt?: number;
    dismissCount: number;
    dismissedAt?: number;
}

const EMPTY_PWA_INSTALL_RECORD: PwaInstallRecord = { dismissCount: 0 };

const isTime = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;

// Validated on read (invariant 6), field by field: an invalid time is dropped, an invalid count
// reads as no dismissal; anything but an object reads as empty.
const parsePwaInstallRecord = (value: unknown): PwaInstallRecord => {
    if (!isRecord(value)) {
        return EMPTY_PWA_INSTALL_RECORD;
    }
    const { expenseSavedAt, firstSeenAt, dismissCount, dismissedAt } = value;
    const count =
        typeof dismissCount === 'number' && Number.isInteger(dismissCount) && dismissCount > 0
            ? dismissCount
            : 0;

    return {
        ...(isTime(expenseSavedAt) ? { expenseSavedAt } : {}),
        ...(isTime(firstSeenAt) ? { firstSeenAt } : {}),
        dismissCount: count,
        ...(count > 0 && isTime(dismissedAt) ? { dismissedAt } : {}),
    };
};

const getPwaInstallRecord = (): PwaInstallRecord =>
    parsePwaInstallRecord(getStorageValue<unknown>(LS_KEY_PWA_INSTALL));

const setPwaInstallRecord = (record: PwaInstallRecord): void => {
    LocalStorage.set(LS_KEY_PWA_INSTALL, record);
};

/** #1289: at most this many groups are kept, the most recently closed last. */
const JOINED_BANNER_DISMISSED_LIMIT = 50;

// #1289 (Q6): the groups whose "someone joined" banner was closed on this device. Validated on
// read: anything but a list of non-empty strings reads as empty.
const getJoinedBannerDismissedGroups = (): string[] => {
    const value = getStorageValue<unknown>(LS_KEY_JOINED_BANNER_DISMISSED);

    return Array.isArray(value)
        ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id !== ''))]
        : [];
};

/**
 * Writes the list (deduplicated, the last `JOINED_BANNER_DISMISSED_LIMIT`); an empty list removes
 * the key. Returns the list as written.
 */
const setJoinedBannerDismissedGroups = (groupIds: readonly string[]): string[] => {
    const unique = [...new Set(groupIds)].slice(-JOINED_BANNER_DISMISSED_LIMIT);

    if (unique.length === 0) {
        LocalStorage.remove(LS_KEY_JOINED_BANNER_DISMISSED);
    } else {
        LocalStorage.set(LS_KEY_JOINED_BANNER_DISMISSED, unique);
    }
    return unique;
};

// KB DSH-033 (#419): the desktop side navigation choice of this device, read synchronously before
// the first render. Only a stored JSON `true` is collapsed; anything else (absent, unreadable,
// another value) is the default, expanded. The sign-out cleanup does not remove it.
const getSidebarCollapsed = (): boolean =>
    getStorageValue<unknown>(LS_KEY_SIDEBAR_COLLAPSED) === true;

const setSidebarCollapsed = (isCollapsed: boolean): void => {
    LocalStorage.set(LS_KEY_SIDEBAR_COLLAPSED, isCollapsed);
};

export {
    addKeptOutboxUser,
    clearEarlySupporterPromo,
    clearExpenseFormTip,
    clearExpenseMoreOptionsOpen,
    clearLocalUserIdentity,
    clearLocalUserRole,
    clearOnboardingPending,
    getEarlySupporterPromo,
    getExpenseFormTip,
    getExpenseMoreOptionsOpen,
    getInviteSharedGroups,
    getJoinedBannerDismissedGroups,
    getKeptOutboxUsers,
    getLocalUser,
    getOnboardingPending,
    getPwaInstallRecord,
    getSidebarCollapsed,
    getTabUserId,
    hasAuthSessionHint,
    LocalStorage,
    pickDisplaySettings,
    removeKeptOutboxUsers,
    resetTabUserId,
    saveLocalUser,
    SessionStorage,
    setAuthSessionHint,
    setEarlySupporterPromo,
    setExpenseFormTip,
    setExpenseMoreOptionsOpen,
    setInviteSharedGroups,
    setJoinedBannerDismissedGroups,
    setOnboardingPending,
    setPwaInstallRecord,
    setSidebarCollapsed,
    subscribeTabUserId,
    toLocalUser,
};
export type {
    DisplaySettings,
    EarlySupporterPromoRecord,
    ExpenseFormTipRecord,
    PwaInstallRecord,
    SessionStorageKey,
    StorageKey,
    StorageSchema,
    StoredLocalUser,
};
