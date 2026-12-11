// Spec 03 §1.5, the "reason → what is deleted" table: one test per row. Only a sign-out (this tab
// or remote) and an account switch delete the user's data; any other reason deletes nothing in IDB.
import { del, get, set } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { exchangeApiGoogleOAuthCode, refreshApiAuthTokens } from 'api/chipin';
import type { SelfUser } from 'api/chipin.types';
import {
    LS_KEY_AUTH_SESSION_HINT,
    LS_KEY_USER,
    SS_KEY_EXPENSE_DRAFT,
} from 'constants/localstorage';
import {
    AuthSessionPersistenceError,
    establishAuthSession,
    setAccessTokenRefreshListener,
} from 'helpers/authSession';
import {
    getEarlySupporterPromo,
    getExpenseMoreOptionsOpen,
    getLocalUser,
    getSidebarCollapsed,
    getTabUserId,
    LocalStorage,
    pickDisplaySettings,
    saveLocalUser,
    SessionStorage,
    setEarlySupporterPromo,
    setExpenseMoreOptionsOpen,
} from 'helpers/localStorage';
import { outboxKeys, queryCacheKey } from 'shared/offline/constants';
import { useSidebarStore } from 'store/ui-prefs/sidebarStore';
import { useUiPrefsStore } from 'store/ui-prefs/uiPrefsStore';
import { fakeAccessToken } from 'test/fakeAccessToken';

import { onAccessTokenRefreshed, useAuthStore } from './authStore';
import { useExpenseModalStore } from './expenseModalStore';
import { isOnboardingPending, useOnboardingStore } from './onboardingStore';
import { useOutboxSheetStore } from './outboxSheetStore';
import { loadKnownUsersForSession, loadSelfUserForSession } from './sessionUser';

import 'fake-indexeddb/auto';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }));
vi.mock('api/chipin', () => ({
    exchangeApiGoogleOAuthCode: vi.fn(),
    refreshApiAuthTokens: vi.fn(),
}));
vi.mock('./sessionUser', async importOriginal => ({
    ...(await importOriginal<typeof import('./sessionUser')>()),
    loadKnownUsersForSession: vi.fn(),
    loadSelfUserForSession: vi.fn(),
}));
vi.mock('idb-keyval', async importOriginal => {
    const actual = await importOriginal<typeof import('idb-keyval')>();

    return { ...actual, del: vi.fn(actual.del) };
});
// The real `getAccessTokenSubject`; no network for the session itself.
vi.mock('helpers/authSession', async importOriginal => ({
    ...(await importOriginal<typeof import('helpers/authSession')>()),
    establishAuthSession: vi.fn(),
    invalidateAuthSession: vi.fn(),
    startAuthLogout: vi.fn(() => Promise.resolve()),
}));

const USER_X = 'user-x';
const USER_Y = 'user-y';

const settings = {
    defaultCurrency: 'USD',
    defaultCategory: 'food',
    timeFormat: '24h',
    language: 'ru',
    theme: 'dark',
    simplifyDebts: true,
    skipCategory: false,
    soloModeByDefault: false,
    saveGroupExpensesToSolo: false,
    sex: 'male',
} satisfies SelfUser['settings'];

// Invariant 12: after a sign-out only the language and theme stay; the reader fills the defaults.
const DEFAULT_SETTINGS = {
    defaultCurrency: 'USD',
    defaultCategory: 'other',
    timeFormat: '12h',
    language: '',
    theme: 'system',
    simplifyDebts: true,
    skipCategory: false,
    soloModeByDefault: false,
    saveGroupExpensesToSolo: false,
    sex: 'male',
} satisfies SelfUser['settings'];
const signedOutSettings = { ...DEFAULT_SETTINGS, ...pickDisplaySettings(settings) };

const selfUser = (id: string): SelfUser => ({
    id,
    email: `${id}@example.com`,
    displayName: id,
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: `invite-${id}`,
    settings,
    createdAt: 1,
    updatedAt: 1,
});

