import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';
import type { InAppBrowserKind } from 'helpers/inAppBrowser';

import { Banner } from 'basics/banner';

import styles from './InAppBrowserNotice.module.css';

/**
 * App names are brand names, the same in every language; other apps get the generic title.
 * `facebook` is generic too: the kind covers Facebook and Messenger alike.
 */
const APP_NAMES: Partial<Record<InAppBrowserKind, string>> = {
    telegram: 'Telegram',
    instagram: 'Instagram',
};

interface Props {
    kind: InAppBrowserKind;
    /** #710: with email sign-in the body offers email first, otherwise only the browser. */
    emailSignInEnabled: boolean;
}

/**
 * AUTH-078: the one-line notice of the in-app-browser sign-in (board 1 c): Google sign-in does not
 * work in this app's browser (`403 disallowed_useragent`), so `AuthButtons` offers no Google
 * button and leads with the way out. A warning `Banner` (#1011) that is part of the screen from
 * the start, so no live region. A named app's title and the body fit one line at 390 px in EN
 * and RU; on a narrower screen they wrap rather than cut.
 */
const InAppBrowserNotice = ({ kind, emailSignInEnabled }: Props) => {
    const { t } = useTranslation('auth');
    const appName = APP_NAMES[kind];
    const title = appName ? t('inApp.title', { app: appName }) : t('inApp.titleGeneric');

    return (
        <Banner variant="warning" role="none">
            <p className={cx(styles.line, styles.title)}>{title}</p>
            <p className={styles.line}>
                {t(emailSignInEnabled ? 'inApp.body' : 'inApp.bodyInterim')}
            </p>
        </Banner>
    );
};

export { InAppBrowserNotice };
