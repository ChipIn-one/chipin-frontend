import { parseDeployTarget } from '../../cloudflare/deployTarget';

// The app origin of the site's buttons (spec 04 §4.4): PUBLIC_APP_ORIGIN of the site project
// (prod `https://app.chipin.one`, dev and preview `https://app-dev.chipin.one`).
const PROD_APP_ORIGIN = 'https://app.chipin.one';

/**
 * The validated app origin. A Vercel build (`VERCEL=1`) and a Workers deploy build
 * (`CHIPIN_DEPLOY_TARGET` set, docs/architecture/workers-release-flow.md §4) must set it, so a dev
 * or preview deploy never links to the prod app by accident; a local or CI build falls back to the
 * prod origin.
 */
const resolveAppOrigin = ({
    value,
    onVercel,
    deployTarget,
}: {
    value: string | undefined;
    onVercel: boolean;
    /** `process.env.CHIPIN_DEPLOY_TARGET`; unset in every Vercel, local and CI build. */
    deployTarget?: string | undefined;
}): string => {
    const target = parseDeployTarget(deployTarget);

    // A Workers build is never a Vercel build: one platform decides, not both (as the app).
    if (onVercel && target !== undefined) {
        throw new Error('CHIPIN_DEPLOY_TARGET must not be set in a Vercel build');
    }
    if (value === undefined || value === '') {
        if (onVercel) {
            throw new Error('PUBLIC_APP_ORIGIN must be set for a Vercel build of the site');
        }
        if (target !== undefined) {
            throw new Error(`PUBLIC_APP_ORIGIN must be set for CHIPIN_DEPLOY_TARGET=${target}`);
        }
        return PROD_APP_ORIGIN;
    }
    let url: URL;

    try {
        url = new URL(value);
    } catch {
        throw new Error(`PUBLIC_APP_ORIGIN is not a URL: ${value}`);
    }
    if (url.protocol !== 'https:' || url.origin !== value) {
        throw new Error(`PUBLIC_APP_ORIGIN must be a bare https origin, got ${value}`);
    }
    // A Workers production build links to the prod app, a dev or preview build never does.
    if (target !== undefined && (target === 'production') !== (url.origin === PROD_APP_ORIGIN)) {
        throw new Error(`PUBLIC_APP_ORIGIN ${value} does not match CHIPIN_DEPLOY_TARGET=${target}`);
    }
    return url.origin;
};

/**
 * The app sign-in of the site buttons (spec 04 §4.4): "Sign in/Get started" pass the page language
 * for a new account (`/login?locale=<code>`), the header "Open ChipIn" passes none (`/login`; a
 * signed-in visitor goes straight into the app).
 */
const appLoginUrl = (appOrigin: string, locale?: string): string =>
    locale === undefined
        ? `${appOrigin}/login`
        : `${appOrigin}/login?locale=${encodeURIComponent(locale)}`;

/**
 * "Create a group" on the use cases and comparison pages (#147, KB SITE-021, SITE-031): the app
 * sign-in in the page language. With `next=create-group` the app opens Create group on the
 * dashboard after sign-in, or at once when already signed in (KB AUTH-080).
 */
const appCreateGroupUrl = (appOrigin: string, locale: string): string =>
    `${appLoginUrl(appOrigin, locale)}&next=create-group`;

export { appCreateGroupUrl, appLoginUrl, PROD_APP_ORIGIN, resolveAppOrigin };