const userKeys = (userId: string): string[] => [queryCacheKey(userId), ...outboxKeys(userId)];

const storedKeys = (userId: string): Promise<string[]> =>
    Promise.all(userKeys(userId).map(key => get(key).then(value => ({ key, value })))).then(
        entries => entries.filter(entry => entry.value !== undefined).map(entry => entry.key),
    );

const settleIdb = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 30));

/** X is signed in on this device: a cached user, IDB keys, legacy store data and a draft. */
const signInX = async (): Promise<void> => {
    await Promise.all(userKeys(USER_X).map(key => set(key, 'x-data')));
    saveLocalUser({ id: USER_X, role: 'ADMIN', settings });
    useExpenseModalStore.setState({
        description: 'x expense',
        groupId: 'x-group',
        ownerId: USER_X,
    });
    useAuthStore.setState({ status: 'authenticated', unauthReason: undefined });
    SessionStorage.setRaw(SS_KEY_EXPENSE_DRAFT, '{"v":1,"userId":"user-x"}');
};

const expectDraftReset = (): void => {
    expect(useExpenseModalStore.getState()).toMatchObject({
        description: '',
        groupId: '',
        ownerId: null,
    });
    // Spec 04 §2.11 item 4 (04-2d): a draft saved for an app reload goes with it.
    expect(SessionStorage.getRaw(SS_KEY_EXPENSE_DRAFT)).toBeNull();
};

const expectDraftKept = (): void => {
    expect(useExpenseModalStore.getState()).toMatchObject({
        description: 'x expense',
        groupId: 'x-group',
        ownerId: USER_X,
    });
};

const mockSignedInFetches = (id: string): void => {
    vi.mocked(loadKnownUsersForSession).mockResolvedValue();
    vi.mocked(loadSelfUserForSession).mockImplementation(() => {
        // As the real loader of a new user: `saveLocalUser(toLocalUser(user))`.
        saveLocalUser({ id, role: 'USER', settings });
        return Promise.resolve(selfUser(id));
    });
};

const signInWith = (id: string, code: string, isNewUser = false): Promise<void> => {
    vi.mocked(exchangeApiGoogleOAuthCode).mockResolvedValue({
        token: fakeAccessToken(id),
        is_new_user: isNewUser,
    });
    mockSignedInFetches(id);
    return useAuthStore.getState().exchangeGoogleOAuthCode(code);
};

beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(establishAuthSession).mockReset();
    // Back to the real delete after a test that made it hang.
    vi.mocked(del).mockReset();
    LocalStorage.remove(LS_KEY_USER);
    useExpenseModalStore.getState().reset();
});

afterEach(settleIdb);

