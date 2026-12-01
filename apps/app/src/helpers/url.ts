import type { AuthService } from 'constants/auth.types';
import { ROUTES } from 'constants/routes';
import { SITE_PAGE_PATHS } from 'constants/sitePaths';
import { isSupportedLocale, resolveBrowserLocale } from 'helpers/locale';

import { getChipInApiUrl, getSiteOrigin } from './env';

/** Where a sign-in returns to when `returnTo` is missing or rejected. */
export const DEFAULT_RETURN_TO = ROUTES.DASHBOARD;

// Control characters: browsers strip or reinterpret them in URLs (`/\t/evil` is `//evil`).
// eslint-disable-next-line no-control-regex -- control characters are exactly what is rejected
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
// The pages a sign-in never returns to: the OAuth callback and `/login` itself (no loop).
const NO_RETURN_PATHS: readonly string[] = [ROUTES.OAUTH_CALLBACK, ROUTES.LOGIN];

/** A longer `returnTo` is rejected: no app path comes close, and it bounds the work below. */
const MAX_RETURN_TO_LENGTH = 2048;

/** `value` percent-decoded until it stops changing (at most 3 times), or null if malformed. */
const decodeRepeatedly = (value: string): string | null => {
    let current = value;

    for (let step = 0; step < 3; step++) {
        let decoded: string;
        try {
            decoded = decodeURIComponent(current);
        } catch {
            return null;
        }
        if (decoded === current) {
            return current;
        }
        current = decoded;
    }
    return current;
};

/** A local path: one leading `/` not followed by `/` or `\`, and no backslash anywhere. */
const isLocalPath = (value: string): boolean =>
    value.startsWith('/') && !/^\/[/\\]/.test(value) && !value.includes('\\');

/** `value` and its percent-decoded form are local paths without control characters. */
const isSafeLocalPath = (value: string): boolean => {
    const decoded = decodeRepeatedly(value);

    return (
        decoded !== null &&
        !CONTROL_CHARACTERS.test(value) &&
        !CONTROL_CHARACTERS.test(decoded) &&
        isLocalPath(value) &&
        isLocalPath(decoded)
    );
};

/**
 * The one `returnTo` validator of the sign-in flows (`/login` and `/oauth/callback`, spec 04 §2.3):
 * `returnTo` must be a same-origin app path. Rejected (→ `DEFAULT_RETURN_TO`): empty, absolute
 * URLs and any scheme (`https:`, `javascript:`), protocol-relative `//host` and backslash forms
 * (`/\host`, `\\host`), the same hidden by percent-encoding (`/%2F%2Fhost`, `/%5Chost`), whitespace
 * or control characters anywhere, longer than `MAX_RETURN_TO_LENGTH`, and the OAuth callback or
 * `/login` itself (any case, any trailing slash). The result is the normalized
 * `pathname + search + hash`, checked again: dot segments can normalize to `//host`
 * (`/a/..//host`, `/%2e%2e//host`). Never log the value: it may carry an invite token (AGENTS.md
 * item 13).
 */
export const resolveOAuthReturnTo = (returnTo: string | null, origin: string): string => {
    // Raw: no whitespace at all; decoded: no control characters (a decoded space is fine).
    if (
        !returnTo ||
        returnTo.length > MAX_RETURN_TO_LENGTH ||
        /\s/.test(returnTo) ||
        !isSafeLocalPath(returnTo)
    ) {
        return DEFAULT_RETURN_TO;
    }
    const decoded = decodeRepeatedly(returnTo) ?? '';

    try {
        const url = new URL(returnTo, origin);
        // The router matches paths case-insensitively and decoded, with or without a trailing `/`.
        const isNoReturnPath = [url.pathname, new URL(decoded, origin).pathname].some(pathname =>
            NO_RETURN_PATHS.includes(pathname.replace(/\/+$/, '').toLowerCase()),
        );

        if (url.origin !== origin || isNoReturnPath) {
            return DEFAULT_RETURN_TO;
        }

        const resolved = `${url.pathname}${url.search}${url.hash}`;

        return isSafeLocalPath(resolved) ? resolved : DEFAULT_RETURN_TO;
    } catch {
        return DEFAULT_RETURN_TO;
    }
};

/**
 * `/login` that returns to `returnTo` (`pathname + search` of the protected URL, the invite token of
 * a join route included). `/login` validates it again (`resolveOAuthReturnTo`); never log it.
 */
export const loginPathFor = (returnTo: string): string =>
    `${ROUTES.LOGIN}?returnTo=${encodeURIComponent(returnTo)}`;

/** The query parameter of `/login` (and of the page it leads to) that names a next step. */
export const SIGN_IN_NEXT_PARAM = 'next';

/** The allow-list of next steps of a sign-in (AUTH-080): in-app intents, never a URL. */
export const SIGN_IN_INTENTS = ['create-group'] as const;

export type SignInIntent = (typeof SIGN_IN_INTENTS)[number];

/** The page each intent opens on. */
const SIGN_IN_INTENT_PATHS: Record<SignInIntent, string> = {
    'create-group': ROUTES.DASHBOARD,
};

/**
 * AUTH-080: `?next` as an allowed intent, by exact match only; a missing, unknown or malformed
 * value (another case, whitespace, a URL or a path) is null and ignored.
 */
export const resolveSignInIntent = (value: string | null): SignInIntent | null =>
    SIGN_IN_INTENTS.find(intent => intent === value) ?? null;

/** AUTH-080: the return address that opens `intent`, e.g. `/dashboard?next=create-group`. */
export const signInIntentReturnTo = (intent: SignInIntent): string =>
    `${SIGN_IN_INTENT_PATHS[intent]}?${new URLSearchParams({ [SIGN_IN_NEXT_PARAM]: intent }).toString()}`;

