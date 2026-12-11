// Fixed values of the owner's promote tool (docs/architecture/workers-release-flow.md §6.2). The record format and
// the run rules come from scripts/workers-release.mjs (PR 4a), which the tool imports from the same `master` tip.

export {
    ASSET_WORKERS,
    PRODUCTION_WORKERS,
    REPOSITORY,
    RELEASE_OWNER,
    SHA_PATTERN,
    TAG_PATTERN,
    TARGET_WORKERS,
} from '../../scripts/workers-release.mjs';

/** The Wrangler config of each prod Worker, relative to the repository root; always used with `--env production`. */
export const WORKER_CONFIG = Object.freeze({
    'chipin-app': 'apps/app/wrangler.jsonc',
    'chipin-site': 'apps/site/wrangler.jsonc',
    'chipin-www': 'apps/site/wrangler.www.jsonc',
});

/** The `--targets` value of a Worker set, and the short names of `--reanchor`. */
export const SHORT_NAMES = Object.freeze({
    app: 'chipin-app',
    site: 'chipin-site',
    www: 'chipin-www',
});

/** Public hosts per Worker: the real ones, and the temporary `*-cutover` hosts of `--rehearsal` / `--cutover`. */
export const HOSTS = Object.freeze({
    real: Object.freeze({
        'chipin-app': 'app.chipin.one',
        'chipin-site': 'chipin.one',
        'chipin-www': 'www.chipin.one',
    }),
    cutover: Object.freeze({
        'chipin-app': 'app-cutover.chipin.one',
        'chipin-site': 'site-cutover.chipin.one',
        'chipin-www': 'www-cutover.chipin.one',
    }),
});

/** The account's `workers.dev` subdomain (owner step 3; the same constant as apps/*\/cloudflare/hostClass.ts). */
export const WORKERS_DEV_SUBDOMAIN = 'olegbalah';

/** The workflows the tool reads or dispatches (PR 4c adds the last three). */
export const RELEASE_WORKFLOW = 'release.yml';
export const RECEIPT_WORKFLOW = 'release-after-promote.yml';
export const RECEIPT_WORKFLOW_PATH = `.github/workflows/${RECEIPT_WORKFLOW}`;
export const FOLLOWUP_WORKFLOW = 'release-followup.yml';
export const DRIFT_WORKFLOW = 'workers-drift.yml';

/**
 * The receipt contract shared with release-after-promote.yml (PR 4c) and the `ChipIn-one/.github` registry (PR G):
 * the app receipt environment, its creator, the registry task and job, and the notice of the single receipt.
 */
export const APP_RECEIPT_ENVIRONMENT = 'Workers Production – chipin-app';
export const RECEIPT_CREATOR = 'github-actions[bot]';
export const RECEIPT_TASK = 'deploy:workers-production';
export const RECEIPT_JOB = 'receipt';
export const RECEIPT_NOTICE =
    /Production receipt: deployment ([1-9][0-9]{0,15}) for ([0-9a-f]{40})/gu;

/** Repository variables of the drift check (§6.2): the baseline phase and the owner's re-anchor. */
export const BASELINE_VARIABLE = 'WORKERS_DRIFT_BASELINE';
export const REANCHOR_VARIABLE = 'WORKERS_DRIFT_REANCHOR';

/** The drift check must have completed a run (any conclusion) within this window (review r3 S2). */
export const DRIFT_LIVENESS_MS = 12 * 60 * 60 * 1000;

/**
 * Q14 (owner step 5, §11): the Cloudflare `author_email` of each token, recorded by the owner. While `ownerAuthor`
 * is null, Q14 does not hold and the author rules are off. `releaseAuthor` is set only when the release token and the
 * dev token show different authors (r4 Nit 7). `sameVersionDeployIsNew`: whether `versions deploy <active>@100`
 * creates a new deployment; when false the tool uses the two-step fallback (r5 N-3).
 */
export const Q14 = Object.freeze({
    ownerAuthor: null,
    releaseAuthor: null,
    ciAuthors: Object.freeze([]),
    sameVersionDeployIsNew: true,
});

/** The Keychain item (macOS) that holds the owner's promote token (owner step 5: `chipin-workers-owner-promote`). */
export const KEYCHAIN_SERVICE = 'chipin-workers-owner-promote';
