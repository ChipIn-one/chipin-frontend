import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Heading, Text } from '@radix-ui/themes';
import { ShieldCheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EMAIL_SIGN_IN_ENABLED } from 'constants/auth';
import type { SocialAuthOptions } from 'helpers/url';

import { AuthButtons, readInAppBrowser } from 'components/AuthButtons';
import { InAppBrowserNotice } from 'components/in-app-browser-notice/InAppBrowserNotice';
import { ModeLogotype } from 'components/mode-logotype';

import { SignInScene } from './SignInScene';

import styles from './SignInPanel.module.css';

const TRUST_ICON_SIZE = 16;

/** The three steps previewed under the value line (#1180), in `auth:steps.*`. */
const STEP_KEYS = ['createGroup', 'invite', 'addExpenses'] as const;

// #710 replaces this with the email step; the button is absent while the flag is off.
const openEmailSignIn = (): void => undefined;

interface Props {
    /** Without options the sign-in returns to this page; `/login` passes `returnTo` and `locale`. */
    authOptions?: SocialAuthOptions;
    /**
     * The "Sign in to ChipIn" heading under the logo: an h1 on `/login`; `none` in the modal,
     * whose Sheet header already shows the title.
     */
    heading?: 'h1' | 'none';
    /** #710 flag, a prop so tests cover both states. */
    emailSignInEnabled?: boolean;
    onEmailSignIn?: () => void;
}

/**
 * The sign-in content shared by the sign-in prompt (`AuthModal`) and `/login` (AUTH-079, boards
 * 1 b and 1 c; #1180 board a): the #763 scene, the logo, the title, the value line and the three
 * steps previewed in one line (Create a group, Invite people, Add expenses) on top; the actions,
 * the trust line and the new-account line in the bottom bar. In an in-app browser (AUTH-078,
 * board 1 c) only the logo, the title, the value line, the notice and the way out remain: no
 * scene, steps, Google, trust or new-account line. Nothing takes the focus on open.
 */
const SignInPanel = ({
    authOptions,
    heading = 'h1',
    emailSignInEnabled = EMAIL_SIGN_IN_ENABLED,
    onEmailSignIn = openEmailSignIn,
}: Props) => {
    const { t } = useTranslation('auth');
    const [inAppBrowser] = useState(readInAppBrowser);

    return (
        <Flex direction="column" align="center" gap="5" className={styles.root}>
            <Flex direction="column" align="center" gap="2" width="100%" className={styles.intro}>
                {inAppBrowser ? null : <SignInScene className={styles.scene} />}
                <ModeLogotype isSoloMode={false} isModeBadgeVisible={false} />
                {heading === 'none' ? null : (
                    <Heading as={heading} size="6" align="center">
                        {t('title')}
                    </Heading>
                )}
                <Text as="p" size="3" color={PROP_COLOR.neutral} align="center">
                    {t('subtitle')}
                </Text>
                {inAppBrowser ? (
                    <div className={styles.notice}>
                        <InAppBrowserNotice
                            kind={inAppBrowser.kind}
                            emailSignInEnabled={emailSignInEnabled}
                        />
                    </div>
                ) : (
                    // #1180 board a: the whole job previewed in one line of three numbered steps.
                    <ol className={styles.steps} aria-label={t('steps.label')}>
                        {STEP_KEYS.map((key, index) => (
                            <li key={key} className={styles.step}>
                                <span className={styles.stepNumber} aria-hidden="true">
                                    {index + 1}
                                </span>
                                {t(`steps.${key}`)}
                            </li>
                        ))}
                    </ol>
                )}
            </Flex>

            <Flex direction="column" gap="3" width="100%" maxWidth="360px" className={styles.bar}>
                <AuthButtons
                    authOptions={authOptions}
                    inAppBrowser={inAppBrowser}
                    emailSignInEnabled={emailSignInEnabled}
                    onEmailSignIn={onEmailSignIn}
                />
                {inAppBrowser ? null : (
                    <>
                        <Flex align="center" justify="center" gap="2">
                            <Text color={PROP_COLOR.neutral} className={styles.trustIcon}>
                                <ShieldCheckIcon size={TRUST_ICON_SIZE} aria-hidden="true" />
                            </Text>
                            <Text as="p" size="1" color={PROP_COLOR.neutral} align="center">
                                {t('trust')}
                            </Text>
                        </Flex>
                        <Text as="p" size="1" color={PROP_COLOR.neutral} align="center">
                            {t('newAccount')}
                        </Text>
                    </>
                )}
            </Flex>
        </Flex>
    );
};

export { SignInPanel };