describe('reason → what is deleted (spec 03 §1.5)', () => {
    test('signOut() in this tab: clearUserData, draft reset, LS_KEY_USER = { settings }', async () => {
        await signInX();

        await useAuthStore.getState().signOut();

        expect(await storedKeys(USER_X)).toEqual([]);
        expectDraftReset();
        expect(getTabUserId()).toBeUndefined();
        expect(getLocalUser()).toEqual({ settings: signedOutSettings });
        expect(useAuthStore.getState().unauthReason).toBe('signed_out');
    });

    test('remote logout (signed_out): clearUserData of the in-memory user, draft reset', async () => {
        await signInX();
        // The initiating tab has already left only `{ settings }` (language and theme) in the shared
        // localStorage (a write of another tab: this tab's user stays X).
        LocalStorage.set(LS_KEY_USER, { settings: pickDisplaySettings(settings) });

        useAuthStore.getState().setUnauthenticated('signed_out');
        await settleIdb();

        expect(await storedKeys(USER_X)).toEqual([]);
        expectDraftReset();
        expect(getTabUserId()).toBeUndefined();
        expect(getLocalUser()).toEqual({ settings: signedOutSettings });
    });

    test.each([
        ['expireSession()', () => useAuthStore.getState().expireSession()],
        [
            'logoutOtherDevices 401 (expired)',
            () => useAuthStore.getState().setUnauthenticated('expired'),
        ],
    ])('%s: cache, outbox and draft kept, only the role dropped', async (_name, expire) => {
        await signInX();

        expire();
        await settleIdb();

        expect(await storedKeys(USER_X)).toEqual(userKeys(USER_X));
        expectDraftKept();
        // This tab keeps its user: the cache stays the one an online sign-in continues.
        expect(getTabUserId()).toBe(USER_X);
        expect(getLocalUser()).toEqual({ id: USER_X, settings });
    });

    test('invalid: cache, outbox and draft kept, only the role dropped', async () => {
        await signInX();

        useAuthStore.getState().setUnauthenticated('invalid');
        await settleIdb();

        expect(await storedKeys(USER_X)).toEqual(userKeys(USER_X));
        expectDraftKept();
        expect(getLocalUser()).toEqual({ id: USER_X, settings });
    });

    test('missing (cold start without a hint): nothing deleted, LS_KEY_USER unchanged', async () => {
        await signInX();

        useAuthStore.getState().setUnauthenticated('missing');
        await settleIdb();

        expect(await storedKeys(USER_X)).toEqual(userKeys(USER_X));
        expectDraftKept();
        expect(getLocalUser()).toEqual({ id: USER_X, role: 'ADMIN', settings });
    });

    test('a failing OAuth exchange (error): nothing deleted, LS_KEY_USER unchanged', async () => {
        await signInX();
        useAuthStore.getState().expireSession();
        vi.mocked(exchangeApiGoogleOAuthCode).mockRejectedValue(new Error('exchange failed'));

        await expect(
            useAuthStore.getState().exchangeGoogleOAuthCode('failing-code'),
        ).rejects.toThrow('exchange failed');

        expect(useAuthStore.getState().unauthReason).toBe('error');
        expect(await storedKeys(USER_X)).toEqual(userKeys(USER_X));
        expectDraftKept();
        expect(getLocalUser()).toEqual({ id: USER_X, settings });
    });

    test('a switch to Y that fails with persistence_error keeps X data', async () => {
        await signInX();
        useAuthStore.getState().expireSession();
        vi.mocked(establishAuthSession).mockImplementation(() => {
            throw new AuthSessionPersistenceError();
        });

        await expect(signInWith(USER_Y, 'persistence-code')).rejects.toBeInstanceOf(
            AuthSessionPersistenceError,
        );

        expect(useAuthStore.getState().unauthReason).toBe('persistence_error');
        expect(await storedKeys(USER_X)).toEqual(userKeys(USER_X));
        expectDraftKept();
        expect(getLocalUser()).toEqual({ id: USER_X, settings });
    });

    test.each(['error', 'persistence_error'] as const)(
        '%s: nothing deleted, LS_KEY_USER unchanged',
        async reason => {
            await signInX();

            useAuthStore.getState().setUnauthenticated(reason);
            await settleIdb();

            expect(await storedKeys(USER_X)).toEqual(userKeys(USER_X));
            expectDraftKept();
            expect(getLocalUser()).toEqual({ id: USER_X, role: 'ADMIN', settings });
        },
    );

    test('sign-in of Y when LocalUser.id === X: clearUserData(X), draft reset, { id: Y, settings }', async () => {
        await signInX();
        useAuthStore.getState().expireSession();

        await signInWith(USER_Y, 'switch-code');

        // No X data in any store, in the draft, or in IDB (C1-02).
        expect(await storedKeys(USER_X)).toEqual([]);
        expectDraftReset();
        expect(getTabUserId()).toBe(USER_Y);
        expect(getLocalUser()).toEqual({ id: USER_Y, role: 'USER', settings });
        expect(useAuthStore.getState().status).toBe('authenticated');
    });
});

