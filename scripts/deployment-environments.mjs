// The one source of the GitHub Deployment environment names that belong to the app's Vercel project
// (chipin-frontend#801, spec 04 §1.5). With one Vercel project connected to this repository Vercel writes `Production`
// and `Preview`; once a second project (`chipin-site`) is connected it writes `Production – <project>` and
// `Preview – <project>` (U+2013 EN DASH between spaces) for each project. Release automation must match the app's names
// in both forms and never the site's (`Production – chipin-site`, `Preview – chipin-site`).
//
// Scripts call `isAppEnvironment`/`appEnvironmentNames`; workflow `if:` expressions embed `appEnvironmentCondition`,
// and scripts/deployment-environments.test.mjs fails when a workflow's condition drifts from this list.
// The site's names (`SITE_ENVIRONMENTS`, `siteEnvironmentCondition`, chipin-frontend#499) are in the last section; only
// site automation (indexnow.yml) uses them.

/** The Vercel project name of the app (the project whose Root Directory is `apps/app`). */
export const APP_VERCEL_PROJECT = 'chipin-frontend';

const SEPARATOR = ' – ';

/** @type {Readonly<Record<'Production' | 'Preview', readonly string[]>>} */
export const APP_ENVIRONMENTS = Object.freeze({
    Production: Object.freeze(['Production', `Production${SEPARATOR}${APP_VERCEL_PROJECT}`]),
    Preview: Object.freeze(['Preview', `Preview${SEPARATOR}${APP_VERCEL_PROJECT}`]),
});

const assertKind = kind => {
    if (kind !== 'Production' && kind !== 'Preview')
        throw new Error(`Unknown deployment kind ${String(kind)}; expected Production or Preview.`);
    return kind;
};

/** The environment names of the app for `kind`, the unsuffixed name first. */
export const appEnvironmentNames = kind => APP_ENVIRONMENTS[assertKind(kind)];

/** True when `environment` is one of the app's names for `kind` (exact, case-sensitive). */
export const isAppEnvironment = (kind, environment) =>
    typeof environment === 'string' && appEnvironmentNames(kind).includes(environment);

/**
 * The GitHub Actions expression that is true for the app's environments of `kind`, for a `deployment_status` event.
 * Embedded verbatim in workflow `if:` and `concurrency.group` expressions.
 */
export const appEnvironmentCondition = kind =>
    `contains(fromJSON('${JSON.stringify(appEnvironmentNames(kind))}'), github.event.deployment.environment)`;

// The site's Vercel project (Root Directory `apps/site`, chipin-frontend#499 item 7). Two projects are connected, so
// Vercel writes only the suffixed names for the site. Site automation embeds `siteEnvironmentCondition`; the app's
// names above never match the site's and the site's never match the app's.

/** The Vercel project name of the site (the project whose Root Directory is `apps/site`). */
export const SITE_VERCEL_PROJECT = 'chipin-site';

/** @type {Readonly<Record<'Production' | 'Preview', readonly string[]>>} */
export const SITE_ENVIRONMENTS = Object.freeze({
    Production: Object.freeze([`Production${SEPARATOR}${SITE_VERCEL_PROJECT}`]),
    Preview: Object.freeze([`Preview${SEPARATOR}${SITE_VERCEL_PROJECT}`]),
});

/** The environment names of the site for `kind`. */
export const siteEnvironmentNames = kind => SITE_ENVIRONMENTS[assertKind(kind)];

/** True when `environment` is one of the site's names for `kind` (exact, case-sensitive). */
export const isSiteEnvironment = (kind, environment) =>
    typeof environment === 'string' && siteEnvironmentNames(kind).includes(environment);

/** The GitHub Actions expression that is true for the site's environments of `kind`, as `appEnvironmentCondition`. */
export const siteEnvironmentCondition = kind =>
    `contains(fromJSON('${JSON.stringify(siteEnvironmentNames(kind))}'), github.event.deployment.environment)`;

// The Cloudflare Workers Deployments (chipin-frontend#1215, docs/architecture/workers-release-flow.md §5.2). All are
// written by GitHub Actions (`github-actions[bot]`), never by Vercel; the `Workers` prefix keeps them apart from the
// Vercel names above (`Production – chipin-site` and `Preview – chipin-site` are the Vercel site project's). The
// previews come from .github/workflows/workers-preview-deploy.yml, the pin of `app-preview.chipin.one` from
// .github/workflows/workers-preview-pin.yml, the production receipts from release-after-promote.yml (PR 4). A
// Deployment is a hint: readers check `environment_url` against the exact preview-host regex, and jobs that act with
// a token verify the version on Cloudflare.

/** @type {Readonly<Record<'app' | 'site', string>>} */
export const WORKERS_PREVIEW_ENVIRONMENTS = Object.freeze({
    app: `Workers Preview${SEPARATOR}chipin-app`,
    site: `Workers Preview${SEPARATOR}chipin-site`,
});

/** @type {Readonly<Record<'app' | 'site' | 'www', string>>} */
export const WORKERS_PRODUCTION_ENVIRONMENTS = Object.freeze({
    app: `Workers Production${SEPARATOR}chipin-app`,
    site: `Workers Production${SEPARATOR}chipin-site`,
    www: `Workers Production${SEPARATOR}chipin-www`,
});

/** The fixed preview host and the Deployment that records which SHA it serves (§5.3). */
export const APP_PREVIEW_HOST = 'app-preview.chipin.one';
export const PREVIEW_PIN_ENVIRONMENT = `Preview pin${SEPARATOR}${APP_PREVIEW_HOST}`;

/** Every Workers environment name; none equals (case-insensitively) a Vercel name. */
export const workersEnvironmentNames = () => [
    ...Object.values(WORKERS_PREVIEW_ENVIRONMENTS),
    ...Object.values(WORKERS_PRODUCTION_ENVIRONMENTS),
    PREVIEW_PIN_ENVIRONMENT,
];