/** `value` resolved against `origin`, or null when it is missing or malformed. */
const parseUrl = (value: string | null, origin: string): URL | null => {
    if (value === null) {
        return null;
    }
    try {
        return new URL(value, origin);
    } catch {
        return null;
    }
};

/** `url` (a path with its query) without the `next` parameter, as a path, query and hash. */
const withoutNextParam = (url: URL): string => {
    url.searchParams.delete(SIGN_IN_NEXT_PARAM);
    const search = url.searchParams.toString();

    return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
};

/**
 * AUTH-080: the `/login` history entry a sign-in leaves for Google, without its intent: no `?next`,
 * and no `next` inside `?returnTo` (`/login?returnTo=%2Fdashboard%3Fnext%3Dcreate-group` after a
 * failed sign-in). The sign-in itself already carries the intent in its return address; once it
 * completes, Back to this entry must not open the step again (a signed-in `/login` redirects at
 * once, AUTH-073). Null when `path` is not `/login` or carries no intent. Never log the value: the
 * return address may carry an invite token (AGENTS.md item 13).
 */
export const signInEntryWithoutIntent = (path: string, origin: string): string | null => {
    const url = parseUrl(path, origin);
    if (url === null || url.origin !== origin || url.pathname !== ROUTES.LOGIN) {
        return null;
    }

    const returnToUrl = parseUrl(url.searchParams.get('returnTo'), origin);
    const isNestedIntent =
        returnToUrl !== null &&
        returnToUrl.origin === origin &&
        returnToUrl.searchParams.has(SIGN_IN_NEXT_PARAM);

    if (!url.searchParams.has(SIGN_IN_NEXT_PARAM) && !isNestedIntent) {
        return null;
    }
    if (returnToUrl !== null && isNestedIntent) {
        url.searchParams.set('returnTo', withoutNextParam(returnToUrl));
    }

    return withoutNextParam(url);
};

/**
 * AUTH-081: the key of the marker on the `/login` history entry a sign-in leaves for Google. It
 * lives in React Router's location state (`history.state.usr`), so `useLocation().state` shows it
 * when the browser comes Back to that entry.
 */
export const SIGN_IN_ENTRY_LEFT_KEY = 'chipinSignInEntryLeft';

/** A plain object (not null, not an array) whose own properties can be read. */
const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * AUTH-081: the history state of the `/login` entry a sign-in leaves for Google: `historyState`
 * (React Router's `{ usr, key, idx }`) with the marker added to its location state `usr`. Another
 * shape is replaced: a non-object state by `{}`, a non-object `usr` by `{}`.
 */
export const signInEntryLeftState = (historyState: unknown): Record<string, unknown> => {
    const state = isRecord(historyState) ? historyState : {};
    const usr = isRecord(state.usr) ? state.usr : {};

    return { ...state, usr: { ...usr, [SIGN_IN_ENTRY_LEFT_KEY]: true } };
};

/**
 * AUTH-081: the location state of a `/login` entry marks it as left for Google, so a signed-in
 * user who comes Back to it did not just arrive to sign in. Only an own `true` counts; any other
 * shape (null, a primitive, an array, an inherited key, a truthy non-boolean) is false.
 */
export const isSignInEntryLeft = (state: unknown): boolean =>
    isRecord(state) &&
    Object.prototype.hasOwnProperty.call(state, SIGN_IN_ENTRY_LEFT_KEY) &&
    state[SIGN_IN_ENTRY_LEFT_KEY] === true;

/** Options of a sign-in started from `/login`: its validated `returnTo` and `?locale`. */
export interface SocialAuthOptions {
    returnTo?: string;
    locale?: string | null;
}

export const getSocialAuthUrl = (provider: AuthService, options: SocialAuthOptions = {}) => {
    const apiUrl = getChipInApiUrl();

    const { origin, pathname, search, hash } = window.location;

    // A sign-in from the root path of this origin goes to the dashboard. A relative path check: the
    // absolute `SITE_PATHS` of `helpers/sitePaths` never equal a pathname.
    const returnTo =
        options.returnTo ??
        (pathname === SITE_PAGE_PATHS.home ? DEFAULT_RETURN_TO : `${pathname}${search}${hash}`);
    const callbackUrl = new URL(ROUTES.OAUTH_CALLBACK, origin);
    callbackUrl.searchParams.set('returnTo', returnTo);

    const query = new URLSearchParams({ redirect_to: callbackUrl.toString() });
    if (provider === 'google') {
        // Spec 04 §2.10: `?locale` of `/login` (from the site) is taken only if it is a supported
        // locale code; otherwise the browser languages (the app URL has no locale prefix).
        const requested = options.locale ?? '';
        query.set('locale', isSupportedLocale(requested) ? requested : resolveBrowserLocale());
    }

    return `${apiUrl}auth/login/${provider}?${query.toString()}`;
};

// Spec 04 §3.5 (04-2g): invite links open the site's join page (`<site>/join/friend|group/<t>`),
// which leads to the app route `/friends/join/<t>` or `/group/join/<t>`. Until step 2 the legacy
// hosts belong to the app project and `vercel.json` redirects these paths to the app host (302).
export const buildFriendInviteLink = ({ inviteToken }: { inviteToken: string }) =>
    `${getSiteOrigin()}/join/friend/${encodeURIComponent(inviteToken)}`;

export const buildGroupInviteLink = ({ inviteToken }: { inviteToken: string }) =>
    `${getSiteOrigin()}/join/group/${encodeURIComponent(inviteToken)}`;

export const buildActivitySubeventsRoute = (parentActivityId: string) =>
    `${ROUTES.ACTIVITY}/${parentActivityId}`;