describe('DSH-033 the side navigation choice is a device setting, not user data', () => {
    afterEach(() => {
        useSidebarStore.getState().setIsCollapsed(false);
    });

    test('signOut() keeps the stored rail and the store keeps showing it', async () => {
        await signInX();
        useSidebarStore.getState().setIsCollapsed(true);

        await useAuthStore.getState().signOut();

        expect(getSidebarCollapsed()).toBe(true);
        expect(useSidebarStore.getState().isCollapsed).toBe(true);
    });

    test('a remote logout keeps it too', async () => {
        await signInX();
        useSidebarStore.getState().setIsCollapsed(true);

        useAuthStore.getState().setUnauthenticated('signed_out');
        await settleIdb();

        expect(getSidebarCollapsed()).toBe(true);
    });
});

describe('USR-037 the early supporter promo record is user data (invariant 12)', () => {
    test('signOut() removes it', async () => {
        await signInX();
        setEarlySupporterPromo(USER_X, { status: 'pending' });

        await useAuthStore.getState().signOut();

        expect(getEarlySupporterPromo(USER_X)).toBeNull();
    });

    test('a remote logout removes it', async () => {
        await signInX();
        setEarlySupporterPromo(USER_X, { status: 'seen', position: 3, limit: 5000 });

        useAuthStore.getState().setUnauthenticated('signed_out');
        await settleIdb();

        expect(getEarlySupporterPromo(USER_X)).toBeNull();
    });

    test('a sign-in of Y over X removes X’s record', async () => {
        await signInX();
        setEarlySupporterPromo(USER_X, { status: 'pending' });

        await signInWith(USER_Y, 'code-y');

        expect(getEarlySupporterPromo(USER_X)).toBeNull();
    });
});

describe('invariant 12: only the language and theme outlive the user', () => {
    // Every setting of X differs from its default, so a value carried over is visible.
    const xSettings = {
        defaultCurrency: 'EUR',
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'ru',
        theme: 'dark',
        simplifyDebts: false,
        skipCategory: true,
        soloModeByDefault: true,
        saveGroupExpensesToSolo: true,
        sex: 'female',
    } satisfies SelfUser['settings'];

    const rawLocalUser = (): unknown =>
        JSON.parse(window.localStorage.getItem(LS_KEY_USER) ?? 'null');

    test('signOut() leaves only { settings: { language, theme } } in LS_KEY_USER', async () => {
        await signInX();
        saveLocalUser({ id: USER_X, role: 'ADMIN', settings: xSettings });

        await useAuthStore.getState().signOut();

        expect(rawLocalUser()).toEqual({ settings: { language: 'ru', theme: 'dark' } });
        expect(getLocalUser()).toEqual({
            settings: { ...DEFAULT_SETTINGS, language: 'ru', theme: 'dark' },
        });
    });

    test('an account switch carries only the language and theme to Y', async () => {
        await signInX();
        saveLocalUser({ id: USER_X, role: 'ADMIN', settings: xSettings });
        useAuthStore.getState().expireSession();
        let rawBeforeProfile: unknown;
        let localUserBeforeProfile: unknown;
        let appModeBeforeProfile: unknown;

        vi.mocked(exchangeApiGoogleOAuthCode).mockResolvedValue({
            token: fakeAccessToken(USER_Y),
            is_new_user: false,
        });
        vi.mocked(loadKnownUsersForSession).mockResolvedValue();
        vi.mocked(loadSelfUserForSession).mockImplementation(() => {
            // What the switch left, before Y's `users/self` writes Y's own settings.
            rawBeforeProfile = rawLocalUser();
            localUserBeforeProfile = getLocalUser();
            appModeBeforeProfile = useUiPrefsStore.getState().appMode;
            saveLocalUser({ id: USER_Y, role: 'USER', settings });
            return Promise.resolve(selfUser(USER_Y));
        });

        await useAuthStore.getState().exchangeGoogleOAuthCode('display-only-switch');

        expect(rawBeforeProfile).toEqual({
            id: USER_Y,
            settings: { language: 'ru', theme: 'dark' },
        });
        expect(localUserBeforeProfile).toEqual({
            id: USER_Y,
            settings: { ...DEFAULT_SETTINGS, language: 'ru', theme: 'dark' },
        });
        // The app-mode reset reads the defaults, not X's Solo default.
        expect(appModeBeforeProfile).toBe('group');
        expect(getLocalUser()).toEqual({ id: USER_Y, role: 'USER', settings });
    });
});

