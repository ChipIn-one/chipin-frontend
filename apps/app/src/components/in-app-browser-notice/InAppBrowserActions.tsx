import { useId, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Box, Code, Flex, Text } from '@radix-ui/themes';
import { CopyIcon, MailIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { copyTextToClipboard } from 'helpers/clipboard';
import {
    buildAndroidChromeIntentUrl,
    canOpenInChrome,
    type InAppBrowser,
} from 'helpers/inAppBrowser';

import { Button } from 'basics/buttons';

import styles from './InAppBrowserActions.module.css';

type CopyState = 'idle' | 'copied' | 'failed';

interface Props {
    inAppBrowser: InAppBrowser;
    /** #710: "Continue with email" leads and the way to the browser becomes tertiary. */
    emailSignInEnabled: boolean;
    onEmailSignIn: () => void;
}

/**
 * AUTH-078: the actions of the in-app-browser sign-in (board 1 c), in place of Google. Until #710
 * the way out is the primary: "Open in browser" through an `intent://` URL in Android apps known to
 * hand it to the system (Instagram, Facebook, Telegram) with a secondary "Copy link"; elsewhere the
 * app-menu steps and a primary "Copy link". With email sign-in, "Continue with email" is the
 * primary and the way out tertiary. The page URL already carries the invite token; it only goes
 * to the clipboard, the intent or the manual-copy text on screen, never to logs.
 */
const InAppBrowserActions = ({ inAppBrowser, emailSignInEnabled, onEmailSignIn }: Props) => {
    const { t } = useTranslation('auth');
    const [href] = useState(() => window.location.href);
    const [intentUrl] = useState(() =>
        canOpenInChrome(inAppBrowser) ? buildAndroidChromeIntentUrl(href) : null,
    );
    const [copyState, setCopyState] = useState<CopyState>('idle');
    const addressLabelId = useId();
    const wayOutVariant = emailSignInEnabled ? 'tertiary' : 'primary';
    const stepsKey = inAppBrowser.platform === 'android' ? 'inApp.stepsAndroid' : 'inApp.stepsIos';

    const handleCopy = (): void => {
        // Clear the previous result first so a repeated identical one is announced again.
        setCopyState('idle');
        void copyTextToClipboard(href).then(
            result => setCopyState(result === 'copied' ? 'copied' : 'failed'),
            () => setCopyState('failed'),
        );
    };

    return (
        <Flex direction="column" gap="3">
            {emailSignInEnabled ? (
                <Button
                    variant="primary"
                    fullWidth
                    leadingIcon={<MailIcon aria-hidden="true" />}
                    onClick={onEmailSignIn}
                >
                    {t('email')}
                </Button>
            ) : null}
            {intentUrl ? (
                <>
                    <Button variant={wayOutVariant} fullWidth asChild>
                        <a href={intentUrl}>{t('inApp.open')}</a>
                    </Button>
                    {emailSignInEnabled ? null : (
                        <Button
                            variant="secondary"
                            fullWidth
                            leadingIcon={<CopyIcon aria-hidden="true" />}
                            onClick={handleCopy}
                        >
                            {t('inApp.copy')}
                        </Button>
                    )}
                </>
            ) : (
                <>
                    <Text as="p" size="2" color={PROP_COLOR.neutral} align="center">
                        {t(stepsKey)}
                    </Text>
                    <Button
                        variant={wayOutVariant}
                        fullWidth
                        leadingIcon={<CopyIcon aria-hidden="true" />}
                        onClick={handleCopy}
                    >
                        {t('inApp.copy')}
                    </Button>
                </>
            )}
            <Box role="status" aria-live="polite">
                {copyState === 'copied' ? (
                    <Text as="p" size="2" weight="medium" align="center">
                        {t('inApp.copied')}
                    </Text>
                ) : null}
                {copyState === 'failed' ? (
                    <Flex direction="column" gap="2">
                        <Text as="p" size="2" weight="medium">
                            {t('inApp.copyFailed')}
                        </Text>
                        <Box role="group" aria-labelledby={addressLabelId}>
                            <Text as="p" size="1" id={addressLabelId}>
                                {t('inApp.linkLabel')}
                            </Text>
                            <Code size="2" variant="ghost" className={styles.address}>
                                {href}
                            </Code>
                        </Box>
                    </Flex>
                ) : null}
            </Box>
        </Flex>
    );
};

export { InAppBrowserActions };
