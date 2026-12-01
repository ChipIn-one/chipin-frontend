import { useEffect, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Container, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import {
    DEFAULT_RETURN_TO,
    isSignInEntryLeft,
    resolveOAuthReturnTo,
    resolveSignInIntent,
    SIGN_IN_NEXT_PARAM,
    signInIntentReturnTo,
} from 'helpers/url';
import { selectIsAuthResolved, selectIsLoggedIn } from 'store/authSelectors';
import { useAuthStore } from 'store/authStore';

import { PageLoader } from 'basics/PageLoader';
import { SignInPanel } from 'components/sign-in-panel';

/**
 * The sign-in screen (spec 04 §2.2 `login`, 04-2f): the guard (`requireSession`) and the site lead
 * here. `?returnTo` is validated as a same-origin app path (`resolveOAuthReturnTo`, default
 * `/dashboard`); a signed-in user goes there at once, the others after the OAuth callback.
 * `?next` (AUTH-080) is an allowed in-app intent (`create-group`) that replaces the default page
 * with the page that opens it (`/dashboard?next=create-group`); an explicit returnTo wins.
 * `?locale` (from the site) is the registration locale when it is a supported locale code. The
 * content is the shared `SignInPanel` of the sign-in prompt (AUTH-079), with its h1. AUTH-081: the
 * entry a sign-in left for Google is marked (`isSignInEntryLeft`); a user already signed in when
 * the page first resolves the session came Back to it and goes to the dashboard, as after a plain
 * sign-in, not to its `returnTo` (an invite) again. A page the browser shows again from its
 * back-forward cache (`pageshow` with `persisted`) holds the session state and the sign-in screen
 * of the moment it was left (signed out, or a sign-in in progress), while the session may have
 * started since (Google sign-in in another document): the page reloads, so the session check and
 * the AUTH-081 rule above run again on the current session (#1130).
 */
const LoginPage = () => {
    const { t } = useTranslation('auth');
    const [searchParams] = useSearchParams();
    const locationState: unknown = useLocation().state;
    const { isAuthResolved, isLoggedIn } = useAuthStore(
        useShallow(state => ({
            isAuthResolved: selectIsAuthResolved(state),
            isLoggedIn: selectIsLoggedIn(state),
        })),
    );
    const validReturnTo = resolveOAuthReturnTo(
        searchParams.get('returnTo'),
        window.location.origin,
    );
    // AUTH-080: an allowed `?next` replaces only the default page; an explicit returnTo wins.
    const intent = resolveSignInIntent(searchParams.get(SIGN_IN_NEXT_PARAM));
    const returnTo =
        intent !== null && validReturnTo === DEFAULT_RETURN_TO
            ? signInIntentReturnTo(intent)
            : validReturnTo;

    // AUTH-081: the first resolved session this mount saw. Only a user already signed in then came
    // Back to the entry; a sign-in completed on this page (a later email step) keeps `returnTo`.
    // Limit: the app remounts on a user change (`UserQueryProvider` key), so an in-page sign-in
    // (#710 email step, off today) would reach a fresh mount that is already signed in.
    const [firstResolvedSignedIn, setFirstResolvedSignedIn] = useState<boolean | null>(null);
    if (isAuthResolved && firstResolvedSignedIn === null) {
        setFirstResolvedSignedIn(isLoggedIn);
    }
    const wasSignedInOnArrival = firstResolvedSignedIn ?? (isAuthResolved && isLoggedIn);

    // #1130: a restore from the back-forward cache re-checks the session with a fresh load. A
    // reload is never itself restored from the cache, so this runs once per restore.
    useEffect(() => {
        const onPageShow = (event: PageTransitionEvent) => {
            if (event.persisted) {
                window.location.reload();
            }
        };

        window.addEventListener('pageshow', onPageShow);
        return () => window.removeEventListener('pageshow', onPageShow);
    }, []);

    if (!isAuthResolved) {
        return (
            <PageLoader>
                <Text role="status" size="2" color={PROP_COLOR.neutral} align="center">
                    {t('signingIn')}
                </Text>
            </PageLoader>
        );
    }
    if (isLoggedIn) {
        return (
            <Navigate
                to={
                    wasSignedInOnArrival && isSignInEntryLeft(locationState)
                        ? DEFAULT_RETURN_TO
                        : returnTo
                }
                replace
            />
        );
    }

    return (
        <Container size="1" py={{ initial: '6', sm: '9' }}>
            <SignInPanel authOptions={{ returnTo, locale: searchParams.get('locale') }} />
        </Container>
    );
};

export { LoginPage };