describe('03-16a part B R1 N2: OutboxSheet does not stay open for the next user', () => {
    test('signOut() closes it', async () => {
        await signInX();
        useOutboxSheetStore.setState({ isOpen: true });

        await useAuthStore.getState().signOut();

        expect(useOutboxSheetStore.getState().isOpen).toBe(false);
    });

    test('sign-in of Y over X closes it', async () => {
        await signInX();
        useOutboxSheetStore.setState({ isOpen: true });
        useAuthStore.getState().expireSession();

        await signInWith(USER_Y, 'switch-code-sheet');

        expect(useOutboxSheetStore.getState().isOpen).toBe(false);
    });
});

describe('a hanging IndexedDB delete holds neither sign-in nor sign-out', () => {
    const hangDeletes = (): void => {
        vi.mocked(del).mockImplementation(() => new Promise(() => undefined));
    };

    test('sign-in of Y completes; X data is gone from the stores and LocalUser', async () => {
        await signInX();
        useAuthStore.getState().expireSession();
        hangDeletes();

        await signInWith(USER_Y, 'hanging-switch-code');

        expect(useAuthStore.getState().status).toBe('authenticated');
        expectDraftReset();
        expect(getLocalUser()).toEqual({ id: USER_Y, role: 'USER', settings });
        expect(del).toHaveBeenCalledWith(queryCacheKey(USER_X));
    });

    test('sign-out completes, and a later sign-out is not stuck behind it', async () => {
        await signInX();
        hangDeletes();

        await useAuthStore.getState().signOut();
        await signInX();
        await useAuthStore.getState().signOut();

        expectDraftReset();
        expect(getLocalUser()).toEqual({ settings: signedOutSettings });
    });
});

describe('another tab switched the account (a refreshed token of Y)', () => {
    // As `bootstrap/initializeApi` wires it.
    beforeEach(() => {
        setAccessTokenRefreshListener(onAccessTokenRefreshed);
    });
    afterEach(() => {
        setAccessTokenRefreshListener(null);
    });

    const refreshTo = (id: string): Promise<string> => {
        LocalStorage.set(LS_KEY_AUTH_SESSION_HINT, true);
        vi.mocked(refreshApiAuthTokens).mockResolvedValue({ token: fakeAccessToken(id) });
        mockSignedInFetches(id);
        return useAuthStore.getState().refreshAuthTokens();
    };

    test('X is dropped, LocalUser = { id: Y, settings }, the data reloads', async () => {
        await signInX();

        await refreshTo(USER_Y);
        await settleIdb();

        expect(await storedKeys(USER_X)).toEqual([]);
        expectDraftReset();
        expect(getTabUserId()).toBe(USER_Y);
        expect(getLocalUser()).toEqual({ id: USER_Y, role: 'USER', settings });
    });

    test('EXP-075: the More options choice of X does not reach Y', async () => {
        await signInX();
        setExpenseMoreOptionsOpen(true);

        await refreshTo(USER_Y);
        await settleIdb();

        expect(getExpenseMoreOptionsOpen()).toBe(false);
    });

    test('USR-037 the promo record and the new-user answer of X do not reach Y', async () => {
        await signInX();
        setEarlySupporterPromo(USER_X, { status: 'pending' });
        useAuthStore.setState({ isNewUser: true });

        await refreshTo(USER_Y);
        await settleIdb();

        expect(getEarlySupporterPromo(USER_X)).toBeNull();
        expect(useAuthStore.getState().isNewUser).toBeNull();
    });

    test('USR-037 a refresh of the same user keeps the new-user answer', async () => {
        await signInX();
        useAuthStore.setState({ isNewUser: true });

        await refreshTo(USER_X);

        expect(useAuthStore.getState().isNewUser).toBe(true);
    });

    test('a refresh of the same user keeps everything', async () => {
        await signInX();

        await refreshTo(USER_X);
        await settleIdb();

        expect(await storedKeys(USER_X)).toEqual(userKeys(USER_X));
        expectDraftKept();
    });
});

