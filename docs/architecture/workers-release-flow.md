# Release flow on Cloudflare Workers

Issue: ChipIn-one/chipin-frontend#1215 (parent #1054). Inputs: the
[go/no-go report](https://github.com/ChipIn-one/chipin-frontend/issues/1054#issuecomment-7385919879)
(sections 6–8), the
[owner decisions](https://github.com/ChipIn-one/chipin-frontend/issues/1054#issuecomment-7386860831),
the pilot branch `pilot/cf-dev-next` (`3b6bf94f`) and the backend owner's answers of 2026-12-08.

Status: spec, revised after the deep architecture review r1 (changes requested: B1–B4, S1–S9,
N1–N10, Q2–Q11) and the owner decision D7 of 2026-12-09. Waiting for the re-review of the changed
sections and the backend confirmations of [section 12](#12-backend-confirmations-for-1217). Nothing
here is built.
Production stays on Vercel until the cut-over release in [section 9](#9-cut-over-and-rollback).

## 1. Decisions this spec builds on

| #   | Decision                                                                                                                                                                                                                                                                                                                                                              | Source                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| D1  | Production Workers live in the Cloudflare account that holds the `chipin.one` zone (the backend owner's). Custom Domains attach directly; no Cloudflare for SaaS.                                                                                                                                                                                                     | Owner decision 1; backend owner, 2026-12-08 |
| D2  | Production stays on Vercel until the Workers flow is done, then switches in one release.                                                                                                                                                                                                                                                                              | Owner decision 3                            |
| D3  | One fixed preview host is added to the staging `OAUTH_ALLOWED_REDIRECT_ORIGINS` and `CORS_ALLOWED_ORIGINS`: **`https://app-preview.chipin.one`** (section 5.3).                                                                                                                                                                                                       | Owner decision 5; backend owner (#1217)     |
| D4  | Who presses the production deploy, where the token lives and which GitHub environments exist is our call; the backend side adds no release requirement.                                                                                                                                                                                                               | Backend owner, 2026-12-08                   |
| D5  | Analytics move to Umami Cloud plus Cloudflare Web Analytics (#1216); out of scope here except where the script and its CSP go (section 8).                                                                                                                                                                                                                            | Owner decision 2                            |
| D6  | Jobs that hold a token stay GitHub-hosted. The production build (`release.yml` job 3) and the `master` build that feeds `app-dev` run only on GitHub-hosted runners, or on ephemeral runners that never run pull request jobs; never on the shared self-hosted runner (#1055). Only secret-free, non-production builds (PR previews) may use that runner by variable. | Report section 5; review r1 B3              |
| D7  | The repository becomes private on GitHub Free (no upgrade). Production is promoted **only by the owner, locally**, with his own Cloudflare token that never enters GitHub. CI never holds a token meant for a prod promote and never deploys to a prod Worker.                                                                                                        | Owner, 2026-12-09 (review r1 B2)            |

**D7 in detail (owner decision, 2026-12-09).** On GitHub Free, environment secrets and required
reviewers exist only for public repositories. After the repository goes private, every Actions
secret is a repository secret, readable by any workflow on any branch pushed by anyone with write
access, and no environment can gate a job on the owner. Therefore:

- No GitHub environment protects a token, and no `production` / `cf-production` environment gate
  exists. CI secrets are repository secrets (section 11).
- The production promote is a repository script the owner runs on his machine,
  `npm run release:promote -- <tag>` (section 6.2), with his own token and the pinned `wrangler` of
  the repository. Rollback is the same script with an older tag.
- CI only **uploads** versions to the prod Workers (`wrangler versions upload`, no traffic change).
  No workflow runs `versions deploy` or `deploy` against `chipin-app`, `chipin-site` or `chipin-www`.

**Residual risk (accepted).** The CI token has Workers Scripts Edit on the account, the minimum
scope Cloudflare offers, so it can technically upload to and deploy the prod Workers too. Whoever has
write access to the repository can read it from a branch workflow. Mitigations:

- CI only uploads versions; no workflow deploys to a prod Worker (a test over `.github/workflows`
  asserts it).
- Tokens named per purpose, so the Cloudflare audit log shows which one acted; 90-day expiry with a
  renewal reminder; no Zone or DNS permission.
- Write access to the repository is limited to the owner (agents act as the owner).
- A scheduled read-only drift check (`workers-drift.yml`, section 6.2) alerts when the active
  deployment of a prod Worker differs from the last owner promote.

Splitting dev and preview into another Cloudflare account is not possible while `app-dev` and
`app-preview` are Custom Domains on the `chipin.one` zone in the backend owner's account (D1).

What already works on staging (pilot run 47125744021): both Workers (`apps/app/cloudflare/worker.ts`,
`apps/site/cloudflare/worker.ts`, `wrangler.jsonc`, `_headers`, `_redirects` on the pilot branch)
serve the `vercel.json` headers of the dev hosts, the redirects, the SPA fallback, the
`/join/:kind/:token` rewrite, `/api` and `/api/stats` proxies with `no-store`, and pass the chromium
e2e (17/17), the service worker suite (4/4) and a manual Google sign-in. Header parity holds per
host, not file to file: the site's `vercel.json` sets `X-Robots-Tag: noindex, nofollow` only on the
dev and preview hosts, while the pilot's single `_headers` sets it on `/*`, which is right for dev and
wrong for `chipin.one` (section 3, generated headers). The pilot deploy workflow already has the
trust split this spec keeps: a secret-free build job, a deploy job that checks the artifact (only
`app/dist` and `site/dist`, no symlinks) and runs only pinned `wrangler` next to the token. Not yet
covered: a custom domain, the `www` redirect, invite share and join from a second account, the prod
API behind the proxy.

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
the Worker code is one file per app. What differs per host (API upstream, `Origin` rewrite, robots
headers) is decided in code by the host class, not by a Wrangler variable.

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

- **Host classes in code.** The Worker lowercases the `Host` (port stripped) and maps it to one
  class; anything else is a 404 (fail-closed `ALLOWED_HOSTS`):
  - `prod`: `app.chipin.one` (site: `chipin.one`), plus `app-cutover.chipin.one` only while the
    rehearsal of section 9.1 runs (a code constant, removed in PR 5).
  - `dev`: `app-dev.chipin.one` (site: `dev.chipin.one`, `site-dev.chipin.one`).
  - `preview`: `app-preview.chipin.one` and hosts matching exactly
    `^[a-z0-9-]+-chipin-app-preview\.<sub>\.workers\.dev$` (site: `-chipin-site-preview`), one label,
    no dots. `<sub>` is the account's `workers.dev` subdomain as a committed constant, not a
    variable.

  Each Worker accepts only its own class (`chipin-app` only `prod`, `chipin-app-dev` only `dev`,
  `chipin-app-preview` only `preview`). Unit tests cover case variants, ports, extra labels, a
  look-alike suffix and every class boundary. This replaces the runtime `.vercel.app` → `dev` guard
  of `env.ts` and `telemetry.ts`.

- **API upstream by host class**, not by a variable: the prod API only for the `prod` class, the dev
  API for `dev` and `preview` (every `workers.dev` host included). A misconfigured preview
  environment therefore cannot point PR code at the prod API. `apiTarget` keeps the string
  concatenation and origin check of the pilot. This mirrors `vercel.json`, which keys
  `api.chipin.one` to the host today.
- **`Origin` rewrite only in the `preview` class** (section 5.3); tests prove that the `prod` and
  `dev` classes never rewrite.
- **Proxy header hygiene.** The `/api` and `/api/stats` proxies drop the client's forwarding and
  hop-by-hop headers (`X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `X-Real-IP`,
  `Forwarded`, `Connection`, `Keep-Alive`, `TE`, `Trailer`, `Transfer-Encoding`, `Upgrade`,
  `Proxy-*`), then set `X-Forwarded-For` from the incoming `CF-Connecting-IP` and `X-Forwarded-Host`
  from the request host. Which header the API trusts for the client IP is a backend confirmation
  (section 12). Unit tests cover spoofed headers; the rehearsal (section 9.1) checks what the prod
  API sees.
- **Static assets are served before Worker code** on every host routed to a Worker, so the host
  classes protect only Worker paths (`/api`, the fallback). The prod and dev builds stay off other
  hosts only because `workers_dev` and `preview_urls` are really off on those Workers. These settings
  are applied by `wrangler deploy`, not by `versions upload` / `versions deploy`, and a new Worker
  starts with `workers_dev` on; so each Worker is created once by the owner's bootstrap step (section 11) with the settings of the table, and the smoke asserts that `chipin-app.<sub>.workers.dev`,
  `chipin-site.<sub>.workers.dev` and the `-dev` equivalents serve no app.
- **Custom Domains are managed outside `wrangler.jsonc`** (owner, dashboard or API, section 7). The
  file declares none, so `wrangler deploy --env dev` works with a Scripts-only token, and no deploy
  can attach `app.chipin.one` early.
- **Generated `_headers`.** Static asset headers cannot vary by Wrangler environment, so the build
  generates `dist/_headers` and the Worker's `SECURITY_HEADERS` from one source per
  `CHIPIN_DEPLOY_TARGET`:
  - `production`: the site has no `X-Robots-Tag` except under `/join/*` (as `vercel.json` for
    `chipin.one`); the app follows its `vercel.json` for `app.chipin.one`.
  - `development`, `preview`, and a build without a target: `X-Robots-Tag: noindex, nofollow` on
    `/*` (fail-safe default).

  A test per target compares the generated headers with the `vercel.json` headers of the matching
  host and checks both outputs are equal; the smoke asserts the robots header per host (section
  6.2).

## 4. Build and trust split

Every deploy workflow has the pilot's three steps: **build** (no secret, no environment, `npm ci`;
the runner rule of D6) → **artifact check** (only `app/dist` and/or `site/dist`, no symlink, no
`wrangler*.json*` or `.wrangler/`) → **upload or deploy** (GitHub-hosted, pinned `wrangler`, sparse
checkout of `wrangler.jsonc` and `cloudflare/` only, token from a repository secret, D7). The prod
promote is not a workflow step: the owner runs it locally (section 6.2).

Runners (D6): the build of a PR preview may run on the self-hosted runner. The `master` build (it
feeds `app-dev`, which is same-site with prod, section 5.3) and the production build of
`release.yml` run only on GitHub-hosted runners, or on an ephemeral runner that never runs pull
request jobs. A persistent runner that ran a PR job can carry a poisoned npm cache, `~/.npmrc`,
toolchain or `PATH` shim into the next build, and the artifact check inspects only the shape of
`dist`. In the private repository GitHub-hosted minutes count against the Free plan quota (2,000
minutes a month); release builds are few and acceptable, the per-push `master` build is the larger
consumer and moves to an ephemeral runner if the quota gets tight.

The repository default `GITHUB_TOKEN` permission is read-only (owner step); every workflow declares
what it needs.

Build inputs, all explicit (no platform variable is read):

| Variable                         | Values                                                 | Read by                                                                                                                          |
| -------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_CHIPIN_ENV`                | `dev`, `prod`                                          | `env.ts` (runtime environment), `vite.config.ts` (required on every deploy build)                                                |
| `CHIPIN_DEPLOY_TARGET`           | `preview`, `development`, `production`                 | `vite.config.ts` (Sentry `environment`, enabled), `sentry-sourcemaps.ts`, site `appOrigin`, the `_headers` generator (section 3) |
| `PUBLIC_APP_ORIGIN`              | `https://app.chipin.one`, `https://app-dev.chipin.one` | site build; required whenever `CHIPIN_DEPLOY_TARGET` is set                                                                      |
| `VITE_SENTRY_DSN`, feature flags | as today in Vercel                                     | app build; move from the Vercel project settings to repository variables (D7: no environments)                                   |

`CHIPIN_DEPLOY_TARGET` is the one new variable: `VITE_CHIPIN_ENV=dev` covers both previews and
`app-dev`, but Sentry keeps them apart today (`preview` vs `development`). `production` with
`VITE_CHIPIN_ENV=dev` is refused at build time; `production` requires a release tag on the commit
(section 6.2). A build with neither variable is a local or CI build: Sentry off, no upload, noindex
headers, as today.

`version-resolver.mjs` reads tags from the local clone only (deploy builds check out with
`fetch-depth: 0` and tags), so the Vercel remote lookup and its `VERCEL_GIT_*` reads go.

## 5. Previews

### 5.1 PR Preview per commit

New workflow `workers-preview.yml`, in two parts so the token never meets pull request code:

1. `pull_request` (and `push` to `master`) → job `scope` (section 5.4) → job `build` (no secret;
   `VITE_CHIPIN_ENV=dev`, `CHIPIN_DEPLOY_TARGET=preview`, site
   `PUBLIC_APP_ORIGIN=https://app-dev.chipin.one`) → artifact `workers-preview-<sha>` with `dist` and
   a `meta.json` (head SHA, PR number, scope).
2. `workflow_run` of (1), which runs the `master` copy of the workflow (a pull request cannot change
   it), repository secret `CLOUDFLARE_API_TOKEN_DEV` (D7: no environment can restrict it to
   `master`, so the `workflow_run` split and the rules below are what keep it away from PR code in
   this workflow). Every value that names the build comes from the event, never from the artifact:
   - SHA: `github.event.workflow_run.head_sha`.
   - PR number: `workflow_run.pull_requests[0].number`, else an API lookup of the SHA's pull requests
     in this repository (`GET /repos/{repo}/commits/{sha}/pulls`, open, head repository = this one).
   - Fork rule: the job uploads only when
     `workflow_run.head_repository.full_name == github.repository`. A fork PR gets no upload
     (Vercel's Git Fork Protection is what blocks fork previews today; forks stay possible for
     collaborators after the repository goes private).
     A maintainer may upload one fork PR by dispatching `workers-preview.yml` with inputs `pr` and the
     full head `sha` after reading the diff; the run refuses if the PR head moved. This follows the
     `e2e-sw` rule that refuses a fork PR on its own (`docs/e2e-tests.md`).
   - `meta.json` is only a cross-check: each field must match its regex (SHA `^[0-9a-f]{40}$`, PR
     `^[1-9][0-9]{0,6}$`, scope `^(app|site|app\+site)$`) and equal the event value, or the job fails.
   - All values reach `run:` only through `env:` and are validated there; none is interpolated with
     `${{ }}` into a script.

   Then it downloads and checks the artifact, and for each built app runs
   `wrangler versions upload --env preview --tag <sha12> --message "PR #<n> <sha>" --preview-alias pr-<n>`
   (on `master`: alias `master`). The version id and preview URL come from Wrangler's output file
   (`WRANGLER_OUTPUT_FILE_PATH`, event `version-upload`), never from scraping the log.

3. The same job writes **our GitHub Deployment** for the event's head SHA with the REST API:
   environment `Preview – chipin-app` or `Preview – chipin-site`, `transient_environment: true`,
   `production_environment: false`, `required_contexts: []`, payload
   `{worker, version_id, alias_url}`, and a `success` status whose `environment_url` is the
   immutable version preview URL (`https://<version8>-chipin-app-preview.<sub>.workers.dev`). A failed
   upload posts `failure`. Permissions: `deployments: write`, `actions: read`.

On a `master` push the same build (GitHub-hosted, D6) also produces the `development` artifact
(`CHIPIN_DEPLOY_TARGET=development`, section 6.1): two artifacts from one job, because `app-dev`
reports Sentry `development`.

Ordering: two quick pushes, or two PR commits, can finish out of order. Uploads and deploys run in a
`concurrency` group per target (`workers-dev`, `workers-preview-pr-<n>`, `workers-preview-master`)
with `cancel-in-progress: false`, and a deploy or alias move is skipped (with a notice) when the SHA
already live there is a descendant of this one (`git merge-base --is-ancestor`). The version is still
uploaded and its Deployment written, so the per-commit lookup works.

Note: events created with `GITHUB_TOKEN` start no other workflow (GitHub rule). Nothing may wait
for a `deployment_status` of our own Deployments; consumers poll (5.2) or are called directly (6.2).

### 5.2 Preview lookup for e2e, release QA and screen capture

`scripts/deployment-environments.mjs` gets the Workers names (`Preview – chipin-app`,
`Production – chipin-app`, the site's) and their creators: `github-actions[bot]` for Preview
Deployments, the owner's account for Production Deployments (the promote script, section 6.2). The
Preview creator and the status `log_url` are not proof: every workflow with `deployments: write` posts as
`github-actions[bot]`, a same-repository branch can declare that permission, and `log_url` is free
text. So:

- Consumers treat the Deployment as a hint and check `environment_url` against the exact preview-host
  regex of section 3.
- Jobs that act with a token on a Deployment's payload (the pin of section 5.3, the release QA pin)
  verify the version on Cloudflare, the source of truth for the account:
  `wrangler versions view <version_id> --json` must show the tag equal to the expected `sha12` and a
  message naming the expected full SHA, on the expected Worker.

The consumers keep their logic and change only the source:

| Consumer                                                                | Change                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/e2e-sw-resolve-preview.mjs` / `e2e-sw.yml`                     | Wait for our `Preview – chipin-app` Deployment of the head SHA (or of the earlier equivalent PR commit, same rule). The "refused build" path reads our `failure` status instead of the `Vercel – chipin-frontend` commit status. Fork PRs stay refused.                                                                                 |
| `scripts/release-qa/core.mjs`, `runtime.mjs` / `prepare-release-qa.yml` | Environment and URL check as above; the zero-input walk picks the newest `master` SHA with green `frontend-ci` and a `success` Preview; the pin verifies the version on Cloudflare; `probePublicPreview` without the bypass secret.                                                                                                     |
| `e2e-run.yml`, `apps/app/e2e/support/config.ts`                         | Allowlist only version and alias hosts `https://<label>-chipin-app-preview.<sub>.workers.dev` (one label, `<sub>` a constant). `app-preview.chipin.one` is **not** in the e2e allowlist: its content changes with every pin (section 5.3). The Vercel pattern stays until PR 6; bypass secret removed. Production hosts stay forbidden. |
| `screen-capture.yml`, `screen-capture-pr.yml`                           | No change: captures run on the dev server and `astro preview`.                                                                                                                                                                                                                                                                          |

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

Decision (review r1, Q8): keep one host and enforce the lock below. If PR-level manual QA with Google
sign-in turns out to be frequent, a second host `app-qa.chipin.one` is asked for in the same #1217
request (optional, section 12), so the backend owner gets one precise ask.

**Threat: PR code same-site with prod.** Every `*.chipin.one` host is one site; today previews run on
`*.vercel.app`, a different site. A PR build pinned on `app-preview` (or deployed to `app-dev`) can
make same-site requests to `https://app.chipin.one/api/...`, so `SameSite` cookies are sent; the only
barrier is whether the prod backend rejects a non-allowlisted `Origin` on state-changing requests (a
missing `Access-Control-Allow-Origin` does not stop a no-cors `POST`, for example
`/api/auth/refresh`). The page can also set `Domain=chipin.one` cookies that reach prod; `__Host-`
cookies are safe from this, any other cookie the backend reads is not. Version hosts share
`<sub>.workers.dev` (one site under the public suffix list) with any other Worker of the account.
Mitigations: pinning refuses fork PRs and SHAs that are on no branch of this repository; the
`master`-only rule for `app-dev` (section 6.1); and the backend confirmations of section 12.

**Pinning.** `workers-preview-pin.yml` (`workflow_dispatch`, input PR number or SHA, optional
`force`, secret `CLOUDFLARE_API_TOKEN_DEV`, `concurrency: app-preview-pin` without cancel):

1. Refuses a fork PR and a SHA that is on no branch of this repository.
2. Resolves the SHA's `Preview – chipin-app` Deployment and verifies the version on Cloudflare
   (section 5.2).
3. Refuses to replace an open release QA pin unless `force` is set (logged in the QA Issue).
4. Runs `wrangler versions deploy <version_id>@100 --env preview`. No rebuild: the version already
   exists on `chipin-app-preview`.
5. Records a Deployment `Preview pin – app-preview.chipin.one` so the pinned SHA is visible on the
   repository page.

`prepare-release-qa.yml` pins the release candidate the same way and names the pinned SHA in the QA
Issue. The QA round re-checks the pinned SHA at its end (`release-qa-close.mjs` reads the
`Preview pin` Deployment and refuses a mismatch). The host is a PWA origin, so a tester's service
worker may still serve the previous pin: testers check that the build label in Settings equals the
pinned SHA before testing (in `docs/engineering/release-qa.md`).

**Sign-in on version preview URLs.** Google sign-in works only on `app-preview.chipin.one`. The e2e
suites sign in through the staging provisioning API, not Google, but the `/api` proxy forwards the
browser `Origin`, which staging CORS checks. The `preview` host class therefore rewrites `Origin`
for its own version and alias hosts. Decision (review r1, Q3): **accepted, with these conditions**:

- The rewrite happens only when the serialized request `Origin` equals the request's own origin
  exactly, and, when `Sec-Fetch-Site` is present, it is `same-origin`. Then the proxy sends
  `Origin: https://app-preview.chipin.one`.
- Cross-site, `null` and absent `Origin` pass unchanged, so the backend still refuses other sites.
- Only the `preview` host class rewrites, in code (section 3); tests prove `chipin-app` and
  `chipin-app-dev` never do.
- Unit tests cover cross-site, `null`, absent, case variants and another preview label.
- The backend owner confirms that `Origin` is used only for CORS/CSRF, never to build redirects or
  links (section 12).

Why it is safe: a browser sends an `Origin` equal to the target's own origin only for a same-origin
request, so the rewrite tells the backend nothing beyond "same-origin, with this host's own
host-only cookies"; non-browser clients can send any `Origin` anyway. The OAuth redirect stays
fail-closed: `getChipInAppUrl()` = `location.origin` is a `workers.dev` host, which the backend
rejects. Rejected alternatives: a backend wildcard for the preview hosts (real cross-origin grants for
every preview, fork builds included), and e2e only on `app-preview` (serialises everything and
collides with the QA pin).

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
  `vercel-ignore-build.mjs` replaced by `apps/app/wrangler.jsonc`, `apps/app/cloudflare/**` and
  `scripts/deploy-scope.mjs`.

## 6. Development deploy and production release

### 6.1 `master` → `app-dev`, `dev.chipin.one`

The `workflow_run` job of `workers-preview.yml` deploys the `development` artifact with
`wrangler deploy --env dev` to `chipin-app-dev` and `chipin-site-dev` (both always, section 5.4) only
when all of these hold: `workflow_run.event == 'push'`,
`workflow_run.head_repository.full_name == github.repository`, `workflow_run.head_branch == 'master'`
and `workflow_run.conclusion == 'success'`. The branch name alone is not enough: a fork's branch named
`master` has the same `head_branch`. The SHA is the event's `head_sha` (section 5.1); the
`concurrency` and descendant rules of section 5.1 apply. A failed deploy leaves the previous version
live and fails the run.

### 6.2 Release: tag, build once, upload (CI); promote (owner, locally)

The release has two halves (D7): CI tags, builds and **uploads** the tested-to-be version to the
prod Workers without traffic; the owner **promotes** it from his machine with his own token.

New workflow `release.yml`, `workflow_dispatch` from `master` only (dispatched by the owner; write
access is limited to him, D7). Inputs:

- `mode`: `release` (default) or `deploy_existing_tag` (input `tag`). `deploy_existing_tag`
  rebuilds and uploads a tag that already exists: no engine `apply`, no Release. It serves the
  cut-over (section 9.2), a rollback past version retention (rollback below) and the rehearsal.
- `dry_run` (boolean): engine with `apply: false`; with `deploy_existing_tag` it is the rehearsal of
  section 9.1.
- `candidate_sha` (full SHA, default: the SHA of the passed release QA round, else required) and
  `targets` (`app+site` default, `app`, `site`).

No GitHub environment is used: GitHub environment names are case-insensitive, the Vercel-created
`Production` environment already exists, and on Free a private repository gets no protection from an
environment anyway (D7). So no `production` / `cf-production` environment is created, and the
approval gate is the owner's own local promote run.

Jobs:

1. **guard** (read-only): the guard of today's `release-on-production.yml`, unchanged in substance:
   the SHA is on `master`, not older than the newest tag, its `.github/workflows` equals the `master`
   tip if untagged (#838), `frontend-ci` green on it. Plus: the release QA verdict of the SHA is
   `passed` or `NO_MANUAL_QA_REQUIRED` (`scripts/release-qa-*`), unless the input `skip_qa_check`
   is set by the owner (logged).
2. **release**: the org engine `ChipIn-one/.github/.github/workflows/release.yml` (pinned), as today:
   version from `## Version impact`, tag `vX.Y.Z` and GitHub Release on the SHA. The tag comes
   **before** the build, so the single production build carries the version and the Sentry release.
   This removes today's second "tagged redeploy" build. Decision (review r1, Q6): if the engine's
   `apply: false` plan outputs the next tag, PR 4 builds with it and runs `apply: true` from the
   promote script after the promote; otherwise tag-first is accepted (status quo, not blocking).
3. **build** (no secret; GitHub-hosted or ephemeral, D6): checkout of the tag with tags,
   `VITE_CHIPIN_ENV=prod`, `CHIPIN_DEPLOY_TARGET=production`, site
   `PUBLIC_APP_ORIGIN=https://app.chipin.one`; the Sentry plugin injects debug IDs and writes
   `hidden` source maps but uploads nothing (no token in this job); the maps go to a separate
   artifact with `retention-days: 1` and are removed from `dist`. The job fails if the built version
   label is not the tag (`0.0.0-dev-…` is a red job, replacing the owner's manual check).
4. **sentry** (repository secret `SENTRY_AUTH_TOKEN`, scoped to `project:releases`): pinned
   `sentry-cli`, no `npm ci`; creates the release `vX.Y.Z`, uploads the maps, finalizes. Source maps
   never reach Cloudflare.
5. **upload** (repository secret `CLOUDFLARE_API_TOKEN_RELEASE`, see section 11): artifact check,
   then `wrangler versions upload` to `chipin-app` / `chipin-site` / `chipin-www` with
   `--tag <sha12>` and `--message "vX.Y.Z <sha>"`. Upload only: the version gets no traffic, and no
   job runs `versions deploy` on a prod Worker (D7). The job summary names the version ids and the
   command for the owner.

**Promote (owner, locally): `npm run release:promote -- <tag>`** (`scripts/release-promote.mjs`,
pinned `wrangler` from the repository, the owner's own token from his environment, never from
GitHub). For each target of the tag:

1. Resolves the tag to its SHA and finds the version on the prod Worker whose tag is the `sha12` and
   whose message names the tag and full SHA (`wrangler versions list/view --json`); refuses if none.
2. Adds it with no traffic: `wrangler versions deploy <current>@100 <new>@0`. Preview URLs stay off
   on the prod Workers (section 3), so the version is reached through the override header.
3. **Smoke** against `https://app.chipin.one` and `https://chipin.one` with
   `Cloudflare-Workers-Version-Overrides: chipin-app="<new>"` on every request, assets included:
   - headers per host, including `X-Robots-Tag` absent on `https://chipin.one/` and `/ru/` and
     present under `/join/*`;
   - the HTML body (or its hash) equal to the build's `index.html`, so zone rewrites (Email
     Obfuscation, Rocket Loader, Web Analytics injection) are caught, not only headers;
   - asset bodies equal to the new build's manifest (proves assets follow the override, Q4);
   - redirects, asset revalidation, `/api` reachable with a read-only call, version label = tag;
   - `/.well-known/assetlinks.json` on `app.chipin.one` and `chipin.one` (TWA of #1177): content
     type `application/json` and body equal to the repository file;
   - `chipin-app.<sub>.workers.dev` and `chipin-site.<sub>.workers.dev` serve no app.

   Prod data is only read. A failed smoke returns the version to 0% (deployment back to
   `<current>@100`) and stops.

4. **Promote**: `wrangler versions deploy <new>@100`, the tested version without a rebuild.
5. **Post-promote smoke** (the same checks without the override header); on failure the script runs
   `wrangler versions deploy <previous>@100` and stops with an error.
6. **Records, as the owner via `gh`**: our Deployment `Production – chipin-app` /
   `Production – chipin-site` with `production_environment: true` and a `success` status on the SHA
   (the completion receipt for the org sweep, PR G of section 10), a Sentry deploy of `vX.Y.Z`, and
   a dispatch of `release-after-promote.yml` with the tag.

`release-after-promote.yml` (`workflow_dispatch`, input tag; read token only for checks): verifies
that the owner's `Production – chipin-*` Deployment for the tag's SHA exists, then runs
`release-qa-close.mjs`, IndexNow (`indexnow.yml` as `workflow_call`) when the site was promoted and
`release-notify.mjs` (the "redeploy" outcome becomes "promote"). A Deployment created with the
owner's token, unlike one created with `GITHUB_TOKEN`, does fire `deployment_status`, but nothing
relies on it; the dispatch is explicit.

A failed CI run or a failed smoke leaves the tag and Release without a production deployment (same
state as a failed redeploy today); rerun the upload, or release the next SHA.

Detective check: a scheduled `workers-drift.yml` (repository secret `CLOUDFLARE_API_TOKEN_READ`,
Workers Scripts Read) compares the active deployment of `chipin-app`, `chipin-site` and `chipin-www`
(`wrangler deployments list --json`) with the last owner promote (the newest `Production – chipin-*`
Deployment created by the owner) and opens an alert Issue on a mismatch: a deploy that did not come
from the promote script, for example with the CI token.

Rollback of a release: the owner runs the same script with an older tag,
`npm run release:promote -- <older tag>`: it finds that tag's version on the Worker, smokes it under
the override, promotes it and records the Deployment (the bad SHA's Deployment is marked
`inactive`), the Sentry deploy and the notify with outcome "rolled back", listing the Issues the bad
release completed for a manual check (the org completion receipt is not re-sent). The dashboard
**Deployments → Rollback** is the manual equivalent, followed by the records. No rebuild; the tag
stays, as today.

App and site roll back independently by default (`--targets app` or `site`). Both roll back when the
bad release changed what they share (links from the site into app routes, the `/join` flow, shared
i18n or tokens) or when unsure. When the older version is past Cloudflare's version retention, the
owner first runs `release.yml` with `mode=deploy_existing_tag` and that tag (a rebuild and upload),
then the script.

## 7. Custom Domains and the `www` redirect

Records in the existing zone (report section 7); Email Routing MX and TXT records stay untouched.
Custom Domains are attached by the owner (dashboard or API), never by `wrangler.jsonc` (section 3).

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
the rule lives in the repository, is uploaded by `release.yml` and promoted by the owner's script with the site. Putting `www` on
`chipin-site` itself does not work, because static assets are served before Worker code and `www`
would serve duplicate pages. A zone Redirect Rule is the fallback if the owner's token cannot create
the extra Worker; it then lives outside the repository. Check:
`curl -sI 'https://www.chipin.one/ru/?a=1'` → `301`, `Location: https://chipin.one/ru/?a=1`.

## 8. Sentry, analytics and CSP after the move

- Sentry source maps: only the tagged production build of `release.yml` (job 4, `sentry`) uploads.
  `apps/app/scripts/sentry-sourcemaps.ts` decides from `CHIPIN_DEPLOY_TARGET=production` plus the
  tag; during the dual run (PR 4 to PR 6) it also keeps the Vercel rule so a Vercel Promote still
  uploads (PR 1 tests that the Vercel behaviour is unchanged). `VITE_SENTRY_DSN` moves to repository
  variables.
- Analytics (#1216, owner decision 2): the site script and the inline `data-before-send` hook go into
  `apps/site/src/layouts/BaseLayout.astro` (pages that carry a token keep loading none, as today);
  the app replaces `<Analytics />` / `<SpeedInsights />` in `apps/app/src/root.tsx`. Their CSP goes
  into the `_headers` generator of each app (section 3), which also feeds each worker's
  `SECURITY_HEADERS` (`script-src` for the tracker host and the inline hook's hash, `connect-src` for
  the collector). `seoGuard.ts` and `theme-init.test.ts` read the CSP from the generator instead of
  `vercel.json` (PR 6). Cloudflare Web Analytics is added as a manual snippet on token-free pages;
  automatic injection on the Custom Domains stays off, because it cannot skip invite pages.

## 9. Cut-over and rollback

### 9.1 Before the cut-over

- PR 1–4 and the `ChipIn-one/.github` PR merged; `app-dev`, `dev.chipin.one` and `app-preview` on
  Workers for at least one week of normal work; at least one release QA round run against a Workers
  Preview.
- Accepted risk between PR 3 and the cut-over: release QA certifies the Workers preview build of a
  SHA while Vercel ships production from its own build of that SHA. The existing post-promote check
  of Vercel Production stays until the cut-over.
- A rehearsal on the prod Workers before they own any domain: `release.yml` with
  `mode=deploy_existing_tag`, the tag Vercel Production serves, and `dry_run` (no tag or Release),
  then `npm run release:promote -- <tag> --rehearsal` (smoke host `app-cutover.chipin.one`, no
  GitHub Deployment, Sentry deploy or after-promote dispatch, so nothing public changes). A temporary
  Custom Domain `app-cutover.chipin.one` (`noindex`, in the `prod` host class only for the rehearsal)
  proves upload, the owner's local token and script, 0% deploy, override smoke, promote and the
  post-promote smoke, plus what client IP the prod API sees behind the proxy (section 12). It cannot exercise Google sign-in or any `POST`, because the
  prod `Origin` allowlist rejects that host: the first prod sign-in on Workers happens live in step 3
  of section 9.2, which is one more reason to keep the 14-day window. The host is removed after the
  cut-over.
- The owner records the current DNS records of `app.chipin.one`, `chipin.one` and `www.chipin.one`
  (type, value, proxy status, TTL) in the cut-over Issue; they are the rollback values.
- Vercel stays as is: projects, domains in the Vercel project settings, Git integration and
  `release-on-production.yml`. Vercel keeps building `master`, so a rollback target is always fresh.

### 9.2 Cut-over release (one owner session)

0. Disable the Vercel `deployment_status` workflows (`gh workflow disable release-on-production.yml`,
   `forward-production-deployment.yml`) so a stray Vercel Promote cannot tag. Do not delete them
   yet. `indexnow.yml` stays enabled: `release-after-promote.yml` calls it.
1. Run `release.yml` with `mode=deploy_existing_tag` and the tag Vercel Production serves at that
   moment (upload only), then `npm run release:promote -- <tag> --cutover` (promotes on the prod
   Workers, which own no public domain yet; records the `Production – chipin-*` Deployments but
   dispatches no QA close, IndexNow or notify for work that is already live). Both origins then serve
   the same version, so DNS propagation mixes no shells, service workers or lazy chunks of two
   versions.
2. Delete the record of `app.chipin.one`, add the Custom Domain → `chipin-app`.
3. Check the app: shell, headers, Google sign-in (first prod sign-in on Workers), `/api`, the
   version in Settings, `/.well-known/assetlinks.json`.
4. Same for `chipin.one` → `chipin-site`, then `www.chipin.one` → `chipin-www`. Check pages
   (no `X-Robots-Tag` outside `/join/*`), `/join/...`, `/api/stats`, the `www` redirect, IndexNow key
   file, `/.well-known/assetlinks.json`.

The next normal release goes through `release.yml` in `mode=release` and the owner's promote script.

### 9.3 Rollback to Vercel (record switch back)

Within the rollback window (decision: 14 days after the cut-over, section 13 Q10):

1. Remove the Custom Domains of `chipin-app`, `chipin-site`, `chipin-www` (dashboard or API).
2. Re-create the recorded Vercel records (DNS only, as before). Vercel still holds the domains and its
   last Production deployment, so it serves at once; the certificate is reissued by Vercel if needed.
3. `gh workflow enable release-on-production.yml forward-production-deployment.yml`; releases go
   through Vercel Promote again. A release tagged on Workers meanwhile is promoted in Vercel from its
   `master` Preview; the tag already exists, so the engine reports `ALREADY_RELEASED`.

Vercel Production stays on the cut-over tag. If a Workers release happened inside the window, the
Vercel fallback serves an older version than Workers did: users get that version skew once, and the
owner follows the rollback with a Vercel release of the current tag (step 3).

Clients: same origins, same `/sw.js`, same cache headers, so an installed PWA updates normally in
both directions; the HSTS and `__Host-` cookie are per origin and unaffected. After the window, PR 6
removes the Vercel path and the owner disconnects the Vercel projects.

## 10. Follow-up PRs (order and scope)

Each PR keeps Vercel production untouched until PR 5; each is reviewed as usual, PR 2 and PR 4 with
a deep review (deploy tokens, release). PR 2 starts only after the re-review of this spec confirms
the B1–B3 rules above.

| #   | PR                                        | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Needs                                               |
| --- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 1   | Workers code on `master`                  | Bring `apps/{app,site}/cloudflare/` and `wrangler.jsonc` from the pilot with the environments of section 3 (no Custom Domains in the file): host classes and exact preview regex with `<sub>` as a constant, API upstream and preview `Origin` rewrite by host class, proxy header hygiene, the per-target `_headers` / `SECURITY_HEADERS` generator, `chipin-www` redirect worker; tests (host classes, rewrite conditions, spoofed forwarding headers, headers per target against `vercel.json` per host); `CHIPIN_DEPLOY_TARGET` in `vite.config.ts` / `sentry-sourcemaps.ts` / site `appOrigin` next to the Vercel rules, with tests that keep the Vercel behaviour unchanged. No workflow, no deploy. | Owner step 3 (the `<sub>` value)                    |
| 2   | Preview and dev deploy                    | `workers-preview.yml` (build with the D6 runner rule, `workflow_run` upload with SHA/PR from the event, `meta.json` cross-check, `env:`-only values, no fork upload except maintainer dispatch, `concurrency` and descendant skip, our Deployments, `master` → `chipin-*-dev` only for same-repository `push` events), `workers-preview-pin.yml` (lock, `force`, Cloudflare version check, fork/branch refusal), `scripts/deploy-scope.mjs` (from `vercel-ignore-build.mjs`, which stays for Vercel), Workers names in `deployment-environments.mjs`, local-tag `version-resolver.mjs` path, DEPLOYMENT.md section "Workers previews".                                                                     | Owner steps 1–6, 8; section 12 answers; deep review |
| 3   | Preview lookup on Workers                 | `e2e-sw-resolve-preview.mjs`, `release-qa/{core,runtime,impact-rules,ui-paths}.mjs`, `prepare-release-qa.yml` (pin the candidate with the Cloudflare check), `release-qa-close.mjs` (pinned SHA re-check), `e2e-run.yml` and `e2e/support/config.ts` (version and alias hosts only, no bypass secret), `e2e-sw.yml` paths; tests; `docs/e2e-tests.md`, `docs/engineering/release-qa.md` (Settings build label check). Vercel Previews of PRs can be turned off afterwards (owner step 12).                                                                                                                                                                                                                 | PR 2 live for some days                             |
| 4   | Release on Workers                        | `release.yml` (modes `release` / `deploy_existing_tag`, `dry_run`; guard, engine, tagged build on GitHub-hosted/ephemeral runner, Sentry job, upload-only job, no environment); `scripts/release-promote.mjs` and `npm run release:promote` (owner's local token, version lookup by `sha12`, 0% + override smoke, promote, post-promote smoke with automatic rollback, `--rehearsal` / `--cutover`, records via `gh` as the owner; rollback = older tag); `release-after-promote.yml` (QA close, IndexNow `workflow_call`, notify); `workers-drift.yml`; a test that no workflow deploys to a prod Worker; `release-notify.mjs` texts; rehearsal on `app-cutover.chipin.one`.                              | Owner steps 4–7, 9–10; deep review                  |
| G   | `ChipIn-one/.github`: Workers receipts    | `frontend-production-completion.yml` accepts `Production – chipin-app` / `Production – chipin-site` created by the owner's account (the promote script, D7) with `production_environment: true`, next to the Vercel receipt. Merged before PR 5.                                                                                                                                                                                                                                                                                                                                                                                                                                                           | PR 4 merged                                         |
| 5   | Cut-over                                  | Docs-only PR merged right before the cut-over session: `DEPLOYMENT.md` describes Workers as production, Vercel as the rollback path, the runbook of section 9 and the record table; removes `app-cutover.chipin.one` from the `prod` host class. The session itself is section 9.2.                                                                                                                                                                                                                                                                                                                                                                                                                        | PR 4 rehearsal green; PR G merged; owner step 11    |
| 6   | Remove Vercel (after the rollback window) | Delete `release-on-production.yml`, `forward-production-deployment.yml`, `redeploy-tagged-production.mjs`, `vercel-ignore-build.mjs`, `move-to-workspace.sh`, both `vercel.json` and their tests; Vercel rules out of `env.ts`, `telemetry.ts`, `vite.config.ts`, `sentry-sourcemaps.ts`, `version-resolver.mjs`, site `onVercel`; `seoGuard` and `theme-init.test.ts` read the `_headers` generator; `vercel-build` scripts, `@vercel/routing-utils`, `.prettierignore`; e2e Vercel pattern; docs and comments of section 2; privacy text (owner-approved). `@vercel/analytics` goes with #1216.                                                                                                          | Owner confirms the window closed                    |

## 11. Owner steps

1. **Workers permissions in the zone account (done 2026-12-09):** the backend owner grants the owner a role
   with Workers Scripts edit on the account and, for Custom Domains, Workers Routes and DNS edit on
   `chipin.one` (or attaches the Custom Domains himself on request).
2. **Workers Paid plan** ($5/month, report section 3) on that account; agree with the backend owner
   who pays.
3. Read the account's `workers.dev` subdomain and give it to the PR 1 author (it is committed as a
   constant, section 3); set `CLOUDFLARE_ACCOUNT_ID` as a repository variable.
4. **Bootstrap the seven Workers** once: a first `wrangler deploy` of a placeholder for each Worker
   of section 3 with `workers_dev` and `preview_urls` as in the table (repeated only when those
   settings change). Attach Custom Domains outside `wrangler.jsonc` (section 7). Check that
   `chipin-app.<sub>.workers.dev` and `chipin-site.<sub>.workers.dev` serve nothing.
5. **API tokens** on that account only, each with a 90-day expiry and a renewal reminder, named per
   purpose so the Cloudflare audit log shows which one acted, none with Zone or DNS permissions:
   - `chipin-workers-ci-dev` (Workers Scripts Edit): repository secret `CLOUDFLARE_API_TOKEN_DEV`,
     previews, pins and `-dev` deploys;
   - `chipin-workers-ci-release` (Workers Scripts Edit): repository secret
     `CLOUDFLARE_API_TOKEN_RELEASE`, used only for `versions upload` to the prod Workers;
   - `chipin-workers-read` (Workers Scripts Read): repository secret `CLOUDFLARE_API_TOKEN_READ`,
     `workers-drift.yml`;
   - `chipin-workers-owner-promote` (Workers Scripts Edit): only on the owner's machine (password
     manager or keychain), never in GitHub; used by `npm run release:promote`.

   Cloudflare scopes Workers Scripts to the account, not to a Worker, so both CI tokens could deploy
   a prod Worker; this is the residual risk of D7 (decision, section 13 Q5).

6. **GitHub settings** (D7): repository private on Free; write access only for the owner; no
   environments; repository secrets of step 5 plus `SENTRY_AUTH_TOKEN` (scoped to
   `project:releases`); repository variables `CLOUDFLARE_ACCOUNT_ID`, `VITE_SENTRY_DSN`, feature
   flags; repository default workflow token permission read-only.
7. **Local promote setup**: a clean checkout of the tag, `npm ci` (pinned `wrangler`), `gh` signed in
   as the owner, the owner's Cloudflare token and a Sentry token in the shell environment only for
   the run.
8. **Ask the backend owner** in one message (#1217): add `https://app-preview.chipin.one` to staging
   `OAUTH_ALLOWED_REDIRECT_ORIGINS` and `CORS_ALLOWED_ORIGINS` (already agreed), plus the
   confirmations of section 12 and, if wanted, the optional `app-qa.chipin.one`.
9. **Zone settings review with the backend owner** (they are his and now apply to the new hosts):
   Email Obfuscation, Rocket Loader, Bot Fight Mode, Web Analytics automatic setup, cache rules and
   WAF rules. Settings that rewrite HTML or block API calls are turned off for the frontend hosts;
   the smoke compares HTML bodies (section 6.2).
10. Before PR 4: confirm the production Sentry project and token scope.
11. Record the DNS rollback values and run the cut-over session (section 9).
12. After PR 3: turn off Vercel Previews of non-`master` branches (keeps the Vercel daily limit free
    during the dual run). After PR 6: disconnect both Vercel projects, delete `VERCEL_TOKEN`,
    `VERCEL_AUTOMATION_BYPASS_SECRET` and the Vercel variables.
13. Remove the pilot (report section 8), including the pilot origin on staging, once PR 2 is live.
14. Approve the privacy text change (hosting and analytics processors).

## 12. Backend confirmations (for #1217)

One precise message to the backend owner, together with the `app-preview` allowlist request of
#1217. Each answer is recorded here before PR 2 (S4, Q3) and before PR 4 (S5).

1. **`Origin` enforcement on prod (review r1 S4).** Does the prod API enforce the `Origin` allowlist
   (not only `SameSite` and not only CORS response headers) on every state-changing request and every
   cookie endpoint, including `POST /api/auth/refresh`? Does the prod allowlist exclude
   `https://app-preview.chipin.one` and `https://app-dev.chipin.one`? Which cookies other than the
   `__Host-` refresh cookie does the backend read (those can be set by any `*.chipin.one` page)?
2. **`workers.dev` neighbours (S4).** Which other Workers in the account use its `workers.dev`
   subdomain? They share one site with our version preview hosts.
3. **Client IP (S5).** Which header does the API trust for the client IP (rate limits on sign-in,
   invites, provisioning; audit logs): `X-Forwarded-For` (which hop), `CF-Connecting-IP` or another?
   How does `CF-Connecting-IP` arrive on a same-zone subrequest from a Worker? The proxy will strip
   client-supplied forwarding headers and set `X-Forwarded-For` from `CF-Connecting-IP` (section 3).
4. **`Origin` use (Q3).** Is `Origin` used only for CORS/CSRF decisions, never to build redirects,
   links or emails? The preview Worker rewrites a same-origin `Origin` to
   `https://app-preview.chipin.one` (section 5.3).
5. **Optional (Q8).** A second staging allowlist entry `https://app-qa.chipin.one`, only if PR-level
   manual QA with Google sign-in turns out to be frequent.

## 13. Risks and decisions

Decisions after the deep review r1 and the owner decision D7 (2026-12-09). Q11: re-review only the
changed sections once B1–B4 and S1–S6 are in (this revision).

| #   | Item                                                                                                                                                       | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Resolved 2026-12-09: the owner has Workers permissions in the zone account (chipin.one).                                                                   | No longer blocks; PR 2 deploys and Custom Domains can proceed.                                                                                                                                                                                                                                                                                                                                                                                                             |
| Q2  | The org completion sweep (`ChipIn-one/.github` `frontend-production-completion.yml`) re-reads the Vercel Production receipt written by `vercel[bot]`.      | Confirmed hard dependency: PR G of section 10 (`ChipIn-one/.github`) accepts the owner-created `Production – chipin-*` receipt; merged before PR 5. Without it no frontend Issue auto-completes after the cut-over.                                                                                                                                                                                                                                                        |
| Q3  | The preview Worker's `Origin` rewrite (5.3) relaxes staging CORS for same-origin requests from version preview hosts.                                      | Accepted with the conditions of section 5.3 (exact match, `Sec-Fetch-Site`, `preview` class only, tests, backend confirmation 4 of section 12). The larger risk is PR code on a `chipin.one` host (section 5.3 threat).                                                                                                                                                                                                                                                    |
| Q4  | Static assets under a 0% version with the override header.                                                                                                 | Prove in the rehearsal: the override header on every request, asset bodies compared with the build manifest. Every promote (owner script) also runs the post-promote smoke with automatic `versions deploy <previous>@100` (section 6.2).                                                                                                                                                                                                                                  |
| Q5  | Account-wide Workers tokens: in the private repository (D7) the CI tokens are repository secrets and could deploy the prod Workers.                        | Accepted as the residual risk of D7 (account-wide Scripts Edit is the minimum scope; a second account is impossible while `app-dev` / `app-preview` are Custom Domains on the zone). Only the owner promotes, locally, with a token outside GitHub; CI only uploads (tested); B1 rules (5.1); D6 runners; per-purpose token names, 90-day expiry, no Zone/DNS (owner step 5); write access only for the owner; scheduled drift check against the last owner promote (6.2). |
| Q6  | Tag before promote: a failed smoke leaves a tag and Release without a production deployment.                                                               | Use the engine's `apply: false` plan for the next tag if it outputs one, `apply: true` from the promote script after the promote; else accept tag-first (status quo).                                                                                                                                                                                                                                                                                                      |
| Q7  | Cloudflare keeps a limited number of versions per Worker; old PR previews may disappear. PR aliases outlive closed PRs and keep a public build on staging. | Accepted for previews (rerun `workers-preview.yml` for the PR); stale aliases accepted, they only reach staging. For prod: `release.yml` `mode=deploy_existing_tag` rebuilds and uploads a tag past retention, then the owner promotes it (6.2).                                                                                                                                                                                                                           |
| Q8  | One `app-preview` host for PR QA and release QA.                                                                                                           | Keep one host with the lock of section 5.3 (`concurrency`, `force`, end-of-round re-check). Optional `app-qa.chipin.one` asked in the same #1217 message (section 12).                                                                                                                                                                                                                                                                                                     |
| Q9  | Dual run doubles builds (Vercel and Workers) and keeps the Vercel daily limit in play.                                                                     | Accepted; owner step 12 after PR 3.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Q10 | Rollback window length and who pays the Workers plan.                                                                                                      | 14 days, provided at least one normal Workers release happens inside it and Vercel Production stays on the cut-over tag (9.3). Cost is low (Workers Paid $5/month; static-asset requests are free). Who pays: owner's call with the backend owner.                                                                                                                                                                                                                         |
| Q11 | Deep review of this spec before any implementation PR (issue acceptance).                                                                                  | Review r1 done (changes requested); re-review of the changed sections pending.                                                                                                                                                                                                                                                                                                                                                                                             |
| R1  | Release QA certifies Workers builds while Vercel ships production (PR 3 to cut-over).                                                                      | Accepted (section 9.1); the Vercel post-promote check stays.                                                                                                                                                                                                                                                                                                                                                                                                               |
| R2  | No prod sign-in or `POST` before the cut-over (the rehearsal host is not in the prod `Origin` allowlist).                                                  | Accepted; first prod sign-in checked live in 9.2 step 3; 14-day window kept.                                                                                                                                                                                                                                                                                                                                                                                               |
