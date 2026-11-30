import { useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { MailIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { detectInAppBrowser, type InAppBrowser } from 'helpers/inAppBrowser';
import { checkIsPwaInstalled } from 'helpers/pwa';
import { getSocialAuthUrl, type SocialAuthOptions } from 'helpers/url';

import { Button } from 'basics/buttons';

import GoogleIconSvg from 'assets/google-icon.svg?react';

import { InAppBrowserActions } from './in-app-browser-notice/InAppBrowserActions';

// AUTH-078: an in-app browser (Instagram, Facebook, Telegram, Threads, LINE, TikTok, LinkedIn,
// Android WebView) where Google refuses to sign in. An installed PWA is never one, whatever its
// user agent says. Both globals are checked: Node defines `navigator` but not `window`.
const readInAppBrowser = (): InAppBrowser | null => {
    if (
        typeof window === 'undefined' ||
        typeof navigator === 'undefined' ||
        checkIsPwaInstalled()
    ) {
        return null;
    }

    return detectInAppBrowser(navigator.userAgent, {
        hasTelegramWebviewProxy: 'TelegramWebviewProxy' in window,
    });
};

interface Props {
    /** Without options the sign-in returns to this page; `/login` passes `returnTo` and `locale`. */
    authOptions?: SocialAuthOptions;
    /** From {@link readInAppBrowser}: `null` in a normal browser and in an installed PWA. */
    inAppBrowser: InAppBrowser | null;
    /** #710: `EMAIL_SIGN_IN_ENABLED`, a prop so both states are testable. */
    emailSignInEnabled: boolean;
    /** #710: opens the email step; unreachable while email sign-in is off. */
    onEmailSignIn: () => void;
}

/**
 * The sign-in actions (AUTH-079, AUTH-078). A normal browser: "Continue with Google" (and
 * "Continue with email" under it once #710 ships). An in-app browser: no Google, which fails
 * there; the way out to a normal browser (or email) is the main action.
 */
const AuthButtons = ({ authOptions, inAppBrowser, emailSignInEnabled, onEmailSignIn }: Props) => {
    const { t } = useTranslation('auth');
    // Set while the browser leaves for the provider; the page unloads, nothing resets it.
    const [isGoogleLoginLoading, setIsGoogleLoginLoading] = useState(false);

    if (inAppBrowser) {
        return (
            <InAppBrowserActions
                inAppBrowser={inAppBrowser}
                emailSignInEnabled={emailSignInEnabled}
                onEmailSignIn={onEmailSignIn}
            />
        );
    }

    const handleGoogleSignIn = () => {
        const authUrl = getSocialAuthUrl('google', authOptions);

        setIsGoogleLoginLoading(true);
        window.location.assign(authUrl);
    };

    return (
        <Flex direction="column" gap="3">
            <Button
                variant="secondary"
                fullWidth
                leadingIcon={<GoogleIconSvg aria-hidden="true" />}
                loading={isGoogleLoginLoading}
                disabled={isGoogleLoginLoading}
                onClick={handleGoogleSignIn}
            >
                {t('google')}
            </Button>
            {emailSignInEnabled ? (
                <Button
                    variant="secondary"
                    fullWidth
                    leadingIcon={<MailIcon aria-hidden="true" />}
                    onClick={onEmailSignIn}
                >
                    {t('email')}
                </Button>
            ) : null}
        </Flex>
    );
};

export { AuthButtons, readInAppBrowser };