describe('the session continues for the same user', () => {
    test('expire X → sign-in X: the draft and the stored data are in place', async () => {
        await signInX();
        useAuthStore.getState().expireSession();

        await signInWith(USER_X, 'same-user-code');

        expect(await storedKeys(USER_X)).toEqual(userKeys(USER_X));
        expectDraftKept();
    });

    test('a token without a readable sub counts as another user', async () => {
        await signInX();
        useAuthStore.getState().expireSession();
        vi.mocked(exchangeApiGoogleOAuthCode).mockResolvedValue({
            token: 'not-a-jwt',
            is_new_user: false,
        });
        mockSignedInFetches(USER_Y);

        await useAuthStore.getState().exchangeGoogleOAuthCode('opaque-token-code');

        expect(await storedKeys(USER_X)).toEqual([]);
        expectDraftReset();
    });

    test('a draft of another user is reset on sign-in even without a cached id', async () => {
        saveLocalUser({ settings });
        useExpenseModalStore.setState({ description: 'x expense', ownerId: USER_X });

        await signInWith(USER_Y, 'draft-owner-code');

        expect(useExpenseModalStore.getState()).toMatchObject({ description: '', ownerId: null });
    });
});

describe('USR-110 the onboarding pending mark outlives a sign-out (the invariant 12 exception)', () => {
    beforeEach(() => {
        localStorage.clear();
        useOnboardingStore.getState().reset();
    });

    test('a sign-in that created the account sets it for that user only', async () => {
        await signInWith(USER_X, 'code-new-x', true);

        expect(isOnboardingPending(USER_X)).toBe(true);
        expect(isOnboardingPending(USER_Y)).toBe(false);
    });

    test('a sign-in of an existing user sets nothing', async () => {
        await signInWith(USER_X, 'code-old-x');

        expect(isOnboardingPending(USER_X)).toBe(false);
    });

    test('signOut() keeps it, while the other user data goes', async () => {
        await signInWith(USER_X, 'code-new-x-2', true);
        setEarlySupporterPromo(USER_X, { status: 'pending' });

        await useAuthStore.getState().signOut();

        expect(getEarlySupporterPromo(USER_X)).toBeNull();
        expect(isOnboardingPending(USER_X)).toBe(true);
    });

    test('a remote logout keeps it too', async () => {
        await signInWith(USER_X, 'code-new-x-3', true);

        useAuthStore.getState().setUnauthenticated('signed_out');
        await settleIdb();

        expect(isOnboardingPending(USER_X)).toBe(true);
    });

    test('another user signing in does not get it, and X keeps it', async () => {
        await signInWith(USER_X, 'code-new-x-4', true);
        await useAuthStore.getState().signOut();

        await signInWith(USER_Y, 'code-old-y');

        expect(isOnboardingPending(USER_Y)).toBe(false);
        expect(isOnboardingPending(USER_X)).toBe(true);
    });

    test('a saved step 1 clears it and opens step 2 for that user', async () => {
        await signInWith(USER_X, 'code-new-x-5', true);

        useOnboardingStore.getState().completeStep1(USER_X);

        expect(isOnboardingPending(USER_X)).toBe(false);
        expect(useOnboardingStore.getState().step2UserId).toBe(USER_X);
    });

    test('a sign-out closes an open step 2 (it is never shown again)', async () => {
        await signInWith(USER_X, 'code-new-x-6', true);
        useOnboardingStore.getState().completeStep1(USER_X);

        await useAuthStore.getState().signOut();

        expect(useOnboardingStore.getState().step2UserId).toBeNull();
    });
});
