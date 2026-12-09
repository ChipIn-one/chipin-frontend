# Release flow on Cloudflare Workers

Issue: ChipIn-one/chipin-frontend#1215 (parent #1054). Inputs: the
[go/no-go report](https://github.com/ChipIn-one/chipin-frontend/issues/1054#issuecomment-7385919879)
(sections 6–8), the
[owner decisions](https://github.com/ChipIn-one/chipin-frontend/issues/1054#issuecomment-7386860831),
the pilot branch `pilot/cf-dev-next` (`3b6bf94f`) and the backend owner's answers of 2026-12-08.

Status: spec, before the architecture review. Nothing here is built. Production stays on Vercel
until the cut-over release in [section 9](#9-cut-over-and-rollback).

## 1. Decisions this spec builds on

| #   | Decision                                                                                                                                                          | Source                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| D1  | Production Workers live in the Cloudflare account that holds the `chipin.one` zone (the backend owner's). Custom Domains attach directly; no Cloudflare for SaaS. | Owner decision 1; backend owner, 2026-12-08  |
| D2  | Production stays on Vercel until the Workers flow is done, then switches in one release.                                                                          | Owner decision 3                             |
| D3  | One fixed preview host is added to the staging `OAUTH_ALLOWED_REDIRECT_ORIGINS` and `CORS_ALLOWED_ORIGINS`: **`https://app-preview.chipin.one`** (section 5.3).   | Owner decision 5; backend owner (#1217)      |
| D4  | Who presses the production deploy, where the token lives and which GitHub environments exist is our call; the backend side adds no release requirement.           | Backend owner, 2026-12-08                    |
| D5  | Analytics move to Umami Cloud plus Cloudflare Web Analytics (#1216); out of scope here except where the script and its CSP go (section 8).                        | Owner decision 2                             |
| D6  | Jobs that hold a deploy or write token stay GitHub-hosted; secret-free build jobs may move to the self-hosted runner (#1055) by variable.                         | Report section 5, the pilot's `runs-on` rule |

What already works on staging (pilot run 47125744021): both Workers (`apps/app/cloudflare/worker.ts`,
`apps/site/cloudflare/worker.ts`, `wrangler.jsonc`, `_headers`, `_redirects` on the pilot branch)
serve the `vercel.json` headers byte for byte, the redirects, the SPA fallback, the `/join/:kind/:token`
rewrite, `/api` and `/api/stats` proxies with `no-store`, and pass the chromium e2e (17/17), the
service worker suite (4/4) and a manual Google sign-in. The pilot deploy workflow already has the trust
split this spec keeps: a secret-free build job, a deploy job that checks the artifact (only `app/dist`
and `site/dist`, no symlinks) and runs only pinned `wrangler` next to the token. Not yet covered: a
custom domain, the `www` redirect, invite share and join from a second account.

## 2. Current Vercel dependency inventory

Verified on `master` with `git grep -Ili vercel` and
`git grep -n 'VERCEL_ENV\|process.env.VERCEL\b\|VERCEL_GIT\|VERCEL_TOKEN\|VERCEL_PROJECT\|VERCEL_AUTOMATION\|vercel\[bot\]'`
(lockfile and `docs/superpowers` excluded).

### 2.1 Workflows (`.github/workflows/`)

| Workflow                            | Vercel dependency                                                                                                                         | Fate                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `release-on-production.yml`         | `deployment_status` from `vercel[bot]` Production; job `redeploy` with `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`              | Replaced by `release.yml` (PR 4); deleted in PR 6                                |
| `forward-production-deployment.yml` | `deployment_status`, creator `vercel[bot]`, app Production                                                                                | Becomes a job of `release.yml` (PR 4); deleted in PR 6                           |
| `prepare-release-qa.yml`            | `VERCEL_AUTOMATION_BYPASS_SECRET`; candidate = `vercel[bot]` Preview through `scripts/release-qa/runtime.mjs`                             | Reads our Preview Deployment, no bypass secret (PR 3)                            |
| `e2e-run.yml`                       | secret input `VERCEL_AUTOMATION_BYPASS_SECRET`, passed into the container and scanned as `VERCEL_BYPASS`                                  | Secret input removed (PR 3)                                                      |
| `e2e-sw.yml`                        | Preview of the PR from `scripts/e2e-sw-resolve-preview.mjs`; `pull_request.paths` lists `apps/app/vercel.json`, `vercel-ignore-build.mjs` | Resolver reads our Deployment; paths list the Worker files (PR 3)                |
| `indexnow.yml`                      | `deployment_status`, creator `vercel[bot]`, `Production – chipin-site`                                                                    | Called by `release.yml` after the site promote (PR 4); keeps `workflow_dispatch` |
| `e2e-smoke.yml`                     | comment only (line 49: "never … the Vercel bypass secret"); runs on the dev server                                                        | Comment fix (PR 6)                                                               |
| `screen-capture.yml`                | comment only (line 111); runs on the dev server and `astro preview`                                                                       | Comment fix (PR 6)                                                               |

### 2.2 Scripts (`scripts/`) and their tests

| Script                                                                   | Vercel dependency                                                                                  | Test file(s)                                                                   |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `deployment-environments.mjs`                                            | `APP_VERCEL_PROJECT`, `SITE_VERCEL_PROJECT`, environment names `Production – chipin-frontend` etc. | `deployment-environments.test.mjs`                                             |
| `forward-production-deployment.mjs`                                      | `CREATOR = 'vercel[bot]'`                                                                          | `forward-production-deployment.test.mjs`                                       |
| `redeploy-tagged-production.mjs`                                         | Vercel REST redeploy with `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`                                      | `redeploy-tagged-production.test.mjs`, `release-on-production.test.mjs`        |
| `release-notify.mjs`                                                     | text of the "redeploy of the tagged build" outcome                                                 | `release-notify.test.mjs`                                                      |
| `version-resolver.mjs`                                                   | `VERCEL_GIT_REPO_OWNER/SLUG`, `VERCEL_GIT_COMMIT_SHA`; remote tag lookup when `VERCEL=1`           | `version-resolver.test.mjs`                                                    |
| `vercel-ignore-build.mjs`                                                | Vercel Ignored Build Step (`VERCEL_ENV`, `VERCEL_GIT_PREVIOUS_SHA`, `VERCEL_GIT_COMMIT_REF`)       | `vercel-ignore-build.test.mjs`                                                 |
| `e2e-sw-resolve-preview.mjs`                                             | `vercel[bot]` Preview deployment and the `Vercel – chipin-frontend` commit status                  | `e2e-sw-resolve-preview.test.mjs`                                              |
| `release-qa/core.mjs`, `runtime.mjs`, `impact-rules.mjs`, `ui-paths.mjs` | trusted `vercel[bot]` deployment, bypass-secret probe, `apps/app/vercel.json` as an impact/UI path | `core.test.mjs`, `runtime.test.mjs`, `ui-paths.test.mjs`, `workflows.test.mjs` |
| `move-to-workspace.sh`                                                   | one-off 04-0 monorepo move; rewrites `vercel.json` and `vercel-build`                              | none; deleted in PR 6                                                          |
| `indexnow-ping.mjs`                                                      | none in the script; its test asserts the `vercel[bot]` guard of `indexnow.yml`                     | `indexnow-ping.test.mjs`                                                       |

That is the 12 scripts and 13 test files of the issue (`indexnow-ping.test.mjs` is the 13th test; it
tests the workflow guard, not the script).

### 2.3 App, site and package code

| File                                                                                                                                                                             | Read                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `apps/app/vite.config.ts` (`resolveSentryBuildConfig`)                                                                                                                           | `VERCEL_ENV` decides Sentry `enabled` / `environment` and requires `VITE_CHIPIN_ENV`                                  |
| `apps/app/scripts/sentry-sourcemaps.ts` (+ test)                                                                                                                                 | upload only when `VERCEL=1` and `VERCEL_ENV=production`                                                               |
| `apps/app/src/shared/lib/env.ts` (+ test)                                                                                                                                        | a `.vercel.app` host is always `dev`, and throws without `VITE_CHIPIN_ENV`                                            |
| `apps/app/src/constants/telemetry.ts`, `apps/app/src/helpers/telemetry.ts` (+ test)                                                                                              | `VERCEL_DOMAIN_SUFFIX`: a `.vercel.app` host reports Sentry environment `development`                                 |
| `apps/app/src/root.tsx`, `apps/app/package.json`                                                                                                                                 | `@vercel/analytics`, `@vercel/speed-insights` (#1216); scripts `vercel-build`; dev dependency `@vercel/routing-utils` |
| `apps/site/src/layouts/BaseLayout.astro`, `components/JoinPage.astro`, `components/landing/{HomePage,ComparePage,UseCasesPage}.astro`; `apps/site/src/lib/appOrigin.ts` (+ test) | `onVercel: process.env.VERCEL === '1'` makes `PUBLIC_APP_ORIGIN` required                                             |
| `apps/site/integrations/seoGuard.ts` (+ test), `apps/site/astro.config.ts`                                                                                                       | reads the CSP from `apps/site/vercel.json`; allows `/_vercel/insights` scripts                                        |
| `apps/app/vercel.json`, `apps/site/vercel.json`, `apps/app/vercel.config.test.js`, `apps/site/vercel.config.test.ts`                                                             | routing, headers, CSP, `ignoreCommand`, `git.deploymentEnabled`                                                       |
| `packages/tokens/src/theme-init.test.ts`, `apps/app/scripts/brand-plugin.ts`, `apps/app/scripts/private-spa-navigation.ts` (+ test), `apps/site/src/lib/joinScript.ts`           | check the CSP hash or the catch-all against `apps/app/vercel.json` / the site's `vercel.json`                         |
| `apps/app/e2e/support/config.ts` (+ test), `playwright.sw.config.ts`, `playwright.capture.config.ts`, `e2e/capture/*`                                                            | e2e allowlist `chipin-frontend-*-sylliks-projects.vercel.app`, `VERCEL_AUTOMATION_BYPASS_SECRET`; comments            |
| root `package.json`, `.prettierignore`                                                                                                                                           | `vercel-build` script, `@vercel/routing-utils` override; `**/vercel.json` ignored                                     |
| `apps/site/src/content/legal/{en,ru}/privacy.md`, `packages/i18n-content/common/{en,ru}.json`                                                                                    | Vercel named as hosting and analytics processor (legal text, owner-approved wording)                                  |

Docs that describe the Vercel flow: `DEPLOYMENT.md`, `docs/e2e-tests.md`,
`docs/engineering/release-qa.md`, `docs/engineering/frontend-production-completion-canary.md`,
`docs/engineering/rules/70-testing.md`, `docs/qa/README.md`, `docs/dependabot-security-updates.md`,
`docs/design-system/screens.md`, `AGENTS.md`, `README.md`.

## 3. Target topology

All Workers in the zone account (D1). One `wrangler.jsonc` per app with Wrangler environments, so
the Worker code is one file per app and only names, hosts and the API origin differ.

| Worker                | Serves                                                       | `/api` upstream              | `workers_dev` / `preview_urls` | Deployed version                      |
| --------------------- | ------------------------------------------------------------ | ---------------------------- | ------------------------------ | ------------------------------------- |
| `chipin-app`          | Custom Domain `app.chipin.one`                               | `https://api.chipin.one`     | off / off                      | the promoted release                  |
| `chipin-app-dev`      | Custom Domain `app-dev.chipin.one`                           | `https://api-dev.chipin.one` | off / off                      | the `master` tip                      |
| `chipin-app-preview`  | Custom Domain `app-preview.chipin.one`; version preview URLs | `https://api-dev.chipin.one` | on / on                        | the version pinned for manual QA      |
| `chipin-site`         | Custom Domain `chipin.one`                                   | `/api/stats` → prod API      | off / off                      | the promoted release                  |
| `chipin-site-dev`     | Custom Domains `dev.chipin.one`, `site-dev.chipin.one`       | `/api/stats` → dev API       | off / off                      | the `master` tip                      |
| `chipin-site-preview` | version preview URLs only                                    | `/api/stats` → dev API       | on / on                        | none needed                           |
| `chipin-www`          | Custom Domain `www.chipin.one`                               | none                         | off / off                      | the `www` → apex redirect (section 7) |

Rules carried over from the pilot and tightened:

- `ALLOWED_HOSTS` stays fail-closed (404 for any other host). The preview Workers add
  `ALLOWED_HOST_SUFFIX = -chipin-app-preview.<subdomain>.workers.dev` (one label, no dots) so version
  and alias preview hosts are served. The prod Worker allows only `app.chipin.one`, and has neither
  `workers.dev` nor preview URLs, so a prod build is never reachable on another host. This replaces
  the runtime `.vercel.app` → `dev` guard of `env.ts` and `telemetry.ts`.
- The API origin is a Worker variable (`API_ORIGIN`) per environment, checked against a fixed list
  of two values in code; `apiTarget` keeps the string concatenation and origin check of the pilot.
- `_headers` stays the source for static asset headers, with the worker's `SECURITY_HEADERS` for
  Worker responses; a test keeps both equal (the pilot's `worker.test.ts` compares them with
  `vercel.json` today, and with each other after PR 6).

## 4. Build and trust split

Every deploy workflow has the pilot's three steps: **build** (no secret, no environment, `npm ci`,
may run on the self-hosted runner) → **artifact check** (only `app/dist` and/or `site/dist`, no
symlink, no `wrangler*.json*` or `.wrangler/`) → **upload or deploy** (GitHub-hosted, pinned
`wrangler`, sparse checkout of `wrangler.jsonc` and `cloudflare/` only, token from a GitHub
environment).

Build inputs, all explicit (no platform variable is read):

| Variable                         | Values                                                 | Read by                                                                                    |
| -------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `VITE_CHIPIN_ENV`                | `dev`, `prod`                                          | `env.ts` (runtime environment), `vite.config.ts` (required on every deploy build)          |
| `CHIPIN_DEPLOY_TARGET`           | `preview`, `development`, `production`                 | `vite.config.ts` (Sentry `environment`, enabled), `sentry-sourcemaps.ts`, site `appOrigin` |
| `PUBLIC_APP_ORIGIN`              | `https://app.chipin.one`, `https://app-dev.chipin.one` | site build; required whenever `CHIPIN_DEPLOY_TARGET` is set                                |
| `VITE_SENTRY_DSN`, feature flags | as today in Vercel                                     | app build; move from the Vercel project settings to GitHub environment variables           |

`CHIPIN_DEPLOY_TARGET` is the one new variable: `VITE_CHIPIN_ENV=dev` covers both previews and
`app-dev`, but Sentry keeps them apart today (`preview` vs `development`). `production` with
`VITE_CHIPIN_ENV=dev` is refused at build time; `production` requires a release tag on the commit
(section 6.2). A build with neither variable is a local or CI build: Sentry off, no upload, as today.

`version-resolver.mjs` reads tags from the local clone only (deploy builds check out with
`fetch-depth: 0` and tags), so the Vercel remote lookup and its `VERCEL_GIT_*` reads go.

## 5. Previews

### 5.1 PR Preview per commit

New workflow `workers-preview.yml`, in two parts so the token never meets pull request code:

1. `pull_request` (and `push` to `master`) → job `scope` (section 5.4) → job `build` (no secret;
   `VITE_CHIPIN_ENV=dev`, `CHIPIN_DEPLOY_TARGET=preview`, site `PUBLIC_APP_ORIGIN=https://app-dev.chipin.one`)
   → artifact `workers-preview-<sha>` with `dist` and a `meta.json` (head SHA, PR number, scope).
2. `workflow_run` of (1), which runs the `master` copy of the workflow (a pull request cannot change
   it), environment `cf-dev` (deployment branch `master` only; secret `CLOUDFLARE_API_TOKEN`):
   download and check the artifact, then for each built app:
   `wrangler versions upload --env preview --tag <sha12> --message "PR #<n> <sha>" --preview-alias pr-<n>`
   (on `master`: alias `master`). The version id and preview URL come from Wrangler's output file
   (`WRANGLER_OUTPUT_FILE_PATH`, event `version-upload`), never from scraping the log.
3. The same job writes **our GitHub Deployment** for the head SHA with the REST API: environment
   `Preview – chipin-app` or `Preview – chipin-site`, `transient_environment: true`,
   `production_environment: false`, `required_contexts: []`, payload
   `{worker, version_id, alias_url}`, and a `success` status whose `environment_url` is the
   immutable version preview URL (`https://<version8>-chipin-app-preview.<subdomain>.workers.dev`).
   A failed upload posts `failure`. Permissions: `deployments: write`, `actions: read`.

On a `master` push the same build also goes to `chipin-app-dev` / `chipin-site-dev` with
`CHIPIN_DEPLOY_TARGET=development` (section 6.1): two artifacts from one job, because
`app-dev` reports Sentry `development`.

Note: events created with `GITHUB_TOKEN` start no other workflow (GitHub rule). Nothing may wait
for a `deployment_status` of our own Deployments; consumers poll (5.2) or are called directly (6.2).

### 5.2 Preview lookup for e2e, release QA and screen capture

`scripts/deployment-environments.mjs` gets the Workers names (`Preview – chipin-app`,
`Production – chipin-app`, the site's) and one trusted creator, `github-actions[bot]`, plus a check
that the Deployment was created by a run of `workers-preview.yml` on `master` (the status
`log_url` names the run; the run's `path` and `head_branch` are read back). The consumers keep their
logic and change only the source:

| Consumer                                                                | Change                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/e2e-sw-resolve-preview.mjs` / `e2e-sw.yml`                     | Wait for our `Preview – chipin-app` Deployment of the head SHA (or of the earlier equivalent PR commit, same rule). The "refused build" path reads our `failure` status instead of the `Vercel – chipin-frontend` commit status.                |
| `scripts/release-qa/core.mjs`, `runtime.mjs` / `prepare-release-qa.yml` | Trusted creator and environment as above; the zero-input walk picks the newest `master` SHA with green `frontend-ci` and a `success` Preview; `probePublicPreview` without the bypass secret.                                                   |
| `e2e-run.yml`, `apps/app/e2e/support/config.ts`                         | Allowlist `https://<label>-chipin-app-preview.<subdomain>.workers.dev` (one label, `<subdomain>` a constant) and `https://app-preview.chipin.one`; the Vercel pattern stays until PR 6; bypass secret removed. Production hosts stay forbidden. |
| `screen-capture.yml`, `screen-capture-pr.yml`                           | No change: captures run on the dev server and `astro preview`.                                                                                                                                                                                  |

Preview URLs are public (as Vercel Previews are today, DEPLOYMENT.md "Preview access"), so no
Access token or bypass secret is needed.

### 5.3 The fixed preview host: `app-preview.chipin.one`

Chosen host: **`https://app-preview.chipin.one`**, a Workers Custom Domain of `chipin-app-preview`.
This is the origin the backend owner adds to staging `OAUTH_ALLOWED_REDIRECT_ORIGINS` and
`CORS_ALLOWED_ORIGINS` (#1217). Why this host:

- It is in the existing `chipin.one` zone of the same account, so the Custom Domain attaches with no
  Cloudflare for SaaS and no extra certificate step (report section 7).
- It is one stable origin whatever version it serves; the backend validator checks only the origin
  (`OAuthRedirectValidator`, spec 04 §4.4), so one allowlist entry covers every pinned version.
  Version and alias hosts on `workers.dev` change per version or PR and depend on the account's
  `workers.dev` subdomain, so they cannot be allowlisted one by one.
- It is a separate host from `app-dev.chipin.one`, so pinning a PR for manual QA never changes what
  `app-dev` (the `master` tip) serves. The host-only `__Host-` refresh cookie and the PWA scope are
  per origin, so sessions on the two hosts do not mix.
- It follows the `app` / `app-dev` naming, stays `noindex`, and talks only to `api-dev`.

Pinning: `workers-preview-pin.yml` (`workflow_dispatch`, input PR number or SHA, environment
`cf-dev`) resolves that SHA's `Preview – chipin-app` Deployment and runs
`wrangler versions deploy <version_id>@100 --env preview`. No rebuild: the version already exists on
`chipin-app-preview`. It records a Deployment `Preview pin – app-preview.chipin.one` so the pinned SHA
is visible on the repository page. `prepare-release-qa.yml` pins the release candidate the same way;
one host means one pinned version at a time, and a release QA pin wins over a PR pin (the QA Issue
names the pinned SHA, and the resolver checks it before the round starts).

Sign-in on version preview URLs: Google sign-in works only on `app-preview.chipin.one`. The e2e
suites sign in through the staging provisioning API, not Google, but the `/api` proxy forwards the
browser `Origin`, which staging CORS checks. The preview Worker therefore maps `Origin` for its own
version and alias hosts: when the request `Origin` equals the request's own origin (a same-origin
request), the proxy sends `Origin: https://app-preview.chipin.one`; any other `Origin` passes
unchanged, so a cross-site request is still refused by the backend. Only the preview Worker does
this, never `chipin-app` or `chipin-app-dev`. This is a security-relevant choice for the
architecture review (section 12, Q3).

### 5.4 Path filters instead of `vercel-ignore-build`

`scripts/vercel-ignore-build.mjs` becomes `scripts/deploy-scope.mjs` with the same input rules
(DEPLOYMENT.md "Preview builds only for changed projects": app inputs, site inputs, the three icons
the site copies, the test and docs exclusions, the Dependabot runtime-tree rule). What goes:
`VERCEL_GIT_PREVIOUS_SHA`, the shallow-clone fetch and the `VERCEL_GIT_REPO_*` remote. The base is
the pull request base SHA from the event (full history checkout), so the decision is per pull request
head, not per previous deployment. Outputs `app` and `site` (`true`/`false`) gate the build steps.

- `master` pushes always build both (app-dev and release QA see every commit, as today).
- Force marker: `[preview build]`, `[preview build app]`, `[preview build site]` in the head commit
  message, or `workflow_dispatch` with a PR number.
- Undecidable cases build (no merge base, git error, unreadable lockfile), as today.
- The workflow-level `paths-ignore` of `docs/**` and `**/*.md` outside the shipped trees skips the
  run entirely; `deploy-scope.mjs` decides the rest.
- `e2e-sw.yml` keeps its `pull_request.paths`, with `apps/app/vercel.json` and
  `vercel-ignore-build.mjs` replaced by `apps/app/wrangler.jsonc`, `apps/app/cloudflare/**` and `scripts/deploy-scope.mjs`.

## 6. Development deploy and production release

### 6.1 `master` → `app-dev`, `dev.chipin.one`

The `master` part of `workers-preview.yml` deploys the `development` artifact with
`wrangler deploy --env dev` to `chipin-app-dev` and `chipin-site-dev` (both always, section 5.4).
A failed deploy leaves the previous version live and fails the run.

### 6.2 Release: tag, build once, upload, test, promote

New workflow `release.yml`, `workflow_dispatch` from `master` only, inputs `candidate_sha` (full SHA,
default: the SHA of the passed release QA round, else required) and `targets`
(`app+site` default, `app`, `site`). Jobs:

1. **guard** (read-only): the guard of today's `release-on-production.yml`, unchanged in substance:
   the SHA is on `master`, not older than the newest tag, its `.github/workflows` equals the `master`
   tip if untagged (#838), `frontend-ci` green on it. Plus: the release QA verdict of the SHA is
   `passed` or `NO_MANUAL_QA_REQUIRED` (`scripts/release-qa-*`), unless the input `skip_qa_check`
   is set by the owner (logged).
2. **release**: the org engine `ChipIn-one/.github/.github/workflows/release.yml` (pinned), as today:
   version from `## Version impact`, tag `vX.Y.Z` and GitHub Release on the SHA. The tag comes
   **before** the build, so the single production build carries the version and the Sentry release.
   This removes today's second "tagged redeploy" build.
3. **build** (no secret): checkout of the tag with tags, `VITE_CHIPIN_ENV=prod`,
   `CHIPIN_DEPLOY_TARGET=production`, site `PUBLIC_APP_ORIGIN=https://app.chipin.one`; the Sentry
   plugin injects debug IDs and writes `hidden` source maps but uploads nothing (no token in this job);
   the maps go to a separate artifact and are removed from `dist`. The job fails if the built
   version label is not the tag (`0.0.0-dev-…` is a red job, replacing the owner's manual check).
4. **sentry** (environment `production`, secret `SENTRY_AUTH_TOKEN`): pinned `sentry-cli`, no
   `npm ci`; creates the release `vX.Y.Z`, uploads the maps, finalizes. Source maps never reach
   Cloudflare.
5. **upload** (environment `production`, secret `CLOUDFLARE_API_TOKEN` = the prod token): artifact
   check, then `wrangler versions upload` to `chipin-app` / `chipin-site` with `--tag vX.Y.Z`, then
   `wrangler versions deploy <current>@100 <new>@0` so the new version is in the deployment with no
   traffic.
6. **smoke**: the pilot's `smoke.mjs` against `https://app.chipin.one` and `https://chipin.one` with
   `Cloudflare-Workers-Version-Overrides: chipin-app="<new>"` (headers, shell, redirects, asset
   revalidation, `/api` reachable with a read-only call, version label = tag). Prod data is only read.
7. **promote** (environment `production`): `wrangler versions deploy <new>@100` for each target.
   This is the promote of the tested version without a rebuild. Then our Deployment
   `Production – chipin-app` / `Production – chipin-site` with `production_environment: true` and a
   `success` status on the SHA.
8. **after promote**, called directly (no `deployment_status` trigger, section 5.1): forward the
   completion hint to the org sweep (`forward-production-deployment.mjs` logic, now a job),
   `release-qa-close.mjs`, IndexNow (`indexnow.yml` as `workflow_call`) when the site was promoted,
   and `release-notify.mjs` (the "redeploy" outcome becomes "promote").

Who presses it: the owner dispatches `release.yml`. The `production` GitHub environment has the
owner as required reviewer and deployment branch `master`, so a dispatch by anyone else waits for the
owner, and no pull request workflow can read the prod token. A failed smoke stops before promote: the
new version stays at 0%, and the tag and Release exist without a production deployment (same state
as a failed redeploy today); rerun from `upload`, or release the next SHA.

Rollback of a release: `release-rollback.yml` (`workflow_dispatch`, environment `production`,
input: a version tag or version id of `chipin-app` / `chipin-site`) runs
`wrangler versions deploy <previous>@100`; the dashboard **Deployments → Rollback** is the manual
equivalent. No rebuild; the tag stays, as today.

## 7. Custom Domains and the `www` redirect

Records in the existing zone (report section 7); Email Routing MX and TXT records stay untouched.

| Host                                    | Today                                      | Target                               | When            |
| --------------------------------------- | ------------------------------------------ | ------------------------------------ | --------------- |
| `app-preview.chipin.one`                | none                                       | Custom Domain → `chipin-app-preview` | PR 2            |
| `app-dev.chipin.one`                    | CNAME to Vercel                            | Custom Domain → `chipin-app-dev`     | after PR 2 soak |
| `dev.chipin.one`, `site-dev.chipin.one` | Vercel (`chipin-site` Preview)             | Custom Domains → `chipin-site-dev`   | after PR 2 soak |
| `app.chipin.one`                        | CNAME `cname.vercel-dns-017.com`           | Custom Domain → `chipin-app`         | cut-over        |
| `chipin.one`                            | Vercel (`chipin-site` Production)          | Custom Domain → `chipin-site`        | cut-over        |
| `www.chipin.one`                        | Vercel, `301` from `apps/site/vercel.json` | Custom Domain → `chipin-www`         | cut-over        |

A Custom Domain cannot be added while a CNAME or A/AAAA record for the host exists: the existing
record is deleted first, then the Custom Domain is created (Cloudflare creates the proxied record and
the edge certificate). Expect under a minute without a valid answer per host.

`www` → apex: a minimal Worker `chipin-www` (`apps/site/cloudflare/www-redirect.ts`, tested like the
other workers) answers every request with `301` to `https://chipin.one` + the same path and query,
with the site's HSTS header. It keeps decision #499 ("reviewed and rolled back with the site build"):
the rule lives in the repository and is deployed by `release.yml` with the site. Putting `www` on
`chipin-site` itself does not work, because static assets are served before Worker code and `www`
would serve duplicate pages. A zone Redirect Rule is the fallback if the owner's token cannot create
the extra Worker; it then lives outside the repository. Check:
`curl -sI 'https://www.chipin.one/ru/?a=1'` → `301`, `Location: https://chipin.one/ru/?a=1`.

## 8. Sentry, analytics and CSP after the move

- Sentry source maps: only the tagged production build of `release.yml` (job 4) uploads.
  `apps/app/scripts/sentry-sourcemaps.ts` decides from `CHIPIN_DEPLOY_TARGET=production` plus the
  tag; during the dual run (PR 4 to PR 6) it also keeps the Vercel rule so a Vercel Promote still
  uploads. `VITE_SENTRY_DSN` moves to GitHub environment variables (`production`, `cf-dev`).
- Analytics (#1216, owner decision 2): the site script and the inline `data-before-send` hook go into
  `apps/site/src/layouts/BaseLayout.astro` (pages that carry a token keep loading none, as today);
  the app replaces `<Analytics />` / `<SpeedInsights />` in `apps/app/src/root.tsx`. Their CSP goes
  into `apps/site/cloudflare/_headers` and `apps/app/cloudflare/_headers` and into each worker's
  `SECURITY_HEADERS` (`script-src` for the tracker host and the inline hook's hash, `connect-src` for
  the collector). `seoGuard.ts` and `theme-init.test.ts` read the CSP from `_headers` instead of
  `vercel.json` (PR 6). Cloudflare Web Analytics is added as a manual snippet on token-free pages;
  automatic injection on the Custom Domains stays off, because it cannot skip invite pages.

## 9. Cut-over and rollback

### 9.1 Before the cut-over

- PR 1–4 merged; `app-dev`, `dev.chipin.one` and `app-preview` on Workers for at least one week of
  normal work; at least one release QA round run against a Workers Preview.
- A rehearsal of `release.yml` on the prod Workers before they own any domain: a temporary Custom
  Domain `app-cutover.chipin.one` (`noindex`, in `ALLOWED_HOSTS` only for the rehearsal) proves
  upload, 0% deploy, override smoke and promote. It is removed after the cut-over.
- The owner records the current DNS records of `app.chipin.one`, `chipin.one` and `www.chipin.one`
  (type, value, proxy status, TTL) in the cut-over Issue; they are the rollback values.
- Vercel stays as is: projects, domains in the Vercel project settings, Git integration and
  `release-on-production.yml`. Vercel keeps building `master`, so a rollback target is always fresh.

### 9.2 Cut-over release (one owner session)

1. Run `release.yml` for the chosen SHA (promotes on the prod Workers; nothing public changes yet).
2. Delete the record of `app.chipin.one`, add the Custom Domain → `chipin-app`. Check the app: shell,
   headers, Google sign-in, `/api`, the version in Settings.
3. Same for `chipin.one` → `chipin-site`, then `www.chipin.one` → `chipin-www`. Check pages,
   `/join/...`, `/api/stats`, the `www` redirect, IndexNow key file.
4. Disable the Vercel `deployment_status` workflows (`gh workflow disable release-on-production.yml`,
   `forward-production-deployment.yml`) so a stray Vercel Promote cannot tag. Do not delete them
   yet. `indexnow.yml` stays enabled: `release.yml` calls it.

### 9.3 Rollback to Vercel (record switch back)

Within the rollback window (proposed: 14 days after the cut-over):

1. Remove the Custom Domains of `chipin-app`, `chipin-site`, `chipin-www` (dashboard or API).
2. Re-create the recorded Vercel records (DNS only, as before). Vercel still holds the domains and its
   last Production deployment, so it serves at once; the certificate is reissued by Vercel if needed.
3. `gh workflow enable release-on-production.yml forward-production-deployment.yml`; releases go
   through Vercel Promote again. A release tagged on Workers meanwhile is promoted in Vercel from its
   `master` Preview; the tag already exists, so the engine reports `ALREADY_RELEASED`.

Clients: same origins, same `/sw.js`, same cache headers, so an installed PWA updates normally in
both directions; the HSTS and `__Host-` cookie are per origin and unaffected. After the window, PR 6
removes the Vercel path and the owner disconnects the Vercel projects.

## 10. Follow-up PRs (order and scope)

Each PR keeps Vercel production untouched until PR 5; each is reviewed as usual, PR 4 with a deep
review (deploy token, release).

| #   | PR                                        | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Needs                            |
| --- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| 1   | Workers code on `master`                  | Bring `apps/{app,site}/cloudflare/` and `wrangler.jsonc` from the pilot with the environments of section 3 (`API_ORIGIN`, `ALLOWED_HOST_SUFFIX`, preview `Origin` mapping), `chipin-www` redirect worker, tests (header parity with `vercel.json`), `CHIPIN_DEPLOY_TARGET` in `vite.config.ts` / `sentry-sourcemaps.ts` / site `appOrigin` next to the Vercel rules. No workflow, no deploy.                                                                                                                                                                                        | —                                |
| 2   | Preview and dev deploy                    | `workers-preview.yml` (build, `workflow_run` upload, our Deployments, `master` → `chipin-*-dev`), `workers-preview-pin.yml`, `scripts/deploy-scope.mjs` (from `vercel-ignore-build.mjs`, which stays for Vercel), Workers names in `deployment-environments.mjs`, local-tag `version-resolver.mjs` path, DEPLOYMENT.md section "Workers previews".                                                                                                                                                                                                                                  | Owner steps 1–5, #1217           |
| 3   | Preview lookup on Workers                 | `e2e-sw-resolve-preview.mjs`, `release-qa/{core,runtime,impact-rules,ui-paths}.mjs`, `prepare-release-qa.yml` (pin the candidate), `e2e-run.yml` and `e2e/support/config.ts` (Workers allowlist, no bypass secret), `e2e-sw.yml` paths; tests; `docs/e2e-tests.md`, `docs/engineering/release-qa.md`. Vercel Previews of PRs can be turned off afterwards (owner step 8).                                                                                                                                                                                                           | PR 2 live for some days          |
| 4   | Release on Workers                        | `release.yml` (guard, engine, tagged build, Sentry job, upload, 0% + override smoke, promote, our Production Deployments, completion forward, QA close, IndexNow `workflow_call`, notify), `release-rollback.yml`, `release-notify.mjs` texts, `production` environment use, rehearsal on `app-cutover.chipin.one`.                                                                                                                                                                                                                                                                 | Owner steps 6–7; deep review     |
| 5   | Cut-over                                  | Docs-only PR merged right before the cut-over session: `DEPLOYMENT.md` describes Workers as production, Vercel as the rollback path, the runbook of section 9 and the record table. The session itself is section 9.2.                                                                                                                                                                                                                                                                                                                                                              | PR 4 rehearsal green             |
| 6   | Remove Vercel (after the rollback window) | Delete `release-on-production.yml`, `forward-production-deployment.yml`, `redeploy-tagged-production.mjs`, `vercel-ignore-build.mjs`, `move-to-workspace.sh`, both `vercel.json` and their tests; Vercel rules out of `env.ts`, `telemetry.ts`, `vite.config.ts`, `sentry-sourcemaps.ts`, `version-resolver.mjs`, site `onVercel`; `seoGuard` and `theme-init.test.ts` read `_headers`; `vercel-build` scripts, `@vercel/routing-utils`, `.prettierignore`; e2e Vercel pattern; docs and comments of section 2; privacy text (owner-approved). `@vercel/analytics` goes with #1216. | Owner confirms the window closed |

## 11. Owner steps

1. **Workers permissions in the zone account (open):** the backend owner grants the owner a role
   with Workers Scripts edit on the account and, for Custom Domains, Workers Routes and DNS edit on
   `chipin.one` (or attaches the Custom Domains himself on request).
2. **Workers Paid plan** ($5/month, report section 3) on that account; agree with the backend owner
   who pays.
3. Read the account's `workers.dev` subdomain and set the repository variable
   `CF_WORKERS_SUBDOMAIN`; set `CLOUDFLARE_ACCOUNT_ID` in both environments below.
4. **Two API tokens**, both Account → Workers Scripts → Edit on that account only, with an expiry:
   `chipin-workers-dev` and `chipin-workers-prod`. Cloudflare scopes this permission to the account,
   not to a Worker, so the separation is by GitHub environment and by who can run each workflow.
5. **GitHub environments:** `cf-dev` (deployment branch `master`; secret `CLOUDFLARE_API_TOKEN` = dev
   token; variables `VITE_SENTRY_DSN`, feature flags) and `production` (required reviewer: owner;
   deployment branch `master`; secrets `CLOUDFLARE_API_TOKEN` = prod token, `SENTRY_AUTH_TOKEN`;
   variable `VITE_SENTRY_DSN`).
6. Ask the backend owner to add `https://app-preview.chipin.one` to staging
   `OAUTH_ALLOWED_REDIRECT_ORIGINS` and `CORS_ALLOWED_ORIGINS` (#1217, already agreed).
7. Record the DNS rollback values and run the cut-over session (section 9).
8. After PR 3: turn off Vercel Previews of non-`master` branches (keeps the Vercel daily limit free
   during the dual run). After PR 6: disconnect both Vercel projects, delete `VERCEL_TOKEN`,
   `VERCEL_AUTOMATION_BYPASS_SECRET` and the Vercel variables.
9. Remove the pilot (report section 8), including the pilot origin on staging, once PR 2 is live.
10. Approve the privacy text change (hosting and analytics processors).

## 12. Risks and open questions

| #   | Item                                                                                                                                                                                                   | Proposal                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Owner's Workers permissions in the zone account are not granted yet.                                                                                                                                   | Blocks PR 2 deploys and every Custom Domain; PR 1 can start.                                                                                 |
| Q2  | The org completion sweep (`ChipIn-one/.github` `frontend-production-completion.yml`, `deployment-receipt`) and the release engine may expect `vercel[bot]` or the `Production – chipin-frontend` name. | Check before PR 4; a `ChipIn-one/.github` change may be needed for `Production – chipin-app` by `github-actions[bot]`.                       |
| Q3  | The preview Worker's `Origin` mapping (5.3) relaxes staging CORS for same-origin requests from version preview hosts.                                                                                  | Architecture review decides; alternative: e2e only on `app-preview.chipin.one` (serialised runs) or a backend pattern for the preview hosts. |
| Q4  | Static assets under a 0% version with the override header: the smoke must prove that asset requests follow the override, not only Worker code.                                                         | Prove in the PR 4 rehearsal; fallback: smoke right after promote with automatic `versions deploy <previous>@100` on failure.                 |
| Q5  | An account-wide Workers token: the dev token could deploy the prod Workers.                                                                                                                            | Mitigated by `workflow_run` on `master` only and environment rules; tokens with expiry; revisit if Cloudflare adds per-Worker scopes.        |
| Q6  | Tag before promote: a failed smoke leaves a tag and Release without a production deployment.                                                                                                           | Accept (same as a failed redeploy today); or ask the org engine for a "compute version only" mode and tag after promote.                     |
| Q7  | Cloudflare keeps a limited number of versions per Worker; old PR previews may disappear.                                                                                                               | Rerun `workers-preview.yml` for the PR; release candidates are recent.                                                                       |
| Q8  | One `app-preview` host for PR QA and release QA.                                                                                                                                                       | Release QA pin wins; a second fixed host would need another backend allowlist entry.                                                         |
| Q9  | Dual run doubles builds (Vercel and Workers) and keeps the Vercel daily limit in play.                                                                                                                 | Owner step 8 after PR 3.                                                                                                                     |
| Q10 | Rollback window length (proposed 14 days) and who pays the Workers plan.                                                                                                                               | Owner decides.                                                                                                                               |
| Q11 | Deep review of this spec is required before any implementation PR (issue acceptance).                                                                                                                  | Pending.                                                                                                                                     |
