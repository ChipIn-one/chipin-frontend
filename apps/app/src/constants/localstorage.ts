import { PROJECT_NAME } from './chipin';

export const LS_KEY_USER = `${PROJECT_NAME}_user` as const;
export const LS_KEY_LOCALE = `${PROJECT_NAME}_locale` as const;
export const LS_KEY_SW_UPDATE_DISMISSED_AT = `${PROJECT_NAME}_swUpdateDismissedAt` as const;
/** Spec 04 §2.11 item 3: when a waiting service worker was first detected (forced after 24 h). */
export const LS_KEY_SW_WAITING_SINCE = `${PROJECT_NAME}_swWaitingSince` as const;
export const LS_KEY_THEME = `${PROJECT_NAME}_theme` as const;
export const LS_KEY_AUTH_SESSION_HINT = `${PROJECT_NAME}_authSessionHint` as const;
/** Spec 03 §1.5 (03-16a part C): users whose unsent outbox a refresh switch kept on this device. */
export const LS_KEY_KEPT_OUTBOX_USERS = `${PROJECT_NAME}_keptOutboxUsers` as const;
/** KB EXP-075: the new-expense editor's More options were left open on this device. */
export const LS_KEY_EXPENSE_MORE_OPTIONS = `${PROJECT_NAME}_expenseMoreOptions` as const;
/**
 * #1213: the groups whose invite link the signed-in user shared or copied on this device (group
 * ids only, never the link or its token). User data: a sign-out or an account switch removes it.
 */
export const LS_KEY_INVITE_SHARED_GROUPS = `${PROJECT_NAME}_inviteSharedGroups` as const;
/**
 * #1289 (Q6): the groups whose "someone joined" banner the signed-in user closed on this device
 * (group ids only). User data: a sign-out or an account switch removes it.
 */
export const LS_KEY_JOINED_BANNER_DISMISSED = `${PROJECT_NAME}_joinedBannerDismissed` as const;
/**
 * #1133 (KB USR-100, USR-103): the install suggestion on this device: when an expense was first
 * saved here, the first Home visit, and the dismissals of the Home card. A device setting, not
 * user data: it outlives a sign-out.
 */
export const LS_KEY_PWA_INSTALL = `${PROJECT_NAME}_pwaInstall` as const;
/**
 * KB DSH-033 (#419): the desktop side navigation was collapsed to the icon rail on this device. A
 * layout choice of the device, not user data: it outlives a sign-out (as the theme).
 */
export const LS_KEY_SIDEBAR_COLLAPSED = `${PROJECT_NAME}_sidebarCollapsed` as const;
/**
 * KB USR-037: the early supporter promo of one user on this device (pending until shown, then
 * seen). Per user id; it is user data, so a sign-out or an account switch removes it (invariant 12).
 */
export const lsKeyEarlySupporterPromo = (userId: string) =>
    `${PROJECT_NAME}_earlySupporterPromo.${userId}` as const;
/**
 * KB USR-117: the new-expense form tip of one user on this device (new expenses saved, closed).
 * Per user id; user data, so a sign-out or an account switch removes it (invariant 12).
 */
export const lsKeyExpenseFormTip = (userId: string) =>
    `${PROJECT_NAME}_expenseFormTip.${userId}` as const;

/**
 * KB USR-110 (#140): first-run onboarding is pending for this user on this device, from a sign-in
 * that created the account until step 1 (the default currency) is saved. Per user id. The one
 * per-user record that outlives a sign-out (and an account switch): a deliberate exception to
 * invariant 12, so a reload or a later start on this device still shows step 1. Another user
 * never reads it (the key is per user id).
 */
export const lsKeyOnboardingPending = (userId: string) =>
    `${PROJECT_NAME}_onboardingPending.${userId}` as const;

/**
 * Session storage (spec 04 §2.11 item 4, 04-2d): the open expense draft saved before an app reload
 * and restored once at startup. Versioned: another version is dropped on read.
 */
export const SS_KEY_EXPENSE_DRAFT = `${PROJECT_NAME}_expenseDraft_v1` as const;

/** Spec 04 §2.5: set once the route chunk error reloaded the app by itself (one auto-reload per session). */
export const SS_KEY_ROUTE_CHUNK_RELOAD = `${PROJECT_NAME}_routeChunkReload_v1` as const;
