# Release flow on Cloudflare Workers

Issue: ChipIn-one/chipin-frontend#1215 (parent #1054). Inputs: the
[go/no-go report](https://github.com/ChipIn-one/chipin-frontend/issues/1054#issuecomment-7385919879)
(sections 6–8), the
[owner decisions](https://github.com/ChipIn-one/chipin-frontend/issues/1054#issuecomment-7386860831),
the pilot branch `pilot/cf-dev-next` (`3b6bf94f`) and the backend owner's answers of 2026-12-08.

Status: spec, revised after the deep architecture review r1 (changes requested: B1–B4, S1–S9,
N1–N10, Q2–Q11), the owner decision D7 of 2026-12-09, the re-review r2 (NB1, NS1–NS7, N-a–N-l) and
the re-review r3 (B1, S1–S4, N1–N9), the re-review r4 (B-1, S-1–S-3, Nits 1–9), the re-review
r5 (SF-1, SF-2, N-1–N-5), the re-review r6 (SF-A, SF-B, Nits 1–4) and the re-review r7 (SF-1–SF-3,
Nits 1–7) and the re-review r8 (SF-A, SF-B, Nits 1–6). Re-review r9 approved the spec; no review is pending. The owner approved Q17 (the re-anchor) on 2026-12-10. Open: the backend confirmations of
[section 12](#12-backend-confirmations-for-1217). Nothing here is built.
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
- The production promote is a repository tool the owner runs on his machine,
  `npm run release:promote -- <tag>` (section 6.2), with his own token. It always runs from the
  `master` tip (`tools/release-promote/`, Node built-ins and its own pinned `wrangler`), never from
  the code of the tag it promotes. Rollback is the same tool with an older tag.
- CI only **uploads** versions to the prod Workers (`wrangler versions upload`, no traffic change).
  No workflow runs `versions deploy` or `deploy` against `chipin-app`, `chipin-site` or `chipin-www`.
- The production receipts are written by `release-after-promote.yml` with `GITHUB_TOKEN`, only
  after it has verified on Cloudflare that each prod Worker serves the recorded version at 100%
  (section 6.2).

**Residual risk (accepted).** The CI tokens have Workers Scripts Edit on the account, the minimum
scope Cloudflare offers, so they can technically do anything to the prod Workers: upload and deploy
a version, **delete a prod Worker** (an outage until the owner re-creates it and re-promotes), and
change its settings, for example turn `workers_dev` on, which exposes the prod build on
`workers.dev`. Both CI tokens are repository secrets, so any workflow on any branch can read them.
That exposure is the risk itself, not a mitigation:

- Write access is limited to the owner, but agents act as the owner: every agent session with the
  owner's `gh` can push a branch workflow that reads both CI tokens. A branch workflow runs on push,
  without review or merge.
- The test over `.github/workflows` ("no workflow deploys to a prod Worker") guards only reviewed
  code on `master`. A branch workflow bypasses it.
- **Promote of a recorded version without the owner (review r3 S3).** A branch workflow with a CI
  token can run `versions deploy` on any version that a qualifying `release.yml` run recorded (an
  older release with a known bug, a release whose smoke failed, the rehearsal build) and then
  dispatch `release-after-promote.yml`. Cloudflare then shows a recorded version at 100%, so that
  workflow writes receipts, the QA Issue closes and completion fires: the owner's gate and the smokes
  are bypassed. The drift check accepts this state, because every deployment uses a recorded
  version. Only the Cloudflare author signal (Q14, verified before PR 4) or the Q16 signature can
  tell a CI-token deployment from the owner's. **If neither is in place, this case stays undetected:
  the residual risk then includes a silent promote of any recorded `master` build by anyone who can
  push a branch.** Builds of code that never reached `master` are never receipted by the promote
  tool or `release-after-promote.yml`, and the drift check reports them, also after a revert: the
  receipt run checks each Worker's history since the previous receipt before it writes a new one
  (B1, section 6.2; review r4 Nit 2, r5 SF-1), unless the owner re-anchors that Worker past them
  (section 6.2; review r6 SF-A, approved by the owner, Q17). The drift check reports a re-anchor until four scheduled drift runs
  have completed after the receipt that records it (review r7 SF-3, r8 SF-A), but a well-shaped
  direct edit of the variable looks like an ordinary re-anchor there, and an actor who can make that
  edit can also delete the receipt Deployment, so against that actor the mail is best-effort. A CI-token holder can still upload and deploy such a build
  directly, outside `release.yml`; that is detection, not prevention.

What limits the damage:

- Tokens named per purpose, so the Cloudflare audit log shows which one acted; 90-day expiry with a
  renewal reminder; no Zone or DNS permission (so no CI token can move a domain).
- The promote identifies its candidate by the `release.yml` run, not by Cloudflare's free-text tag
  and message (section 6.2, NB1), only accepts a run record whose `sha` is the tag's commit and an
  ancestor of `master` (review r3 B1), and refuses when an unknown deployment happened since the last
  receipt.
- A scheduled read-only drift check (`workers-drift.yml`, section 6.2) compares the full deployment
  history and the `workers_dev` / `preview_urls` settings of the prod Workers with the last receipt
  and alerts outside the repository. It detects; it does not prevent. It sees a deployment of an
  unrecorded or off-`master` version, and, only if Q14 holds, a deployment made with a CI token.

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

| Workflow                            | Vercel dependency                                                                                                                         | Fate                                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `release-on-production.yml`         | `deployment_status` from `vercel[bot]` Production; job `redeploy` with `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`              | Replaced by `release.yml` (PR 4); deleted in PR 6                                                   |
| `forward-production-deployment.yml` | `deployment_status`, creator `vercel[bot]`, app Production                                                                                | Its `frontend-production-deployed` dispatch moves to `release-followup.yml` (PR 4); deleted in PR 6 |
| `prepare-release-qa.yml`            | `VERCEL_AUTOMATION_BYPASS_SECRET`; candidate = `vercel[bot]` Preview through `scripts/release-qa/runtime.mjs`                             | Reads our Preview Deployment, no bypass secret (PR 3)                                               |
| `e2e-run.yml`                       | secret input `VERCEL_AUTOMATION_BYPASS_SECRET`, passed into the container and scanned as `VERCEL_BYPASS`                                  | Secret input removed (PR 3)                                                                         |
| `e2e-sw.yml`                        | Preview of the PR from `scripts/e2e-sw-resolve-preview.mjs`; `pull_request.paths` lists `apps/app/vercel.json`, `vercel-ignore-build.mjs` | Resolver reads our Deployment; paths list the Worker files (PR 3)                                   |
| `indexnow.yml`                      | `deployment_status`, creator `vercel[bot]`, `Production – chipin-site`                                                                    | Called by `release-followup.yml` after the site promote (PR 4); keeps `workflow_dispatch`           |
| `e2e-smoke.yml`                     | comment only (line 49: "never … the Vercel bypass secret"); runs on the dev server                                                        | Comment fix (PR 6)                                                                                  |
| `screen-capture.yml`                | comment only (line 111); runs on the dev server and `astro preview`                                                                       | Comment fix (PR 6)                                                                                  |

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
headers) is decided in code by the host class, not by a Wrangler variable. Each Worker learns only
its own class from the per-environment Wrangler var `WORKER_HOST_CLASS` (`prod`, `dev`, `preview`;
pinned by `wrangler.test.ts`); a wrong value can only cause 404, because the upstream and the
`Origin` rewrite still follow the class of the request host.

**No prod Worker at the top level (review r2 NS7).** The top level (default environment) of each
`wrangler.jsonc` names a non-prod Worker (`chipin-app-dev`, `chipin-site-dev`); the prod Workers
exist only as an explicit `env.production`. A call that drops `--env` therefore never reaches prod.
A test over `.github/workflows` asserts that every `wrangler` call carries `--env dev` or
`--env preview`, and that `--env production` appears only with `versions upload` in the upload job
of `release.yml`. This shapes PR 1's `wrangler.jsonc`. `chipin-www` has its own config,
`apps/site/wrangler.www.jsonc`, with no `dev` or `preview` environment: its only valid call is
`versions upload --env production -c wrangler.www.jsonc`, and the workflow test covers it too.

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
  - `prod`: `app.chipin.one` (site: `chipin.one`; www Worker: `www.chipin.one`), plus the temporary
    smoke hosts `app-cutover.chipin.one`, `site-cutover.chipin.one` and `www-cutover.chipin.one`
    (a code constant). They exist for the rehearsal and the cut-over (sections 9.1, 9.2); the tag
    used there must contain them. PR 5b removes the constant (review r4 Nit 1), which takes effect only with the next
    tag; the Custom Domains themselves are removed in the cut-over session.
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
- **Proxy header hygiene.** The `/api` and `/api/stats` proxies drop the client's forwarding,
  client-IP alias, URL-override and hop-by-hop headers (every `X-Forwarded-*`, `X-Real-IP`,
  `Forwarded`, `True-Client-IP`, `X-Client-IP`, `X-Cluster-Client-IP`, `CF-Connecting-IPv6`,
  `X-Original-Forwarded-For`, `X-Original-URL`, `X-Rewrite-URL`, `Connection`, `Keep-Alive`, `TE`,
  `Trailer`, `Transfer-Encoding`, `Upgrade`, `Host`, `Proxy-*`), then set `X-Forwarded-For` from the
  incoming `CF-Connecting-IP`, `X-Forwarded-Host` from the request host and
  `X-Forwarded-Proto: https`. A plain `http:` request gets 404 before any routing. Which header the API trusts for the client IP is a backend confirmation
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
  6.2). The build writes `dist/_headers` (and the site's `dist/_redirects`: literal paths, then the
  old invite placeholder rows) only when `CHIPIN_DEPLOY_TARGET` is set; a Vercel build with the
  variable set fails.

## 4. Build and trust split

Every deploy workflow has the pilot's three steps: **build** (no secret, no environment, `npm ci`;
the runner rule of D6) → **artifact check** (only `app/dist` and/or `site/dist`, the Worker bundle
directory of each built Worker (fixed names, set in PR 2), the `asset-manifest.json`
files and, for previews, `meta.json`; no symlink, no `wrangler*.json*` or `.wrangler/` anywhere;
review r3 N6) → **upload or deploy** (GitHub-hosted, pinned `wrangler`, sparse
checkout of the `wrangler.jsonc` files and `apps/site/wrangler.www.jsonc` only, token from a repository secret, D7). The prod promote is not a
workflow step: the owner runs it locally (section 6.2).

Which code and config the token job runs (review r2 NS6):

- The secret-free build job also bundles the Worker (`wrangler deploy --dry-run --outdir`, with the
  config of the commit it builds) and ships the bundle in the artifact next to `dist`, plus an
  `asset-manifest.json` (asset path → SHA-256, `index.html` included) and its digest. PR 2 confirms
  that `--dry-run --outdir` writes no `wrangler*.json` into the out directory (the artifact check
  refuses one anyway).
- The token job uploads that bundle with `--no-bundle`, so no Worker source and no build step runs
  next to the token. Its `wrangler.jsonc` comes from a sparse checkout of a trusted ref:
  - `workers-preview-deploy.yml` (section 5.1): `master`'s config. A PR's Worker code is in its bundle, so
    previews contain the PR's Worker changes; a PR's changes to `wrangler.jsonc` itself (bindings,
    compatibility date) take effect only after merge.
  - `release.yml` (section 6.2): config and bundle both come from the tag's commit, checked out by
    the SHA the guard verified, never by the tag name (review r4 B-1). Its commit is on `master`
    only because `release.yml` checks it (review r3 B1): an unprotected tag on a private Free
    repository can point anywhere, and can be moved while the run is in progress.
- The token job refuses a config with a `build` key (custom build) and any `wrangler` call without
  `--env` (section 3).

Runners (D6): the build of a PR preview may run on the self-hosted runner. The `master` build (it
feeds `app-dev`, which is same-site with prod, section 5.3) and the production build of
`release.yml` run only on GitHub-hosted runners, or on an ephemeral runner that never runs pull
request jobs. A persistent runner that ran a PR job can carry a poisoned npm cache, `~/.npmrc`,
toolchain or `PATH` shim into the next build, and the artifact check inspects only the shape of
`dist`.

Cache rule (review r3 N7): the GitHub Actions cache of a run on `master` (a `push`, a release, or a
`workflow_dispatch` on `master`, which includes the maintainer-dispatched fork or Dependabot build
of section 5.1) is `master`'s cache scope, which later `master` and release builds would restore.
So release and `master` builds restore no cache, and the dispatched preview build job has
`permissions: contents: read` and saves none. Every workflow sets `package-manager-cache: false`
today; a test over `.github/workflows` keeps it that way for these jobs.

Free plan minutes: in the private repository GitHub-hosted minutes count against the Free plan
quota (2,000 minutes a month); release builds are few and acceptable, the per-push `master` build
is the larger consumer and moves to an ephemeral runner if the quota gets tight.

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

Two workflows, so the token never meets pull request code: the build `workers-preview.yml` (part 1) and the token
part `workers-preview-deploy.yml` (part 2, its own file since PR 2):

1. `pull_request` (and `push` to `master`) → job `scope` (section 5.4) → job `build` (no secret;
   `VITE_CHIPIN_ENV=dev`, `CHIPIN_DEPLOY_TARGET=preview`, site
   `PUBLIC_APP_ORIGIN=https://app-dev.chipin.one`) → artifact `workers-preview-<sha>` with `dist` and
   a `meta.json` (head SHA, PR number, scope).
2. `workers-preview-deploy.yml` on `workflow_run` of (1), which runs the `master` copy of that workflow (a pull
   request cannot change it), repository secret `CLOUDFLARE_API_TOKEN_DEV` (D7: no environment can restrict it to
   `master`, so the `workflow_run` split and the rules below are what keep it away from PR code in
   this workflow). Every value that names the build comes from the event, never from the artifact:
   - SHA: `github.event.workflow_run.head_sha`.
   - PR number: `workflow_run.pull_requests[0].number`, else an API lookup of the SHA's pull requests
     in this repository (`GET /repos/{repo}/commits/{sha}/pulls`, open, head repository = this one).
     The job refuses when more than one open PR has that head SHA (review r2 N-g).
   - Fork rule: the job uploads only when
     `workflow_run.head_repository.full_name == github.repository`. A fork PR gets no upload
     (Vercel's Git Fork Protection is what blocks fork previews today; forks stay possible for
     collaborators after the repository goes private). This follows the `e2e-sw` rule that refuses a
     fork PR on its own (`docs/e2e-tests.md`).
   - Maintainer dispatch (review r2 N-j), the only path for a fork PR (and for Dependabot, below):
     after reading the diff, the owner dispatches `workers-preview.yml` on `master` with inputs `pr`
     and the full head `sha`. The workflow sets `run-name: preview-dispatch pr-<pr> <sha>` from the
     inputs, so the values reach the `workflow_run` job as `workflow_run.display_title`, an event
     value the build cannot change. That job then requires event `workflow_dispatch`, head branch
     `master`, head repository = this one and actor = the owner; parses `display_title` with the regexes below; and checks with the
     API that PR `pr` is open, its head SHA is still `sha` (refuses if the PR head moved), and its
     head repository is the fork the PR names. The usual "head repository = this one" lookup rule
     does not apply to this path; the dispatch rules replace it. The build of a dispatched run runs
     only on a GitHub-hosted runner, never on the persistent self-hosted one (D6), and saves no
     cache (section 4, cache rule).
   - Dependabot (review r2 N-i): GitHub gives Dependabot-triggered runs no secrets and a read-only
     token, and the same restriction is expected to reach a `workflow_run` chained from them. PR 2
     verifies this. If it holds, the upload job skips Dependabot PRs with a notice, and
     `e2e-sw-resolve-preview.mjs` refuses a `dependabot[bot]` PR at once (as it refuses a fork PR)
     instead of waiting for a Deployment that never comes. A Dependabot PR that needs a preview gets
     it by maintainer dispatch.
   - `meta.json` is only a cross-check: each field must match its regex (SHA `^[0-9a-f]{40}$`, PR
     `^[1-9][0-9]{0,6}$`, scope `^(app|site|app\+site)$`) and equal the event value, or the job fails.
   - All values reach `run:` only through `env:` and are validated there; none is interpolated with
     `${{ }}` into a script.

   Then it downloads and checks the artifact, and for each built app runs
   `wrangler versions upload --env preview --no-bundle --tag <sha12> --message "PR #<n> <sha>"`
   with the bundle of the artifact (section 4). The version id and preview URL come from Wrangler's
   output file (`WRANGLER_OUTPUT_FILE_PATH`, event `version-upload`), never from scraping the log.

3. The same job writes **our GitHub Deployment** for the event's head SHA with the REST API:
   environment `Workers Preview – chipin-app` or `Workers Preview – chipin-site`,
   `transient_environment: true`,
   `production_environment: false`, `required_contexts: []`, payload
   `{worker, version_id, alias_url}`, and a `success` status whose `environment_url` is the
   immutable version preview URL (`https://<version8>-chipin-app-preview.<sub>.workers.dev`). A failed
   upload posts `failure`. Permissions: `deployments: write`, `actions: read`.

On a `master` push the same build (GitHub-hosted, D6) also produces the `development` artifact
(`CHIPIN_DEPLOY_TARGET=development`, section 6.1): two artifacts from one job, because `app-dev`
reports Sentry `development`.

Ordering: two quick pushes, or two PR commits, can finish out of order. GitHub keeps at most one
pending run per `concurrency` group and cancels the older pending one even with
`cancel-in-progress: false` (review r2 N-f). So the upload and its Deployment run **outside** any
group: every commit gets its version and its Deployment, and the per-commit lookup works. Only the
traffic step runs inside a group per target (`workers-dev`, `workers-preview-pr-<n>`,
`workers-preview-master`) with `cancel-in-progress: false`: the `-dev` `versions deploy` (section
6.1) and the alias move (`pr-<n>`, `master`; a second `versions upload --no-bundle` of the same
bundle with `--preview-alias`, cheap because assets are deduplicated by hash, unless Cloudflare
offers moving an alias onto an existing version). A cancelled pending traffic step is harmless,
because a newer one replaces it; a traffic step is skipped (with a notice) when the SHA already live
there is a descendant of this one (`git merge-base --is-ancestor`).

Note: events created with `GITHUB_TOKEN` start no other workflow (GitHub rule). Nothing may wait
for a `deployment_status` of our own Deployments; consumers poll (5.2) or are called directly (6.2).

### 5.2 Preview lookup for e2e, release QA and screen capture

`scripts/deployment-environments.mjs` gets the Workers names `Workers Preview – chipin-app`,
`Workers Preview – chipin-site`, `Workers Production – chipin-app`, `Workers Production – chipin-site`
and `Workers Production – chipin-www`. The `Workers` prefix is needed (review r2 N-h):
`Production – chipin-site` and `Preview – chipin-site` are already the Vercel site project's names
(`SITE_ENVIRONMENTS`), so readers would otherwise have to filter by creator. All Workers
Deployments are created by `github-actions[bot]`: previews by `workers-preview-deploy.yml`, production
receipts by `release-after-promote.yml` (section 6.2). The creator and the status `log_url` are not
proof: every workflow with `deployments: write` posts as `github-actions[bot]`, a same-repository
branch can declare that permission, and `log_url` is free text. So:

- Consumers treat the Deployment as a hint and check `environment_url` against the exact preview-host
  regex of section 3.
- Jobs that act with a token on a Deployment's payload (the pin of section 5.3, the release QA pin)
  verify the version on Cloudflare, the source of truth for the account:
  `wrangler versions view <version_id> --json` must show the tag equal to the expected `sha12` and a
  message naming the expected full SHA, on the expected Worker. For previews this is enough: any
  CI-token holder could forge it, but the same population can forge the Deployment anyway. The prod
  promote does not rely on it (section 6.2, run record).
- Production receipts are trusted only through the run that wrote them: the payload cites the
  `release-after-promote.yml` run, which the reader verifies (`verifyWorkflowRunReceipt` in
  `ChipIn-one/.github`, section 6.2).

The consumers keep their logic and change only the source:

| Consumer                                                                | Change                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/e2e-sw-resolve-preview.mjs` / `e2e-sw.yml`                     | Wait for our `Workers Preview – chipin-app` Deployment of the head SHA (or of the earlier equivalent PR commit, same rule). The "refused build" path reads our `failure` status instead of the `Vercel – chipin-frontend` commit status. Fork and Dependabot PRs are refused at once (section 5.1).                                     |
| `scripts/release-qa/core.mjs`, `runtime.mjs` / `prepare-release-qa.yml` | Environment and URL check as above; the zero-input walk picks the newest `master` SHA with green `frontend-ci` and a `success` Preview; the pin verifies the version on Cloudflare; `probePublicPreview` without the bypass secret.                                                                                                     |
| `e2e-run.yml`, `apps/app/e2e/support/config.ts`                         | Allowlist only version and alias hosts `https://<label>-chipin-app-preview.<sub>.workers.dev` (one label, `<sub>` a constant). `app-preview.chipin.one` is **not** in the e2e allowlist: its content changes with every pin (section 5.3). The Vercel pattern stays until PR 6; bypass secret removed. Production hosts stay forbidden. |
| `screen-capture.yml` (manual only, #1296)                               | No change: captures run on the dev server and `astro preview`.                                                                                                                                                                                                                                                                          |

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
2. Resolves the SHA's `Workers Preview – chipin-app` Deployment and verifies the version on Cloudflare
   (section 5.2).
3. Refuses to replace an open release QA pin unless `force` is set (logged in the QA Issue). A
   release QA pin is open while its QA Issue is open, or, before the Issue exists, while its
   `prepare-release-qa.yml` run is in progress.
4. Runs `wrangler versions deploy <version_id>@100 --env preview`. No rebuild: the version already
   exists on `chipin-app-preview`.
5. Records a Deployment `Preview pin – app-preview.chipin.one` so the pinned SHA is visible on the
   repository page.

`prepare-release-qa.yml` pins the release candidate the same way, records the pin (source
`release-qa`, its run id) in the same job inside `app-preview-pin`, adds the QA Issue to the record
at the end of the run (`record-pin`, also in the group, only while the newest record is still its
pin) and names the pinned SHA in the QA Issue. The QA round re-checks the pinned SHA and version at
its end (`release-qa-close.mjs` reads the newest `Preview pin` Deployment created by
`github-actions[bot]` with the expected payload shape and refuses a mismatch). The host is a PWA origin, so a tester's service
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

The `workflow_run` job of `workers-preview-deploy.yml` uploads the `development` bundle with
`wrangler versions upload --env dev --no-bundle` and moves traffic with
`wrangler versions deploy <version_id>@100 --env dev` (inside the `workers-dev` group, section 5.1)
to `chipin-app-dev` and `chipin-site-dev` (both always, section 5.4) only when all of these hold: `workflow_run.event == 'push'`,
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
  cut-over (section 9.2), a rollback past version or record retention (rollback below) and the
  rehearsal. Tags are not protected on a private Free repository: anyone with write access (every
  agent session acting as the owner included) can create a tag on any commit or move an old one. So
  `deploy_existing_tag` refuses unless all of these hold (review r3 B1):
  - the tag matches `^v\d+\.\d+\.\d+$`;
  - `tag^{commit}` is an ancestor of (or equal to) `origin/master` (full-history checkout);
  - every earlier `release.yml` run record and every `Workers Production – *` receipt that names the
    tag names the same `sha` as `tag^{commit}`. The GitHub Release of the tag is compared only when
    its `target_commitish` is a 40-hex SHA (a branch name such as `master` pins nothing and is
    ignored; review r4 Nit 3). A moved tag is refused;
  - the tag was released (review r6 Nit 4), shown only by evidence that the actors this check
    targets cannot create (review r7 Nit 3): a valid app receipt (section 6.2) whose payload names
    the tag; a `Production – chipin-frontend` Deployment created by `vercel[bot]` whose `sha` is the
    tag's commit (the releases before the cut-over); or a `release.yml` run record that names the
    tag, from a run that passes the run rules of promote step 2. The GitHub Release (anyone with
    write access can create one, and an engine Release made with `GITHUB_TOKEN` looks like a branch
    workflow's), the site and www receipts (informational only) and other run records do not count.
    A tag created on an old commit that was never released has none of these and is refused, so it
    cannot be built and promoted as a "rollback" without QA.

  These checks, and the build itself, use the SHA the guard resolved once (`verified_sha`), never
  the tag name again (review r4 B-1, jobs below).

- `dry_run` (boolean): engine with `apply: false`, and in `mode=release` no build, Sentry release or
  upload, also when the plan reports `ALREADY_RELEASED` for an already tagged SHA (PR #1322 review);
  with `deploy_existing_tag` it is the rehearsal of section 9.1.
- `candidate_sha` (full SHA, default: the SHA of the passed release QA round, else required) and
  `targets` (`app+site` default, `app`, `site`; `site` always includes `chipin-www`).
- `skip_qa_check` (boolean, default `false`): skips the release QA verdict of the guard; set only by
  the owner and logged in the job summary (review r2 N-e).

No GitHub environment is used: GitHub environment names are case-insensitive, the Vercel-created
`Production` environment already exists, and on Free a private repository gets no protection from an
environment anyway (D7). So no `production` / `cf-production` environment is created, and the
approval gate is the owner's own local promote run.

Jobs:

1. **guard** (read-only): the guard of today's `release-on-production.yml`, unchanged in substance:
   the SHA is on `master`, not older than the newest tag, its `.github/workflows` equals the `master`
   tip if untagged (#838), `frontend-ci` green on it. Plus: the release QA verdict of the SHA is
   `passed` or `NO_MANUAL_QA_REQUIRED` (`scripts/release-qa-*`), unless `skip_qa_check` is set. In
   `mode=deploy_existing_tag` it runs the B1 tag checks above and, of the base checks, only `master`
   ancestry and `frontend-ci` green on the tag's commit; it skips "not older than the newest tag",
   the untagged `.github/workflows` rule and the release QA verdict, which would refuse every
   rollback past retention (review r5 N-5). **It outputs `verified_sha`**
   (review r4 B-1): `candidate_sha` in `mode=release`, `tag^{commit}` as resolved once in
   `mode=deploy_existing_tag`. Every later job uses this output, never the tag name, to pick code.
   Until the cut-over, `mode=release` is refused while `release-on-production.yml` is enabled (a
   `dry_run` passes): a tag cut here first would make the later Vercel Promote of that SHA
   `ALREADY_RELEASED`, so `close-qa` would not run and the Slack release message would stay silent
   (PR #1322 review). Before the cut-over only `mode=deploy_existing_tag` is used (sections 9.1, 9.2).
2. **release**: the org engine `ChipIn-one/.github/.github/workflows/release.yml` (pinned), as today:
   version from `## Version impact`, tag `vX.Y.Z` and GitHub Release on the SHA. The tag comes
   **before** the build, so the single production build carries the version and the Sentry release.
   This removes today's second "tagged redeploy" build. Decision (review r2 N-d, Q6): **tag-first**.
   The engine is applied here, before the build; a failed smoke leaves a tag and Release without a
   production deployment, as a failed redeploy does today. The engine is a reusable workflow called
   at job level (`uses:`, as in today's `release-on-production.yml`), so this job has no steps of
   its own; the post-engine tag assert is the build job's (review r5 N-1). In
   `mode=deploy_existing_tag` this job is skipped.
3. **build** (no secret; GitHub-hosted or ephemeral, D6): runs in `mode=release` only without
   `dry_run` and when `needs.release.outputs.outcome` is `RELEASED` or `ALREADY_RELEASED` (allowed
   explicitly; the assert below proves the existing tag is on `verified_sha`; a plan run reports
   `ALREADY_RELEASED` for a tagged SHA, so `dry_run` is checked on its own), in `mode=deploy_existing_tag` after
   the guard alone (review r5 N-1). With `needs: [guard, release]`, a skipped `release` job would
   skip `build` under the default `success()`, so the condition is spelled out (review r6 Nit 2):
   `if: ${{ !cancelled() && needs.guard.result == 'success' && (inputs.mode == 'deploy_existing_tag' || (!inputs.dry_run && contains(fromJSON('["RELEASED","ALREADY_RELEASED"]'), needs.release.outputs.outcome))) }}`
   (wrapped in `${{ }}` because it starts with `!`). `sentry` and `upload` (below) carry the same
   kind of explicit `if:`, `!cancelled()` and `needs.build.result == 'success'` (for `upload` also
   `needs.sentry.result == 'success'`), so a skipped `release` job does not skip them. The `needs`
   context holds only direct dependencies (review r7 Nit 5), so `sentry` lists `needs: [guard, build]`
   and `upload` lists `needs: [guard, build, sentry]` (`guard` for `verified_sha`). Blocking the
   upload on Sentry keeps every promotable version symbolicated (the maps live one day); a Sentry
   outage blocks it, and "Re-run failed jobs" recovers, because the tag already exists. Checkout of
   **`verified_sha`**, not of the tag ref (review r4 B-1), with full history and tags so the version
   resolver sees the tag; the job fetches the tags again and asserts `git rev-parse HEAD == verified_sha` and `tag^{commit} == verified_sha`, so a
   tag moved between the guard and the checkout, or an `ALREADY_RELEASED` tag of that version on
   another commit, fails the run instead of building other code.
   `VITE_CHIPIN_ENV=prod`, `CHIPIN_DEPLOY_TARGET=production`, site
   `PUBLIC_APP_ORIGIN=https://app.chipin.one`; the Sentry plugin injects debug IDs and writes
   `hidden` source maps but uploads nothing (no token in this job); the maps go to a separate
   artifact with `retention-days: 1` and are removed from `dist`. The release artifact and the maps
   are named per attempt (`workers-release-<sha>-<run_attempt>`, `release-sourcemaps-<sha>-<run_attempt>`);
   the build outputs its attempt, and the later jobs download by it, so "Re-run failed jobs" reuses
   them and "Re-run all jobs" uploads new ones without a name conflict. The job fails if the built version
   label is not the tag (`0.0.0-dev-…` is a red job, replacing the owner's manual check). It also
   bundles each Worker and writes `asset-manifest.json` per Worker (asset path → SHA-256) and its
   digest `assets_sha256` (section 4).
4. **sentry** (repository secret `SENTRY_AUTH_TOKEN`, scoped to `project:releases`): pinned
   `sentry-cli`, no `npm ci`; creates the release `vX.Y.Z`, uploads the maps, finalizes. An existing
   release (created by the Vercel build, or by an earlier run) that already has a release date is not
   finalized again, so the date stays (PR #1322 review). Source maps
   never reach Cloudflare.
5. **upload** (repository secret `CLOUDFLARE_API_TOKEN_RELEASE`, see section 11): artifact check,
   a re-check that the tag still resolves to `verified_sha` (`git ls-remote`; a moved tag fails the
   job before anything is uploaded, review r4 B-1), then
   `wrangler versions upload --env production --no-bundle` to `chipin-app` / `chipin-site` /
   `chipin-www` with `--tag <sha12>` and `--message "vX.Y.Z <sha>"`. Upload only: the version gets
   no traffic, and no job runs `versions deploy` on a prod Worker (D7). The job writes the **run
   record** `release-versions.json` (review r2 NB1):
   `{tag, sha, run_id, run_attempt, workers: {<worker>: version_id}, assets_sha256: {<worker>: digest}}`,
   with the version ids from Wrangler's output file, the digests from the secret-free build job and
   `sha` = the `HEAD` the build job asserted (`verified_sha`), never a fresh lookup of the tag.
   It goes out as an artifact named per attempt (`release-versions-<run_attempt>`,
   `retention-days: 90`) together with the asset manifests, and in the job summary with the command
   for the owner. A re-run of the upload job uploads a second version with the same tag; readers use
   the record of the latest successful attempt (review r3 N1).

**Promote (owner, locally): `npm run release:promote -- <tag>`** (review r2 NS2). The tool lives in
`tools/release-promote/` and always runs from the `master` tip, with the tag as an argument, never
from the tag's own code:

- **Trusted code.** It refuses to run unless the checkout is clean and `HEAD` equals the fetched
  `origin/master`. The script uses Node built-ins only. `wrangler` comes from the tool's own minimal
  lockfile (`tools/release-promote/package-lock.json`), installed with `npm ci --ignore-scripts`;
  no `npm ci` of the monorepo, so no dependency install script runs on the machine. PR 4 verifies
  that `versions` and `deployments` commands work without the `workerd` postinstall. A rollback to an
  older tag therefore runs today's tool, and tags cut before PR 4 (the cut-over tag included) can be
  promoted.
- **Token.** The owner's Cloudflare token is read at start (prompt or keychain), never exported to
  the shell, and passed only into the environment of the `wrangler` child processes. `gh` (signed in
  as the owner) only reads runs, artifacts and Deployments, dispatches `release-after-promote.yml`
  and `release-followup.yml`, and, in `--reanchor` only, writes the repository variable
  `WORKERS_DRIFT_REANCHOR` (review r7 Nit 6). No Sentry token is needed locally.
- **Untrusted inputs (review r3 N9).** The run record and the asset manifests come from a build that
  ran `npm ci` of the tag. The tool downloads them into a fresh temporary directory and parses them
  strictly: a fixed schema, no extra keys, regexes for every value (tag, 40-hex SHA, run id, version
  id as a UUID, worker names from a fixed list, asset paths without `..` or a leading `/`, 64-hex
  digests). Anything else stops the tool.
- **One syntax (review r3 N2):**
  `npm run release:promote -- <tag> [--run <id>] [--targets app|site] [--rehearsal | --cutover | --verify | --reanchor app|site|www] [--records] [--kind release|rollback] [--accept-drift]`.
  The tag always comes first; every example in this spec uses this form. Without `--targets`, all
  three Workers are targets.

Steps, per target in the order `chipin-app`, `chipin-site`, `chipin-www` (order rule below):

1. **Preflight.** For all three prod Workers, not only the targets, reads the deployment history
   since that Worker's **anchor** (defined once below, with the carry-forward receipt whose payload
   holds the state of all three Workers; review r4 S-1, r5 SF-1/SF-2, r6 Nit 1) and
   applies the drift rules below (the history rule of S4 and the known-versions rule included);
   refuses, with a report, when an unknown deployment happened or the history does not reach back to
   the anchor. Refuses when `workers-drift.yml` has no
   **completed** run (any conclusion) in the last 12 hours (review r3 S2): a red drift check is
   expected after an unfinished promote, a break-glass rollback or CI-token abuse, and in all three
   the recovery is this tool. `--accept-drift` overrides these refusals, after the tool has shown
   the full report and the owner has confirmed it. **One exception (review r4 Nit 8):** when
   `workers-drift.yml` is disabled, the tool refuses even with `--accept-drift` and prints
   `gh workflow enable workers-drift.yml` and `gh workflow run workers-drift.yml`; re-enabling is
   cheap, and a disabled check is the state an attacker wants.
2. **Identify the candidate by run, not by text (review r2 NB1).** With `gh`, finds the `release.yml`
   run for the tag. **Run rules:** `path` `.github/workflows/release.yml`, `event`
   `workflow_dispatch`, `head_branch` `master`, `conclusion` `success`, actor the owner. The tool
   takes the newest such run whose `release-versions.json` names the tag; `--run <id>` names the run
   explicitly, and that run must pass the same run rules (review r3 N1). Within the run it uses the
   record of the latest successful attempt (`run_attempt`). It downloads the record and the asset
   manifests (parsed as above) and checks each manifest against `assets_sha256`. **Code rules
   (review r3 B1):** the record's `tag` is the tag asked for, its `sha` equals the tag's commit
   (`git rev-parse <tag>^{commit}` after `git fetch --tags --force`) and is an ancestor of (or equal
   to) `origin/master`; otherwise the tool refuses. Then, on Cloudflare
   (`wrangler versions view --json`), each recorded `version_id` must exist on its Worker with the
   expected tag and message.
   When Cloudflare holds more than one version with that `sha12` tag (the rehearsal and the cut-over
   upload the same tag twice; `deploy_existing_tag` re-uploads), the tool refuses unless `--run <id>`
   names the run explicitly. Cloudflare's tag and message alone are never enough: any CI-token
   holder can set them. If Q14 holds and the CI tokens are told apart among themselves (owner
   step 5), the tool also refuses a version not authored by the release token; if all account-owned
   tokens show the same author, this version rule is dropped and only the deployment rule of Q14
   stays (review r4 Nit 7).
3. Adds the version with no traffic: `wrangler versions deploy <current>@100 <new>@0 --env production`.
   Preview URLs stay off on the prod Workers (section 3), so the version is reached through the
   override header.
4. **Smoke** with `Cloudflare-Workers-Version-Overrides: <worker>="<new>"` on every request, assets
   included. Hosts: `app.chipin.one`, `chipin.one`, `www.chipin.one` for a normal release;
   `app-cutover`, `site-cutover`, `www-cutover.chipin.one` with `--rehearsal` and `--cutover`
   (review r2 NS1: before the DNS switch the real hosts still resolve to Vercel, which ignores the
   override header). Checks:
   - release-invariant headers per host (HSTS, `X-Frame-Options`, `nosniff`, Referrer-Policy,
     Permissions-Policy present, CSP with `frame-ancestors 'none'` and `object-src 'none'`), including
     `X-Robots-Tag` absent on the site's `/` and `/ru/` and present under `/join/*`; exact values are
     not compared with `master`, so a rollback to an older tag passes (4b review B1);
   - the HTML body hash equal to the `index.html` entry of the run's asset manifest, so zone rewrites
     (Email Obfuscation, Rocket Loader, Web Analytics injection) are caught, not only headers;
   - asset bodies equal to the run's asset manifest (proves assets follow the override, Q4, and that
     the version is the one CI built, NB1);
   - redirects, asset revalidation, `/api` reachable with a read-only call, version label = tag,
     `/api/stats` and `/join/...` on the site;
   - `/.well-known/assetlinks.json` on the app and site hosts (TWA of #1177): content type
     `application/json` and body equal to the run's asset manifest entry;
   - `chipin-www` (review r2 N-l): `301`, `Location` = `https://chipin.one` + the same path and query,
     the site's HSTS header;
   - `chipin-app.<sub>.workers.dev`, `chipin-site.<sub>.workers.dev` and
     `chipin-www.<sub>.workers.dev` serve nothing.

   Prod data is only read. A failed smoke returns the version to 0% (deployment back to
   `<current>@100`) and stops.

5. **Promote**: `wrangler versions deploy <new>@100 --env production`, the tested version without a
   rebuild.
6. **Post-promote smoke** (the same checks without the override header, same hosts); on failure the
   tool runs `wrangler versions deploy <previous>@100` and stops with an error.
7. **Records**: after the last target, the tool dispatches `release-after-promote.yml` with the tag,
   the `release.yml` run id, the targets and the kind (`release` or `rollback`), waits for the run
   and reports its conclusion. When it succeeded, the tool dispatches `release-followup.yml` (below).
   It writes nothing itself. `--rehearsal` and `--cutover` dispatch nothing; the cut-over records
   come from `--verify --records` at the end of the session (section 9.2, review r3 N8).

Further modes: `<tag> --verify` runs only the post-promote smoke and checks that each target has a
single version, at 100%, the recorded one, with no traffic change (used after the DNS switches of
section 9.2). The candidate is found by the same run, code and duplicate-tag rules as step 2, so
after the cut-over upload `--run <id>` is needed (review r3 N2).

`--verify --records` is the **records-only mode** (review r7 SF-1): it never changes traffic. It
refuses unless every target is already at a single version, at 100%, the recorded one, and every
non-target is at a single version, at 100%, its version in the carry-forward receipt's payload
(the rule the receipt run's Verify applies; review r8 Nit 2). Then it dispatches `release-after-promote.yml` with the given targets, and the
tool dispatches `release-followup.yml` when that run succeeded. The kind is `cutover` while no
valid app receipt exists (section 9.2 step 4b; every Worker is then a target); otherwise `--kind`
is required and names the kind of the run being replayed. It serves the cut-over records and the
recovery after a voided receipt (below).

**Order, failure and resume (review r2 NS5).**

- Targets run in the order `chipin-app`, `chipin-site`, `chipin-www`. The first failure stops the
  run; the tool reports the version each Worker is on and which steps are done.
- Re-running the same command is safe: a Worker already at 100% on the recorded version skips steps
  3–6. **Exception, if Q14 holds (review r4 S-2):** when that active deployment is not authored by
  the owner's token (a break-glass rollback in the dashboard, a dashboard action, a CI-token
  deploy), the tool re-issues `wrangler versions deploy <same version>@100 --env production` with
  the owner's token, runs the post-promote smoke (step 6) and only then goes on to the records;
  otherwise `release-after-promote.yml` would refuse the state forever. If owner step 5 shows that a
  same-version deploy creates no new deployment, the tool instead deploys
  `<same version>@100 <previous>@0` and then `<same version>@100`: traffic never changes, and the
  second deployment differs from the active one, so it is new and the owner's (review r5 N-3).
  `<previous>` must be a known version, or the intermediate deployment (in the history at 0%)
  turns every later receipt run red (review r6 Nit 3): it is that Worker's version in the
  carry-forward receipt when that differs from the active one, otherwise that Worker's version in
  another `release.yml` run record that passes the run and code rules of step 2, differs from the
  active version and still exists on Cloudflare (the tool picks the newest such record). With none,
  it stops and reports (review r7 Nit 4); the way out is `release.yml` with
  `mode=deploy_existing_tag` of any released tag, which creates a qualifying record. That case needs
  no other qualifying record within 90 days (one release whose version is the active one is enough,
  review r8 Nit 5); until then the Worker cannot be receipted if Q14 holds. On
  this path a failed smoke does **not** revert
  (the "previous" version is the same one): the tool stops and reports. A leftover `<new>@0`
  resumes at the smoke; the records are written by a new dispatch at the end (every successful `release-after-promote.yml` run writes fresh receipts, S1). An interruption
  (laptop sleep, network) between promote and records is therefore fixed by running the command
  again; until then the drift check alerts and the QA Issue stays open. A failed
  `release-after-promote.yml` run is fixed the same way: a new dispatch, never GitHub's "Re-run"
  (a re-run attempt of the receipt job adds a second receipt notice to the same run, which makes the
  receipt ambiguous, S1).
- When a release changed what app and site share and one target failed, the tool asks whether to
  roll back the other one too (the rule below); it never does it silently.

**What release QA covers (review r2 NB1).** Release QA certifies the _preview_ build of the SHA
(`VITE_CHIPIN_ENV=dev`). The prod artifact is tested only by the override smoke and the post-promote
smoke. This holds permanently, not only during the dual run (R1 in section 13).

`release-after-promote.yml` (review r2 NS4, r3 S1; `workflow_dispatch` on `master`, inputs tag, run
id, targets, kind; permissions `contents: read`, `actions: read`, `deployments: write`; secret
`CLOUDFLARE_API_TOKEN_READ` only). It has exactly one job, the registry `job` of PR G, so its
conclusion depends only on verification and receipts. Facts this shape follows, from
`verifyWorkflowRunReceipt` in `ChipIn-one/.github` `automation/completion.mjs`: the cited run must
be the newest run of the workflow (any status), completed with `conclusion: success`, with no other
run of the workflow still running and no re-run attempt after it; the receipt Deployment must be
created inside the run and the job window; the registry job's logs, across all successful attempts,
must hold exactly one `Production receipt: deployment <id> for <sha>` notice; the newest status's
`log_url` must be the run's `html_url`; the Deployment `task` must be the registry task; one run id
may be cited by one receipt only (counted within the registry environment, so the site and www
receipts of the same run do not conflict); and the verifier takes a single environment name.

**Valid and carry-forward app receipts (review r5 SF-2).** The "newest run" and "no other run still
running" facts make every earlier receipt unverifiable while a receipt run is in progress and after
any failed run. So readers that need the last good state, not completion's current receipt, use
two separate terms:

- a **valid app receipt** is a `Workers Production – chipin-app` receipt whose run passes every
  other rule of `verifyWorkflowRunReceipt`: path, event `workflow_dispatch`, `master`,
  `conclusion: success`, no re-run attempt, the Deployment created inside the run and the job
  window, exactly one receipt notice, `log_url`, registry task; and whose payload `sha` of each
  Worker passes the code rule of promote step 2. Only "newest run of the workflow" and "no other run
  still running" are dropped;
- the **carry-forward receipt** is the newest valid app receipt, ordered by its run (review r6
  SF-B): runs whose app receipt fails the rules above are skipped, like newer failed or cancelled
  runs and the current run. It is not "the newest successful run, then its receipt": a forged
  Deployment in `Workers Production – chipin-app` that cites the newest receipt run (one run id may
  be cited by one receipt only) voids that run's receipt, and the carry-forward receipt then falls
  back to the previous valid one, whose anchors are older, so more history is checked, not less;
- the **anchor** of a Worker (review r6 Nit 1, SF-A), the one definition that the promote
  preflight, the receipt run's history check and the drift check use: that Worker's
  `cloudflare_deployment_id` in the carry-forward receipt, or, while no valid app receipt exists,
  the deployment id in `WORKERS_DRIFT_BASELINE` (only while that variable exists; the baseline
  phase, below); when `WORKERS_DRIFT_REANCHOR` holds an entry for that Worker that Cloudflare
  created later than that id (the owner's re-anchor, below), the re-anchor's deployment id instead.
  Every id is looked up among that Worker's own deployments on Cloudflare; an id that is not found
  there (a typo, another Worker's id) is ignored, fail closed: the other id stays the anchor, and
  with none left the reader fails. **The history since an anchor always includes the anchor
  deployment itself** (review r7 SF-2): every version in it, at any percentage, must pass the
  known-versions rule. For a receipt anchor this repeats a check the receipt run already made; for
  a re-anchor or baseline deployment it is the only check that deployment gets.

This is safe because every reader of the carry-forward receipt also applies the history rule since
its anchors (below): anything that happened after it is checked. The promote preflight, the
non-target rule of Verify, the history rule and the drift check's expected state all use the
carry-forward receipt. Completion and the drift check's first bullet keep the strict rule: the
**newest** app receipt must pass `verifyWorkflowRunReceipt` in full.

**Recovery after a voided receipt (review r6 SF-B, r7 SF-1).** The fix replays the **voided run's
own tag, release run, targets and kind** in the records-only mode, which refuses any traffic
change: `npm run release:promote -- <tag> --run <release run id> --verify --records [--targets <targets>] --kind <kind>`.
The drift alert names these values, from the payload of the receipt the voided run wrote: that
receipt is the Deployment whose id appears in that run's single
`Production receipt: deployment <id>` notice, not merely one created inside the run's window, and
the tag and release run are taken from the targets' `workers.<target>` entries, not from the
top-level `tag` (which is the app's; review r8 Nit 1). If these values are wrong, the replay
refuses (fail closed). A promote without `--targets` is **not** the recovery: when app
and site are on different tags it would promote a Worker the owner kept back. With one voided
receipt the replay always passes: that run's non-targets were checked against the receipt that is
now the carry-forward one, and its history check runs from the fallen-back anchors. It writes a
fresh receipt, whose anchors are current again. With several consecutive voided receipts, the owner
replays them oldest first; when a replay cannot pass without a traffic change, the tool refuses,
and the owner decides on a deliberate promote. That is never automatic and never a re-anchor. A
voided cut-over receipt (no older valid app receipt) is recovered with
`npm run release:promote -- T --run <id> --verify --records`, which runs against the baseline
anchor (section 9.2 step 4b). Only if the fallen-back anchor is no longer in the listing (more than
10 deployments since then), or no anchor is left, does the run stay red; that case is the
re-anchor's (below).

1. **Verify.** **All three Workers are verified on every run** (review r4 S-1), whatever the
   targets. For each target, the cited `release.yml` run must pass the run rules and the code rules
   of promote step 2 (B1: record `sha` = the tag's commit, an ancestor of `master`), and Cloudflare
   (read token) must show an active deployment of a single version, at 100%, the recorded
   `version_id` (review r7 SF-2). For a Worker that is not
   a target, the job reads its active deployment on Cloudflare and accepts it only when it is a
   single version, at 100%, the version named for that Worker in the carry-forward receipt's payload (so a site-only promote does
   not depend on a `release.yml` record that expired after 90 days, review r4 Nit 4); any other
   active version fails the run (review r5 SF-2). With no carry-forward receipt yet (the cut-over
   records run of section 9.2 step 4b), every Worker must be a target: `--records` dispatches
   `targets=app+site`. If Q14 holds, the active deployment of every Worker must also be authored by
   the owner's token (the promote tool makes it so on resume, S-2).
   **History (review r5 SF-1):** before writing, the job applies the drift check's history rule and
   known-versions rule (below) to each of the three Workers' full deployment history since that
   Worker's anchor (defined above; review r6 Nit 1). An unknown version, or a listing that does not
   reach the anchor, fails the run and writes nothing. So a deploy-and-revert between two receipts cannot be laundered by
   a new receipt that moves the anchor past it; the failure is loud, because the newest run is then
   red, which the drift check and completion both see.
   **Public hosts (review r4 S-3):** the job then fetches `https://app.chipin.one/` and
   `https://chipin.one/` (no override header) and compares each `index.html` body hash with the
   `index.html` entry of that Worker's asset manifest (for a Worker that is not a target, the
   `index_sha256` of the carry-forward receipt's payload); it checks that `https://www.chipin.one/`
   answers `301` to the apex. Each fetch has a short bounded retry (three attempts within about a
   minute) for edge propagation (review r5 N-2). The `www` check cannot tell Workers from Vercel,
   whose `apps/site/vercel.json` also answers `301`; that is accepted, because the app and site
   checks gate the run. Before the cut-over, during the rehearsal and after the fallback of
   section 9.3 the real hosts serve Vercel's build, whose `index.html` differs (PR 4 proves it for
   the same tag; if it does not differ, the production `_headers` / HTML generator adds a fixed
   Workers-only marker to `index.html`), so the run fails and writes nothing. Receipts are therefore
   written only while the real hosts serve the Workers versions. Anything else fails the run and
   writes nothing.
2. **Receipts.** With `GITHUB_TOKEN`, every successful run writes a **fresh** `chipin-app` receipt
   (also for `targets=site`, a records-only resume and `kind=cutover`) on the app's verified SHA,
   plus `chipin-site` / `chipin-www` receipts when those were targets. Deployments
   `Workers Production – chipin-app` / `– chipin-site` / `– chipin-www` with
   `production_environment: true`, `task` = the registry task, and a `success` status whose
   `log_url` is this run's `html_url`. **The app receipt payload carries the verified state of all
   three Workers** (review r4 S-1):
   `{run_id, path, kind, targets, tag, sha, workers: {<worker>: {version_id, tag, sha, release_run_id, cloudflare_deployment_id, index_sha256}}, reanchored: {<worker>: {deployment_id, set_at, incomplete, skipped}}}`
   (`run_id` and `path` cite this run; top-level `tag` and `sha` are the app's; the Cloudflare
   deployment ids serve the drift history rule, S4; `index_sha256` serves the public-host check of
   later runs; `kind` and `targets` feed
   `release-followup.yml`, review r4 Nit 5; `reanchored` copies whole every `WORKERS_DRIFT_REANCHOR`
   entry that was the anchor of this run, so each skip is on record in a receipt, review r6 SF-A,
   r7 Nit 7, and is empty otherwise). Only the app receipt emits the notice
   `Production receipt: deployment <id> for <sha>`, exactly once. The site and www receipts log a
   notice with another prefix (`Workers receipt: …`) and are **informational only**: no reader (the
   promote tool, this workflow, the drift check, `release-followup.yml`, the engine) trusts them,
   because nothing can verify them. They are written before the app receipt, and a failed one is
   only a warning, so a transient failure cannot void an app receipt already announced by its
   notice (review 1325 finding 2). For `kind=rollback`, as the last step, the Deployments of the carry-forward
   receipt's app SHA are marked `inactive`, and only when that SHA differs from this run's app SHA
   (review r8 SF-B): a records-only replay of a rollback never marks the current SHA inactive.

Everything else runs in a separate workflow, so it cannot change the receipt run's conclusion:
`release-followup.yml` (`workflow_dispatch` on `master`, input the receipt run id; permissions
`contents: read`, `actions: read`, `deployments: read`, `issues: write`; secrets
`SENTRY_AUTH_TOKEN`, `CHIPIN_COMPLETION_DISPATCH_TOKEN`). The promote tool dispatches it after the
receipt run succeeded. It refuses unless the cited run is the **newest** successful
`release-after-promote.yml` run on `master` and its app receipt is the newest verified one, so an
old run cannot be replayed (a replay would repeat the Sentry deploy of an old tag; review r4 Nit 5).
It reads tag, kind and targets from that app receipt's payload (the runs API does not return
`workflow_dispatch` inputs), not from its own input. Every step is safe to repeat: a closed QA Issue
is skipped, and the notify carries a marker keyed on (tag, kind), so the new receipt run of a resume
does not notify twice. The marker suppresses a notify only while every app receipt written since it
names the same tag and kind; a receipt of another tag or kind in between (a second rollback to the
same tag weeks later) notifies again (review r5 N-4). A repeated Sentry deploy only adds a
duplicate deploy entry to the same release, which is harmless:

1. **Sentry deploy** of `vX.Y.Z` (or of the older tag for a rollback).
2. **Completion dispatch** (`kind=release` only): the `frontend-production-deployed`
   `repository_dispatch` to `ChipIn-one/.github` with `CHIPIN_COMPLETION_DISPATCH_TOKEN`, as
   `forward-production-deployment.yml` sends it today. Without it, completion falls back to the
   throttled schedule (about 5–6 hours).
3. `kind=release`: `release-qa-close.mjs`, IndexNow (`indexnow.yml` as `workflow_call`) when the site
   was promoted, and `release-notify.mjs` (the "redeploy" outcome becomes "promote").
   `kind=rollback`: the notify with outcome "rolled back", listing the Issues the bad release
   completed for a manual check (no completion dispatch). `kind=cutover`: Sentry deploy only.

**When the receipt is untrusted (stated plainly, S1).** The newest app receipt is invalid, and every
frontend Issue waits in `production-evidence-untrusted`, while any `release-after-promote.yml` run is
in progress (short), and after any failed, cancelled or re-run `release-after-promote.yml` run newer
than the receipt: a verify failure, an agent's mistaken dispatch, or a forged newer Deployment in
`Workers Production – chipin-app` (any branch workflow with `deployments: write` posts as
`github-actions[bot]`). This fails closed; nothing completes wrongly. The fix is the next good run:
a records-only replay (`--verify --records`, above) of the tag, release run, targets and kind of
the carry-forward receipt, which changes no traffic and only dispatches a new
`release-after-promote.yml` (review r7 SF-1). When the forged Deployment cites the run of the
carry-forward receipt, the replayed run is the voided one (recovery after a voided receipt, above;
review r6 SF-B, r7 SF-1). The drift check reports an untrusted newest app receipt, so the owner
learns of it without waiting for stuck Issues.

Anyone with write access can dispatch `release-after-promote.yml`. It writes receipts only for a
state that Cloudflare shows, only while the real hosts serve that state (review r4 S-3), and only
for versions that a qualifying `release.yml` run built from a `master` commit (B1). It does **not**
prove who set that state (review r3 S3): a CI-token holder can deploy any recorded version and then
dispatch this workflow, and it writes receipts. Only if Q14 holds (or the Q16 signature is adopted)
does the verify step refuse that case and the drift check alert on it; otherwise it is the residual
risk of section 1. Receipts written with `GITHUB_TOKEN` fire no `deployment_status`, and
nothing relies on one.

A failed CI run or a failed smoke leaves the tag and Release without a production deployment (same
state as a failed redeploy today); rerun the upload, or release the next SHA.

**Drift check (review r2 NS3, r3 S2–S4, N4, r4 S-1).** `workers-drift.yml`, schedule `23 */6 * * *` (four
runs a day, about 120 GitHub-hosted minutes a month), repository secret `CLOUDFLARE_API_TOKEN_READ`
(Workers Scripts Read), full-history checkout of `master`. It reads the expected state of all three
Workers only from the carry-forward receipt (above), whose payload names each Worker's version and
Cloudflare deployment id (review r4 S-1, r5 SF-2); site and www receipts are never read. For `chipin-app`,
`chipin-site` and `chipin-www` it checks:

- the newest `Workers Production – chipin-app` receipt passes the rules of `verifyWorkflowRunReceipt`
  (S1); an untrusted newest receipt alerts, separately from the checks below, which use the
  carry-forward receipt;
- the newest receipt across `Production – chipin-frontend` and `Workers Production – chipin-app`,
  the one completion reads after PR G, is valid by the engine's rules; a forged newer
  `Production – chipin-frontend` Deployment (which stalls completion after PR G, Q2) therefore
  alerts too (review r4 Nit 6). A Deployment in `Workers Production – chipin-app` that cites a
  receipt run already cited by another receipt is named in the alert as a forged citation, with
  the run it voids, that run's tag, release run, targets and kind (from the receipt that run's
  notice names, tag and release run from the targets' `workers.<target>` entries; review r8 Nit 1),
  and the records-only replay above (review r6 SF-B, r7 SF-1);
- the active deployment has a single version, at 100%, the one that payload names for the Worker
  (review r7 SF-2);
- the **full** deployment history since that Worker's anchor (defined above, the anchor deployment
  included; review r7 Nit 1, SF-2), not only the active deployment, so a
  deploy-and-revert inside one interval is seen; the receipt run applies the same rule before it
  writes a new anchor, so a stray dispatch cannot hide it either (review r5 SF-1). **History rule
  (S4):** `wrangler deployments list`
  is documented as returning only the most recent deployments (the last 10; PR 4 verifies whether the
  API pages further). The check fails closed when the listing does not reach back to that Worker's
  anchor (defined above, with the carry-forward receipt; review r6 Nit 1). So more than 10
  deployments since the anchor always alert, and an attacker cannot push a bad deployment
  out of the listing. The promote preflight and the receipt run apply the same rule;
- each deployment in that history uses only **known versions**: versions of a `release.yml` run
  record that passes the run and code rules of promote step 2 (so the record's `sha` is a `master`
  commit and the tag's commit, B1), or versions named in the payload of a valid app receipt
  (above; its `sha` for that Worker passes the same code rule; N4, r4 S-1, r5 SF-2: run-record artifacts
  expire after 90 days, receipts do not, so a version live for longer stays known), or, only in the
  baseline phase (below), the baseline versions (review r6 SF-A, r7 Nit 2). A re-anchor adds no
  known version. This
  covers the 0% step, the promote and a smoke revert. A deployment newer than the
  receipt with no newer receipt after 6 hours also alerts (an unfinished promote);
- `workers_dev` and `preview_urls` are off;
- if Q14 holds (section 11 step 5), no deployment was authored by a CI token; with the Q16
  signature instead, every active deployment carries a valid owner signature. This is the only rule
  that sees a CI-token holder promoting a known version (S3);
- **re-anchored** (review r6 SF-A, r7 SF-3, r8 SF-A): the check fails with a distinct message that
  names the Worker and lists the skipped deployments while a Worker's `WORKERS_DRIFT_REANCHOR` entry
  is its anchor (newer than the carry-forward receipt's), **and** while any
  `Workers Production – chipin-app` Deployment with a non-empty `reanchored`, valid or not (a
  re-run, a second citation or any other rule failure does not matter), has been followed by
  fewer than four `event: schedule` runs of `workers-drift.yml` completed before the current one
  (so the first four scheduled runs after it fail). A second receipt dispatch, a voided receipt or a forged citation therefore cannot clear
  the alert (a forged Deployment with a `reanchored` payload only alerts, fail closed), and the
  window is counted in scheduled runs, not hours, so disabling the workflow or a delayed or dropped
  scheduled run only postpones the mails (the promote preflight refuses a disabled drift workflow).
  So a re-anchor, the owner's or a hand edit, fails four scheduled runs, each of which mails the
  owner, **unless the receipt Deployment is deleted**: an actor who can hand-edit the variable can
  also mark that Deployment `inactive` and delete it, and no rule notices a missing receipt. Against
  that actor the mail is best-effort (residual, like the well-shaped edit below). While the listing still
  reaches the previous anchor, the check also reads the skipped list from Cloudflare and alerts when
  it differs from the entry's `skipped`, or when the entry is not shaped as the tool writes it.
  That catches only a careless hand edit: a well-shaped direct edit of the variable is reported as
  an ordinary re-anchor, and only the owner, reading the mail, can tell that he did not run it.
  With an `incomplete` entry (review r7 Nit 7; re-anchor step 3) the comparison cannot run;
- **baseline left over** (review r7 Nit 2): `WORKERS_DRIFT_BASELINE` exists while any
  `Workers Production – chipin-app` Deployment of kind `release` or `rollback` exists, valid or not
  (alert only; review r8 Nit 3).

Before the first receipt (from PR 4's merge to the cut-over) the expected state is the repository
variable `WORKERS_DRIFT_BASELINE` (`{<worker>: {version_id, deployment_id}}`), which the owner sets
after the bootstrap and updates after the rehearsal (`--rehearsal` prints the new value). **Baseline
phase** (review r6 SF-A, r7 Nit 2): readers use the variable, its ids as anchors and its versions as
known, only while it exists **and** no valid app receipt exists. After the first normal release's
receipt run (`kind=release` or `rollback`) has succeeded, the owner **deletes** the variable
(`gh variable delete WORKERS_DRIFT_BASELINE`); the drift check fails until he has. Until then a
voided cut-over receipt can still be replayed against the baseline (recovery above). Afterwards,
voiding every app receipt brings nothing back: with no anchor left, readers fail closed, and only a
re-anchor recovers.

**Re-anchor after an incident (review r5 SF-1, r6 SF-A; approved by the owner, Q17, 2026-12-10).** Once
an unknown deployment is in a Worker's history since its anchor, every receipt run, the preflight
and the drift check fail, by design, and only a successful receipt run moves the anchor;
`--accept-drift` covers only the local preflight. Without an override the repository would stay red
after any real incident. The override is an owner-only tool mode, never a hand edit of a variable:

`npm run release:promote -- <tag> --reanchor app|site|www` (the owner's `gh` and Cloudflare token).
For that one Worker only, the tool:

0. runs the trusted-code rule (clean checkout at the `master` tip), the token handling and the
   preflight of promote step 1 except its history refusal, which this mode replaces with steps 2
   and 3 (review r7 Nit 6). So it refuses when `workers-drift.yml` is disabled or has not completed
   a run in 12 hours, and in this mode `--accept-drift` overrides neither refusal (review r8
   Nit 6): a disabled drift check during a re-anchor is the state an
   attacker wants;
1. refuses unless the Worker's active deployment has a single version, at 100%, and that version is
   known (review r7 SF-2): its version in the carry-forward receipt, or the version that the
   `<tag>`'s `release.yml` run record names, found by the run, code and duplicate-tag rules of
   promote step 2 (`--run <id>` as there). So the unknown version itself can never be re-anchored
   as active, nor kept at 0% in the anchor deployment (`V@100 X@0`), and the owner restores a known
   version first (promote or rollback with `--accept-drift`);
2. reads the Worker's full history since its current anchor and prints every deployment it will
   skip (deployment id, version id, author, creation time), the unknown ones marked; when the
   listing does not reach the anchor (or no anchor is left) it says so and prints what it has;
3. asks for a typed confirmation: the Worker name and the number of skipped deployments; when the
   listing is incomplete, the Worker name and the word `INCOMPLETE` instead (review r7 Nit 7);
4. re-reads the active deployment, refuses if it changed since step 1, and writes only that
   Worker's entry of the repository variable `WORKERS_DRIFT_REANCHOR`
   (`{<worker>: {deployment_id, set_at, incomplete, skipped: [{deployment_id, version_id, author, created_on}]}}`)
   with the active deployment id and `incomplete` true when the listing did not reach the anchor;
   other entries stay as they are. It never touches
   `WORKERS_DRIFT_BASELINE`.

Effects: the entry becomes that Worker's anchor (above) for the receipt run, the preflight and the
drift check; it adds no known version, so the skipped versions stay unknown for any later history.
The owner then writes that receipt at once with a records-only run of the active release
(`--verify --records`, above) with `--kind` = the carry-forward receipt's kind (`cutover` while no
valid app receipt exists; review r8 SF-B). That run copies the entry whole into the receipt's `reanchored`
field, and its own anchor is then not older (for a records-only run, the same deployment; review
r7 Nit 7), so the entry stops anchoring. The drift check fails with the distinct "re-anchored"
message until four scheduled drift runs have completed after that receipt (review r7 SF-3, r8 SF-A). An entry Cloudflare cannot resolve on that Worker is ignored
(fail closed, anchor definition above).

Trust: this turns off a detection control for the skipped deployments, so it is not the same trust
as dispatching `release.yml`. `GITHUB_TOKEN` cannot write repository variables, so a branch
workflow cannot re-anchor; but any session acting with the owner's `gh`, and the organization
owners (the backend owner included), could set the variable directly. Hence: agents must not
re-anchor or set either variable ("Owner unavailable" below). Every re-anchor, the tool's or a
direct edit, fails four scheduled drift runs after its receipt, so it leaves the mail, and its
receipt records it (review r7 SF-3, r8 SF-A), unless the receipt Deployment is then deleted: the
same actor can do that, so against an actor able to edit the variable the mail is best-effort.
A well-shaped direct edit is reported as an ordinary re-anchor; the shape and skipped-list checks
catch only a careless one. The owner treats a re-anchor mail he did
not cause as an incident. The owner approved this mode on 2026-12-10 (Q17).

Alert channel: the run fails, and GitHub mails the owner about the failed scheduled run. That mail
leaves the repository, so closing an Issue cannot silence it, but GitHub sends it only to the user
who last changed the `schedule` line of the workflow, and only when that user's Actions notification
setting allows it (review r3 N9; owner step 6). Disabling the workflow (`actions: write`) can
silence it; that is why the promote preflight refuses when the workflow is disabled (not
overridable, r4 Nit 8) or has not completed a run for 12 hours. The preflight does not require a
green run (S2): a red check is the expected state during the recoveries the tool performs, and
`--accept-drift` overrides the other refusals after the report. A second channel outside GitHub is an open question (Q12).

**Rollback of a release:** the owner runs the same tool with an older tag,
`npm run release:promote -- <older tag>` (today's tool from the `master` tip, NS2): it finds that
tag's newest qualifying `release.yml` run, smokes the version under the override, promotes it and
dispatches `release-after-promote.yml` with `kind=rollback`. No rebuild; the tag stays, as today.
When the older version is past Cloudflare's version retention, or its run record past artifact
retention, the owner first runs `release.yml` with `mode=deploy_existing_tag` and that tag (a
rebuild, upload and new record), then the tool.

App and site roll back independently by default (`--targets app` or `site`). Both roll back when the
bad release changed what they share (links from the site into app routes, the `/join` flow, shared
i18n or tokens) or when unsure; the tool asks (above).

**Owner unavailable (review r2 NS5).** Only the owner promotes, rolls back and re-anchors
(`--reanchor`, review r6 SF-A); agents must not, and no workflow may. Agents also never set
`WORKERS_DRIFT_BASELINE` or `WORKERS_DRIFT_REANCHOR`, even in a session acting with the owner's
`gh`. Consequences, stated plainly:

- Recovery time from a bad release that passed the post-promote smoke is bounded by the owner's
  availability.
- **Break-glass (named option):** the backend owner, who owns the Cloudflare account, rolls back in
  the dashboard (**Workers → the Worker → Deployments → Rollback** to the previous version). The
  owner afterwards runs `npm run release:promote -- <older tag>`, which finds that version already
  active and only writes the records (with `--accept-drift` if the preflight refuses, S2). If Q14
  holds, the dashboard deployment is authored by the backend owner, not by the owner's token, so the
  tool first re-deploys the same version with the owner's token and smokes it (resume rule above,
  review r4 S-2). The drift
  alert in between is expected. This needs the backend
  owner's agreement (section 11 step 15).
- No release can happen while the owner is away. Tags do not pile up, because the engine tags only
  inside the owner's own `release.yml` dispatch.

## 7. Custom Domains and the `www` redirect

Records in the existing zone (report section 7); Email Routing MX and TXT records stay untouched.
Custom Domains are attached by the owner (dashboard or API), never by `wrangler.jsonc` (section 3).

| Host                                                    | Today                                      | Target                                                               | When                                                    |
| ------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------- |
| `app-preview.chipin.one`                                | none                                       | Custom Domain → `chipin-app-preview`                                 | PR 2                                                    |
| `app-dev.chipin.one`                                    | CNAME to Vercel                            | Custom Domain → `chipin-app-dev`                                     | after PR 2 soak                                         |
| `dev.chipin.one`, `site-dev.chipin.one`                 | Vercel (`chipin-site` Preview)             | Custom Domains → `chipin-site-dev`                                   | after PR 2 soak                                         |
| `app.chipin.one`                                        | CNAME `cname.vercel-dns-017.com`           | Custom Domain → `chipin-app`                                         | cut-over                                                |
| `chipin.one`                                            | Vercel (`chipin-site` Production)          | Custom Domain → `chipin-site`                                        | cut-over                                                |
| `www.chipin.one`                                        | Vercel, `301` from `apps/site/vercel.json` | Custom Domain → `chipin-www`                                         | cut-over                                                |
| `app-cutover`, `site-cutover`, `www-cutover.chipin.one` | none                                       | temporary Custom Domains → `chipin-app`, `chipin-site`, `chipin-www` | rehearsal to the end of the cut-over session (9.1, 9.2) |

A Custom Domain cannot be added while a CNAME or A/AAAA record for the host exists: the existing
record is deleted first, then the Custom Domain is created (Cloudflare creates the proxied record and
the edge certificate). Expect under a minute without a valid answer per host.

`www` → apex: a minimal Worker `chipin-www` (`apps/site/cloudflare/www-redirect.ts`, tested like the
other workers) answers every request with `301` to `https://chipin.one` + the same path and query,
with the site's HSTS header. It keeps decision #499 ("reviewed and rolled back with the site build"):
the rule lives in the repository, is uploaded by `release.yml` and promoted by the owner's promote tool with the site. Putting `www` on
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

- PR 1–4 and the `ChipIn-one/.github` PR G merged; `app-dev`, `dev.chipin.one` and `app-preview`
  on Workers for at least one week of normal work; at least one release QA round run against a
  Workers Preview.
- **Cut-over tag T (review r2 N-c).** The rehearsal and the cut-over use the tag Vercel Production
  serves. T must contain PR 1 (Worker code, `_headers` generator, `CHIPIN_DEPLOY_TARGET`, the
  temporary `*-cutover` hosts in the `prod` class) and ideally PR 4. In practice: a normal Vercel
  release cut after PR 4's merge, before the rehearsal. The promote tool itself runs from the
  `master` tip (section 6.2), so T does not need to contain it. The `*-cutover` hosts stay in the
  code until after the session (PR 5b, section 10; review r3 N3), so any Vercel release between the
  rehearsal and the session still yields a valid T.
- Accepted risk between PR 3 and the cut-over: release QA certifies the Workers preview build of a
  SHA while Vercel ships production from its own build of that SHA. The existing post-promote check
  of Vercel Production stays until the cut-over. After the cut-over the same gap stays in a smaller
  form: release QA certifies the preview build, and only the smokes test the prod artifact (section
  6.2, R1).
- **Rehearsal** on the prod Workers before they own any public domain: `release.yml` with
  `mode=deploy_existing_tag`, tag T and `dry_run` (no tag or Release), then
  `npm run release:promote -- T --rehearsal` (no records, no dispatch, so nothing public changes).
  The owner first attaches three temporary Custom Domains in the `prod` host class:
  `app-cutover.chipin.one` → `chipin-app`, `site-cutover.chipin.one` → `chipin-site` and
  `www-cutover.chipin.one` → `chipin-www` (review r2 NS1). The rehearsal proves upload, the run
  record, the owner's local token and tool, the 0% deploy, the override smoke, promote and the
  post-promote smoke for all three Workers, including the B4 robots rule, `/api/stats`, `/join` and
  the `www` redirect on the prod build. A GitHub-hosted runner job also fetches the three
  `*-cutover` hosts and must get the Workers responses unchallenged, as the public-host check of
  `release-after-promote.yml` will (owner step 9, review r5 N-2). It also shows what client IP the prod API sees behind the
  proxy; reading that needs the backend owner's logs (section 12 item 3). It cannot exercise Google
  sign-in or any `POST`, because the prod `Origin` allowlist rejects these hosts: the first prod
  sign-in on Workers happens live in step 3 of section 9.2, which is one more reason to keep the
  14-day window. The `*-cutover` hosts serve the prod headers, so the site there carries no
  `noindex` and is indexable: an unlinked, short-lived duplicate with a canonical to `chipin.one`,
  accepted. They are removed in the cut-over session
  (section 9.2 step 5). After the rehearsal the owner updates `WORKERS_DRIFT_BASELINE` (section 6.2).
- The owner records the current DNS records of `app.chipin.one`, `chipin.one` and `www.chipin.one`
  (type, value, proxy status, TTL) in the cut-over Issue; they are the rollback values.
- Vercel stays as is: projects, domains in the Vercel project settings, Git integration and
  `release-on-production.yml`. Vercel keeps building `master`, so a rollback target is always fresh.

### 9.2 Cut-over release (one owner session)

0. Disable the Vercel `deployment_status` workflows (`gh workflow disable release-on-production.yml`,
   `forward-production-deployment.yml`) so a stray Vercel Promote cannot tag. Do not delete them
   yet. `indexnow.yml` stays enabled: `release-followup.yml` calls it.
1. Run `release.yml` with `mode=deploy_existing_tag` and tag T, the tag Vercel Production serves at
   that moment (upload only), then `npm run release:promote -- T --run <id> --cutover` (`--run`
   because the rehearsal uploaded T before). It promotes on the prod Workers, which own no public
   domain yet, and smokes against the `*-cutover` hosts (the real hosts still resolve to Vercel,
   which ignores the override header). It dispatches nothing: no receipt exists until the real hosts
   are verified (step 4b, review r3 N8). Both origins then serve the same version, so DNS
   propagation mixes no shells, service workers or lazy chunks of two versions. The session should
   end within 6 hours of this step; otherwise the drift check alerts on the promote without a
   receipt, which is expected.

   **Abort path (review r2 N-k, r3 N8)**: until step 2, nothing public has changed. To abort,
   re-enable the two workflows of step 0 with `gh workflow enable`; the prod Workers keep T without
   a public domain, and the `*-cutover` domains are removed as in step 5. No receipt exists yet
   (receipts come only in step 4b), and a stray dispatch of `release-after-promote.yml` cannot write
   one, because its public-host check fails while the real hosts serve Vercel (section 6.2, review
   r4 S-3); so no reader takes Workers as production. Once step 4b has run,
   going back is the rollback of section 9.3, which marks the receipts `inactive`.

2. Delete the record of `app.chipin.one`, add the Custom Domain → `chipin-app`. Then
   `npm run release:promote -- T --run <id> --verify --targets app` against the real host.
3. Check the app by hand: Google sign-in (first prod sign-in on Workers), the version in Settings.
4. Same for `chipin.one` → `chipin-site`, then `www.chipin.one` → `chipin-www`, then
   `npm run release:promote -- T --run <id> --verify --targets site` (pages without `X-Robots-Tag`
   outside `/join/*`, `/join/...`, `/api/stats`, the `www` redirect,
   `/.well-known/assetlinks.json`). Check the IndexNow key file by hand.

   4b. **Records:** `npm run release:promote -- T --run <id> --verify --records`. It verifies all
   three Workers on the real hosts once more, then dispatches `release-after-promote.yml` with
   `kind=cutover` (receipts) and `release-followup.yml` (Sentry deploy only; no completion
   dispatch, QA close, IndexNow or notify for work that is already live).

5. Remove the Custom Domains `app-cutover`, `site-cutover` and `www-cutover.chipin.one` (review r2
   N-b). The host constant leaves the code with PR 5b after the session, effective from the next
   tag.

The next normal release goes through `release.yml` in `mode=release` and the owner's promote tool.
After its receipt run has succeeded, the owner deletes `WORKERS_DRIFT_BASELINE` (section 6.2,
baseline phase; review r7 Nit 2).

### 9.3 Rollback to Vercel (record switch back)

Within the rollback window (decision: 14 days after the cut-over, section 13 Q10):

1. Remove the Custom Domains of `chipin-app`, `chipin-site`, `chipin-www` (dashboard or API).
2. Re-create the recorded Vercel records (DNS only, as before). Vercel still holds the domains and its
   last Production deployment, so it serves at once; the certificate is reissued by Vercel if needed.
3. `gh workflow enable release-on-production.yml forward-production-deployment.yml`; releases go
   through Vercel Promote again. A release tagged on Workers meanwhile is promoted in Vercel from its
   `master` Preview; the tag already exists, so the engine reports `ALREADY_RELEASED`.
4. Mark the newest `Workers Production – chipin-app` / `– chipin-site` / `– chipin-www`
   Deployments `inactive` (review r3 N5), so no reader takes Workers as production any more. The
   newest receipt across both kinds is then an invalid Workers one, so frontend Issues wait in
   `production-evidence-untrusted` (fail-closed) until the next Vercel Promote writes a newer
   `vercel[bot]` receipt; the owner's Vercel release of the current tag (below) ends that state. A
   later stray dispatch of `release-after-promote.yml` writes no new Workers receipt, because the
   real hosts serve Vercel again and its public-host check fails (review r4 S-3).

Vercel Production stays on the cut-over tag. If a Workers release happened inside the window, the
Vercel fallback serves an older version than Workers did: users get that version skew once, and the
owner follows the rollback with a Vercel release of the current tag (step 3).

Clients: same origins, same `/sw.js`, same cache headers, so an installed PWA updates normally in
both directions; the HSTS and `__Host-` cookie are per origin and unaffected. After the window, PR 6
removes the Vercel path and the owner disconnects the Vercel projects.

## 10. Follow-up PRs (order and scope)

Order 1 → 2 → 3 → 4 → G → 5 → cut-over session → 5b → 6. Nothing public changes before PR 5: the rehearsal writes no
Deployment or Release, and PR G only accepts receipts that nobody writes before the cut-over. Each PR
keeps Vercel production untouched until PR 5; each is reviewed as usual, PR 2, PR 4 and PR G with a
deep review (deploy tokens, release, completion receipts). The "Needs" column lists the spec rules
each PR depends on (reviews r2 and r3, PR plan); they are written into this revision. PR 1 and PR 2
can start now; PR 4 and PR G need the r3 to r8 rules (B1, S1–S4; B-1, S-1–S-3; SF-1,
SF-2; SF-A, SF-B; r7 SF-1–SF-3; r8 SF-A, SF-B) and the Q14 result; the re-anchor mode of PR 4 is decided (Q17, 2026-12-10).

| #   | PR                                        | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Needs                                                                                                                                                                                                                                                                                                                                                      |
| --- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Workers code on `master`                  | Bring `apps/{app,site}/cloudflare/` and `wrangler.jsonc` from the pilot with the environments of section 3: top level a non-prod Worker, prod only in `env.production` (NS7), no Custom Domains in the file; host classes (with the temporary `*-cutover` hosts) and exact preview regex with `<sub>` as a constant, API upstream and preview `Origin` rewrite by host class, proxy header hygiene, the per-target `_headers` / `SECURITY_HEADERS` generator, `chipin-www` redirect worker; tests (host classes, rewrite conditions, spoofed forwarding headers, headers per target against `vercel.json` per host); `CHIPIN_DEPLOY_TARGET` in `vite.config.ts` / `sentry-sourcemaps.ts` / site `appOrigin` next to the Vercel rules, with tests that keep the Vercel behaviour unchanged. No workflow, no deploy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Owner step 3 (the `<sub>` value); NS7 (section 3)                                                                                                                                                                                                                                                                                                          |
| 2   | Preview and dev deploy                    | `workers-preview.yml` (build with the D6 runner rule and the Worker bundle), `workers-preview-deploy.yml` (the token part: `workflow_run` upload of the bundle with `master`'s config and `--no-bundle`, SHA/PR from the event, single-PR lookup, `meta.json` cross-check, `env:`-only values, no fork upload except the `run-name` maintainer dispatch, Dependabot behaviour verified, upload and Deployment outside `concurrency`, traffic step inside with descendant skip, `Workers Preview – *` Deployments, `master` → `chipin-*-dev` only for same-repository `push` events), `workers-preview-pin.yml` (lock, `force`, Cloudflare version check, fork/branch refusal), `scripts/deploy-scope.mjs` (from `vercel-ignore-build.mjs`, which stays for Vercel), Workers names in `deployment-environments.mjs`, local-tag `version-resolver.mjs` path, the `--env` workflow test, the artifact-check allowlist with the Worker bundle and manifests (and proof that `--dry-run --outdir` writes no `wrangler*.json`), the cache rule for `master` and dispatched builds with its workflow test, DEPLOYMENT.md section "Workers previews".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Owner steps 1–6, 8; section 12 answers; NS6, N-f, N-g, N-i, N-j, r3 N6, N7 (sections 4, 5.1); deep review                                                                                                                                                                                                                                                  |
| 3   | Preview lookup on Workers                 | `e2e-sw-resolve-preview.mjs`, `release-qa/{core,runtime,impact-rules,ui-paths}.mjs`, `prepare-release-qa.yml` (pin the candidate with the Cloudflare check), `release-qa-close.mjs` (pinned SHA re-check), `e2e-run.yml` and `e2e/support/config.ts` (version and alias hosts only, no bypass secret), `e2e-sw.yml` paths; tests; `docs/e2e-tests.md`, `docs/engineering/release-qa.md` (Settings build label check). Vercel Previews of PRs can be turned off afterwards (owner step 12).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | PR 2 live for some days                                                                                                                                                                                                                                                                                                                                    |
| 4   | Release on Workers                        | `release.yml` (modes `release` / `deploy_existing_tag`, `dry_run`, `skip_qa_check`; guard, engine (tag-first), the B1 tag checks of `deploy_existing_tag` (version regex, commit on `master`, moved-tag refusal, Release compared only for a SHA `target_commitish`, evidence that the tag was released, limited to valid app receipts, `vercel[bot]` receipts and qualifying run records, r6 Nit 4, r7 Nit 3), `verified_sha` from the guard (only `master` ancestry and `frontend-ci` of the base checks in `deploy_existing_tag`, r5 N-5), build gated on the engine outcome (`RELEASED` or `ALREADY_RELEASED`) with explicit `if:` conditions on `build`, `sentry` and `upload` and their direct `needs` lists (r6 Nit 2, r7 Nit 5) and checkout of that SHA and the `HEAD` and tag asserts in the build job (r5 N-1), tag re-check before upload, record `sha` = built `HEAD` (r4 B-1), tagged build and bundle on GitHub-hosted/ephemeral runner with asset manifests, Sentry job, upload-only job writing `release-versions.json` per attempt with `run_attempt`, no environment); `tools/release-promote/` and `npm run release:promote` (runs from the `master` tip, Node built-ins, own `wrangler` lockfile with `--ignore-scripts`, token only in the child process, strict parsing of the record and manifests in a temporary directory, one command syntax; preflight drift check with the history rule and the liveness rule "completed within 12 hours", `--accept-drift` over every refusal except a disabled drift workflow; candidate by `release.yml` run with run rules (also for `--run`) and code rules (record `sha` = tag commit, ancestor of `master`), 0% + override smoke against the manifest, promote, post-promote smoke with automatic revert, `--rehearsal` / `--cutover` on the `*-cutover` hosts, `--verify` with the same candidate rules, `--verify --records` as the records-only mode (no traffic change, targets at a single version at 100%, non-targets at a single version at 100%, the carry-forward receipt's versions, `--kind`; cut-over records and the replay of a voided receipt's own tag, run, targets and kind, taken from the receipt its notice names, oldest first, r7 SF-1, r8 Nits 1–2), order app → site → www, idempotent re-run with the owner re-deploy of a non-owner active deployment if Q14 holds (two-step fallback with a known `<previous>` of that Worker that still exists, stop with the `deploy_existing_tag` way out when none qualifies, no revert on that path, r5 N-3, r6 Nit 3, r7 Nit 4); `--reanchor <worker>` (owner only, one Worker, the preflight except the history refusal (disabled or stale drift workflow refused, `--accept-drift` not applicable, r8 Nit 6), the records-only receipt run with the carry-forward receipt's kind (r8 SF-B), refuses unless the active deployment is a single known version at 100%, prints the skipped history, typed confirmation or `INCOMPLETE`, writes only `WORKERS_DRIFT_REANCHOR`; Q17 decided 2026-12-10, r6 SF-A, r7 SF-2, Nits 6–7); rollback = older tag); `release-after-promote.yml` (one job: run and code rules, Cloudflare verification of all three Workers on every run, valid and carry-forward app receipts (carry-forward = newest valid app receipt, runs with a failing receipt skipped, r6 SF-B), one anchor definition with the anchor deployment included in the history (r6 Nit 1, r7 SF-2), recorded version as a single version at 100%, non-targets accepted only at the carry-forward receipt's version, history and known-versions rule for all three Workers since the anchors before writing (r5 SF-1, SF-2), public-host `index.html` check with bounded retry, `kind=rollback` marking inactive only a differing carry-forward app SHA (r8 SF-B), a fresh app receipt on every successful run with exactly one receipt notice and the state of all three Workers in its payload (plus `reanchored`, each entry copied whole, r6 SF-A, r7 Nit 7), informational site/www receipts without that notice, `task`, `log_url`); `release-followup.yml` (newest receipt run only, inputs from the app receipt payload, Sentry deploy, completion dispatch, QA close, IndexNow `workflow_call`, notify marker per (tag, kind) until a receipt of another tag or kind, r5 N-4; repeat-safe); `workers-drift.yml` (newest app receipt valid, newest receipt across both kinds valid, state only from the carry-forward receipt payload, history reaching back to and including the anchor (receipt, baseline in the baseline phase, or re-anchor), known versions from run records and verified receipts with the code rule (baseline versions only in the baseline phase), forged citations named with the voided run's tag, run, targets and kind, a distinct "re-anchored" failure while the entry anchors and while any `Workers Production – chipin-app` Deployment with `reanchored`, valid or not, is followed by fewer than four completed scheduled drift runs (r7 SF-3, r8 SF-A), a leftover-baseline failure on any release/rollback receipt Deployment (r7 Nit 2, r8 Nit 3), settings, baseline variable with deployment ids, Q14 author rule if it holds); a test that no workflow deploys to a prod Worker; follow-ups (r9, non-blocking): a test pinning scheduled drift runs 1–4 red, run 5 green, and dispatched runs red but not counted; the distinct drift message for `reanchored` names the Deployment id and its creator; `release-notify.mjs` texts; proof that the Vercel build of a tag has a different `index.html`; rehearsal on the `*-cutover` hosts, including an unchallenged fetch from a GitHub-hosted runner. | Owner steps 4–7, 9–10; Q14 verified and recorded (owner step 5); NB1, NS1–NS5, r3 B1, S1–S4, N1, N2, N4, N8, N9, r4 B-1, S-1–S-3, Nits 3–5, 7, 8, r5 SF-1, SF-2, N-1–N-5, r6 SF-A, SF-B, Nits 1–4, r7 SF-1–SF-3, Nits 1–7, r8 SF-A, SF-B, Nits 1–6 (sections 1, 6.2, 9); Q17 decided 2026-12-10 (re-anchor mode); PR G's receipt shape agreed; deep review |
| G   | `ChipIn-one/.github`: Workers receipts    | Engine, registry and tests change in `ChipIn-one/.github`, not only the workflow file. Today `automation/completion.mjs` takes one `productionEvidence` per repository: one `creator` string for `validateProductionReceipt`, and with `verifier: workflow-run` a single environment name, `task`, `workflow`, `branch` and `job` for `verifyWorkflowRunReceipt`. It gets per-environment evidence (no creator list, review r3 N5: a list that accepts `github-actions[bot]` outside the workflow-run verifier lets any branch workflow forge receipts): `Production – chipin-frontend` by `vercel[bot]` as today, and `Workers Production – chipin-app` by `github-actions[bot]` accepted only through `verifyWorkflowRunReceipt` (`path` `.github/workflows/release-after-promote.yml`, event `workflow_dispatch`, `master`, newest run, the registry `task` and `job`, exactly one receipt notice, `log_url` = run URL). The current receipt is the newest by `created_at` across both environments; it must be valid, with no fallback to an older one. That is the existing rule of the workflow-run resolver (`createLatestReceiptResolver`), but **not** of the creator resolver (`createReceiptResolver`) that serves the Vercel receipts today, which skips invalid receipts and takes any valid one that contains the commit: PR G replaces that scan with "newest across both, no skip" (review r4 Nit 6). New fail-closed case, accepted: a forged `Production – chipin-frontend` Deployment posted by `github-actions[bot]` from a branch workflow now stalls completion where today it is skipped; the drift check alerts on it (section 6.2). The frontend registry record names both. Both stay accepted until PR 6, because the fallback of section 9.3 brings `vercel[bot]` receipts back. Tests for both kinds, for the cross-kind newest rule (including a forged newer Vercel-environment Deployment), for forged payloads and for the S1 cases (site-only run, failed newer run, re-run). Merged before PR 5.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Receipt run shape of section 6.2 (NS4, r3 S1), settled before PR 4 starts; PR 4 merged; deep review                                                                                                                                                                                                                                                        |
| 5   | Cut-over                                  | Docs PR merged right before the cut-over session: `DEPLOYMENT.md` describes Workers as production, Vercel as the rollback path, the runbook of section 9 and the record table. The session itself is section 9.2. The removal of the `*-cutover` hosts moved to PR 5b (review r3 N3), so a Vercel release between this merge and the session still yields a tag T that carries them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | PR 4 rehearsal green; PR G merged; owner step 11                                                                                                                                                                                                                                                                                                           |
| 5b  | Remove the cut-over hosts                 | Merged after the cut-over session: removes the `*-cutover` hosts from the `prod` host class and its tests; takes effect from the next tag. Their Custom Domains are already removed (section 9.2 step 5).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Cut-over session done                                                                                                                                                                                                                                                                                                                                      |
| 6   | Remove Vercel (after the rollback window) | Delete `release-on-production.yml`, `forward-production-deployment.yml`, `redeploy-tagged-production.mjs`, `vercel-ignore-build.mjs`, `move-to-workspace.sh`, both `vercel.json` and their tests; Vercel rules out of `env.ts`, `telemetry.ts`, `vite.config.ts`, `sentry-sourcemaps.ts`, `version-resolver.mjs`, site `onVercel`; `seoGuard` and `theme-init.test.ts` read the `_headers` generator; `vercel-build` scripts, `@vercel/routing-utils`, `.prettierignore`; e2e Vercel pattern; docs and comments of section 2; privacy text (owner-approved). `@vercel/analytics` goes with #1216.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Owner confirms the window closed                                                                                                                                                                                                                                                                                                                           |

## 11. Owner steps

1. **Workers permissions in the zone account (done 2026-12-09):** the backend owner grants the owner a role
   with Workers Scripts edit on the account and, for Custom Domains, Workers Routes and DNS edit on
   `chipin.one` (or attaches the Custom Domains himself on request).
2. **Workers Paid plan** ($5/month, report section 3) on that account; agree with the backend owner
   who pays.
3. Read the account's `workers.dev` subdomain and give it to the PR 1 author (it is committed as a
   constant, section 3; **done 2026-12-10: `olegbalah`**); set `CLOUDFLARE_ACCOUNT_ID` as a repository variable.
4. **Bootstrap the seven Workers** once: a first `wrangler deploy` of a placeholder for each Worker
   of section 3, always with an explicit `--env` (the top level is non-prod, section 3), with
   `workers_dev` and `preview_urls` as in the table (repeated only when those settings change).
   Attach Custom Domains outside `wrangler.jsonc` (section 7). Check that
   `chipin-app.<sub>.workers.dev`, `chipin-site.<sub>.workers.dev` and
   `chipin-www.<sub>.workers.dev` serve nothing. Then set the repository variable
   `WORKERS_DRIFT_BASELINE` to the placeholder versions (section 6.2).
   **Done differently (owner decision 2026-12-12):** the three prod Workers were created in the dashboard
   as Hello World with `workers.dev` and Preview URLs off and no domains or routes, so no placeholder is
   deployed; the baseline is their current single-version deployment. Their only Worker-level settings in
   `wrangler.jsonc` (`workers_dev`, `preview_urls`) already match; a future Worker-level setting needs one
   `wrangler deploy --env production`.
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

   Cloudflare scopes Workers Scripts to the account, not to a Worker, so both CI tokens could
   deploy, delete or reconfigure a prod Worker; this is the residual risk of D7 (section 1, section
   13 Q5).

   **Verify before PR 4 (review r3 S3, Q14; no longer optional):** create the CI tokens as
   account-owned tokens and the promote token as the owner's user token. Then, on a non-prod Worker,
   upload and deploy one version with each token and read `wrangler versions view --json` and
   `wrangler deployments list --json` (author fields such as `author_email`). Also record (review r4
   S-2, Nit 7): the author shown for a **dashboard rollback** (by the owner, and if possible by the
   backend owner); whether `versions deploy <active version>@100` of the version already active
   creates a new deployment authored by the token that ran it (if not, whether the fallback
   `<version>@100 <previous>@0`, then `<version>@100` does, with `<previous>` a known version as
   defined in section 6.2, review r5 N-3, r6 Nit 3); and
   whether the release token and the
   dev token show **different** authors from each other. Record the result in Q14. If the owner's
   token and the CI tokens show different, stable authors that a CI token cannot set:
   `release-after-promote.yml` refuses a 100% deployment not authored by the owner's token (the
   promote tool re-deploys a non-owner active deployment first, section 6.2), and the drift check
   alerts on any prod deployment authored by a CI token. If, in addition, the release token is told
   apart from the dev token, the promote tool refuses a version not authored by the release token;
   if all account-owned tokens show the same author, that version rule is dropped and the deployment
   rule stays. That closes S3 and the promote half of B1 with a signal GitHub cannot forge. If not,
   the case stays in the residual risk of section 1 and Q5, word for word, and the owner decides on
   Q16.

6. **GitHub settings** (D7): repository private on Free; write access only for the owner; no
   environments; repository secrets of step 5 plus `SENTRY_AUTH_TOKEN` (scoped to
   `project:releases`) and the existing `CHIPIN_COMPLETION_DISPATCH_TOKEN` (now used by
   `release-followup.yml`); repository variables `CLOUDFLARE_ACCOUNT_ID`, `VITE_SENTRY_DSN`, feature
   flags; repository default workflow token permission read-only. Drift alert mail (review r3 N9):
   the owner himself makes the commit that last changes the `schedule` line of `workers-drift.yml`
   (GitHub mails a scheduled-run failure only to that user), and checks that his GitHub
   notification settings send Actions failure mails for scheduled runs; then he confirms one alert
   mail arrived (for example from a run against a deliberately wrong baseline).
7. **Local promote setup** (review r2 NS2): a clean checkout of the `master` tip (never of the tag),
   `npm ci --ignore-scripts` inside `tools/release-promote/` only (no monorepo `npm ci`), `gh`
   signed in as the owner, and the owner's Cloudflare token in the keychain or password manager; the
   tool reads it at start and passes it only to `wrangler`. No Sentry token is needed locally.
8. **Ask the backend owner** in one message (#1217): add `https://app-preview.chipin.one` to staging
   `OAUTH_ALLOWED_REDIRECT_ORIGINS` and `CORS_ALLOWED_ORIGINS` (already agreed), plus the
   confirmations of section 12 and, if wanted, the optional `app-qa.chipin.one`.
9. **Zone settings review with the backend owner** (they are his and now apply to the new hosts):
   Email Obfuscation, Rocket Loader, Bot Fight Mode, Web Analytics automatic setup, cache rules and
   WAF rules, and **Always Use HTTPS = on** (SSL/TLS → Edge Certificates; plain `http://` on the
   frontend hosts answers with a redirect to `https://`). Settings that rewrite HTML or block API calls are turned off for the frontend hosts;
   the smoke compares HTML bodies (section 6.2). `release-after-promote.yml` fetches the public
   hosts from GitHub-hosted runners, a client class the owner's smokes never use: Bot Fight Mode
   (zone-wide on Free) and WAF or rate rules must not challenge them; the PR 4 rehearsal proves it
   on the `*-cutover` hosts (review r5 N-2).
10. Before PR 4: confirm the production Sentry project and token scope.
11. Before the rehearsal: attach the temporary Custom Domains `app-cutover`, `site-cutover` and
    `www-cutover.chipin.one` (section 9.1). Record the DNS rollback values and run the cut-over
    session (section 9), which ends with removing the temporary domains.
12. After PR 3: turn off Vercel Previews of non-`master` branches (keeps the Vercel daily limit free
    during the dual run). After PR 6: disconnect both Vercel projects, delete `VERCEL_TOKEN`,
    `VERCEL_AUTOMATION_BYPASS_SECRET` and the Vercel variables.
13. Remove the pilot (report section 8), including the pilot origin on staging, once PR 2 is live.
14. Approve the privacy text change (hosting and analytics processors).
15. **Break-glass agreement** (review r2 NS5) with the backend owner before the cut-over: when the
    owner is unreachable and a release is broken, he may roll back in the Cloudflare dashboard
    (section 6.2, "Owner unavailable") and tells the owner; the owner writes the records afterwards.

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
   How does `CF-Connecting-IP` arrive on a same-zone subrequest from a Worker? Does the API read
   `X-Forwarded-Proto` (or other `X-Forwarded-*`) to build URLs? The proxy strips every
   client-supplied forwarding and client-IP header and sets `X-Forwarded-For` from
   `CF-Connecting-IP`, `X-Forwarded-Host` and `X-Forwarded-Proto: https` (section 3).
   The rehearsal (section 9.1) can show what the prod API sees only through the backend owner's
   logs; we ask him to read them during the rehearsal.
4. **`Origin` use (Q3).** Is `Origin` used only for CORS/CSRF decisions, never to build redirects,
   links or emails? The preview Worker rewrites a same-origin `Origin` to
   `https://app-preview.chipin.one` (section 5.3).
5. **Optional (Q8).** A second staging allowlist entry `https://app-qa.chipin.one`, only if PR-level
   manual QA with Google sign-in turns out to be frequent.

## 13. Risks and decisions

Decisions after the deep review r1, the owner decision D7 (2026-12-09) and the re-reviews r2 to r8.
Q11: re-review r9 done, approved. Q12–Q16 are open questions for the owner (Q17 is decided); Q14
must be answered before PR 4.

| #   | Item                                                                                                                                                       | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1  | Resolved 2026-12-09: the owner has Workers permissions in the zone account (chipin.one).                                                                   | No longer blocks; PR 2 deploys and Custom Domains can proceed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Q2  | The org completion sweep (`ChipIn-one/.github` `frontend-production-completion.yml`) re-reads the Vercel Production receipt written by `vercel[bot]`.      | Confirmed hard dependency: PR G of section 10 changes the `ChipIn-one/.github` engine (one `productionEvidence` per repository today: one creator, and for the workflow-run verifier one environment), the registry and the tests, so that `Workers Production – chipin-app` receipts written by `release-after-promote.yml` with `GITHUB_TOKEN` are accepted through `verifyWorkflowRunReceipt`, next to `vercel[bot]` receipts until PR 6. The `frontend-production-deployed` dispatch moves to `release-followup.yml`, which runs after the receipt run so it cannot invalidate it (r3 S1). The receipt run follows the facts of `verifyWorkflowRunReceipt` listed in section 6.2; the current receipt is the newest across the Vercel and Workers environments, with no fallback (r3 N5); for the Vercel half this replaces today's creator resolver scan ("any valid receipt that contains the commit"), so a forged `Production – chipin-frontend` Deployment now stalls completion instead of being skipped, and the drift check alerts on it (r4 Nit 6). Merged before PR 5; without it no frontend Issue auto-completes after the cut-over.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Q3  | The preview Worker's `Origin` rewrite (5.3) relaxes staging CORS for same-origin requests from version preview hosts.                                      | Accepted with the conditions of section 5.3 (exact match, `Sec-Fetch-Site`, `preview` class only, tests, backend confirmation 4 of section 12). The larger risk is PR code on a `chipin.one` host (section 5.3 threat).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Q4  | Static assets under a 0% version with the override header.                                                                                                 | Prove in the rehearsal on the `*-cutover` hosts: the override header on every request, asset bodies compared with the run's asset manifest. Every promote (owner tool) also runs the post-promote smoke with automatic `versions deploy <previous>@100` (section 6.2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Q5  | Account-wide Workers tokens: in the private repository (D7) the CI tokens are repository secrets and could deploy the prod Workers.                        | Accepted as the residual risk of D7 (account-wide Scripts Edit is the minimum scope; a second account is impossible while `app-dev` / `app-preview` are Custom Domains on the zone). The CI tokens can deploy, delete and reconfigure prod Workers, and any branch workflow (any agent session with the owner's `gh`) can read them; the workflow test guards only `master`. Limits: only the owner promotes, locally, with a token outside GitHub, identifying the candidate by the `release.yml` run; B1 rules (5.1); D6 runners; per-purpose token names, 90-day expiry, no Zone/DNS (owner step 5); preflight and scheduled drift check over the full deployment history and the `workers_dev` / `preview_urls` settings (6.2). Detection, not prevention. Not covered unless Q14 holds (r3 S3): a CI-token holder can deploy any version recorded by a qualifying `release.yml` run of a `master` commit (an older release with a known bug, a release whose smoke failed, the rehearsal build) and dispatch `release-after-promote.yml`; receipts are written, the QA Issue closes, completion fires and the drift check stays silent. Builds of code off `master` are never receipted by the promote tool or `release-after-promote.yml` (B1 rules, r4 B-1) and are reported by the drift check, also after a revert, because the receipt run checks the history since the previous receipt before it moves the anchor (r5 SF-1), unless the owner re-anchors past them with `--reanchor` (r6 SF-A, Q17), which the drift check reports until four scheduled drift runs have completed after the receipt that records it (r7 SF-3, r8 SF-A; a well-shaped direct edit of the variable looks like an ordinary re-anchor, and the same actor can delete the receipt Deployment, so against that actor the mail is best-effort); a CI-token holder can still upload and deploy one outside `release.yml` (r4 Nit 2). |
| Q6  | Tag before promote: a failed smoke leaves a tag and Release without a production deployment.                                                               | Tag-first (review r2 N-d): the engine tags before the build, as today and as section 4 requires (`production` needs a release tag). No plan-tag branch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Q7  | Cloudflare keeps a limited number of versions per Worker; old PR previews may disappear. PR aliases outlive closed PRs and keep a public build on staging. | Accepted for previews (rerun `workers-preview.yml` for the PR); stale aliases accepted, they only reach staging. For prod: `release.yml` `mode=deploy_existing_tag` rebuilds and uploads a tag past retention, then the owner promotes it (6.2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Q8  | One `app-preview` host for PR QA and release QA.                                                                                                           | Keep one host with the lock of section 5.3 (`concurrency`, `force`, end-of-round re-check). Optional `app-qa.chipin.one` asked in the same #1217 message (section 12).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Q9  | Dual run doubles builds (Vercel and Workers) and keeps the Vercel daily limit in play.                                                                     | Accepted; owner step 12 after PR 3.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Q10 | Rollback window length and who pays the Workers plan.                                                                                                      | 14 days, provided at least one normal Workers release happens inside it and Vercel Production stays on the cut-over tag (9.3). Cost is low (Workers Paid $5/month; static-asset requests are free). Who pays: owner's call with the backend owner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Q11 | Deep review of this spec before any implementation PR (issue acceptance).                                                                                  | Review r1 done (changes requested); re-review r2 done (NB1, NS1–NS7, N-a–N-l); re-review r3 done (B1, S1–S4, N1–N9); re-review r4 of the r3 changes done (B-1, S-1–S-3, Nits 1–9, resolved); re-review r5 of the r4 changes done (SF-1, SF-2, N-1–N-5, resolved); re-review r6 of the r5 changes done (SF-A, SF-B, Nits 1–4, resolved; the re-anchor needs Q17); re-review r7 of the r6 changes done (SF-1–SF-3, Nits 1–7, resolved); re-review r8 of the r7 changes done (SF-A, SF-B, Nits 1–6, resolved in this revision); re-review r9 done, approved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| R1  | Release QA certifies the Workers **preview** build of a SHA (`VITE_CHIPIN_ENV=dev`), never the prod artifact.                                              | Accepted, permanently (not only PR 3 to cut-over): the prod artifact is tested only by the override smoke and the post-promote smoke against the run's asset manifest (section 6.2). Until the cut-over the Vercel post-promote check also stays.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| R2  | No prod sign-in or `POST` before the cut-over (the rehearsal host is not in the prod `Origin` allowlist).                                                  | Accepted; first prod sign-in checked live in 9.2 step 3; 14-day window kept.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Q12 | Drift alert channel outside GitHub.                                                                                                                        | Open, owner: is the failed-run mail from GitHub enough, or add a mail through a transactional mail API (one more secret, readable by branch workflows too)? Proposal: GitHub mail plus the promote preflight check of the drift workflow (section 6.2). GitHub sends that mail only to the user who last changed the cron line, if his notification settings allow it (owner step 6, r3 N9).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Q13 | Break-glass rollback by the backend owner (section 6.2, owner step 15).                                                                                    | Open, owner: agree it with the backend owner before the cut-over; otherwise recovery waits for the owner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Q14 | Cloudflare `author_email` as a signal that GitHub cannot forge (owner step 5).                                                                             | **Verify before PR 4** (r3 S3; no longer optional): owner step 5 tests whether account-owned CI tokens and the owner's user token show different authors on versions and deployments. If yes: `release-after-promote.yml` refuses a 100% deployment not authored by the owner's token (the promote tool first re-deploys, with the owner's token, a version made active by a dashboard rollback or another author, r4 S-2; two-step fallback if a same-version deploy creates no deployment, r5 N-3), and the drift check alerts on any CI-token deployment; this closes S3 and the promote half of B1. The promote tool's rule "version authored by the release token" applies only if the release and dev tokens also show different authors; otherwise it is dropped and the deployment rule stays (r4 Nit 7). The test also records the author of a dashboard rollback. If no, or if the field turns out to be settable or unstable: the S3 case is written into the residual risk of section 1 and Q5 as it stands there now, and the owner decides Q16.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Q15 | Dependabot PR previews (section 5.1).                                                                                                                      | Open, PR 2: verify whether a `workflow_run` chained from a Dependabot run gets no secrets; if so, Dependabot PRs get previews only by maintainer dispatch and `e2e-sw` refuses them at once.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Q16 | Owner-side signature if Q14 shows no usable author signal (r3 S3, optional).                                                                               | Open, owner: the promote tool signs `{worker, version_id, run_id}` with a key that never enters GitHub; `release-after-promote.yml` and the drift check verify it against a public key committed on `master`, and the signature travels in the receipt payload. It closes S3 without Q14, at the cost of one more key on the owner's machine. Decide before PR 4 only if Q14 fails.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Q17 | Owner override of the drift history after an incident (r6 SF-A).                                                                                           | Decided 2026-12-10 (owner): approved, keep `--reanchor` (`npm run release:promote -- <tag> --reanchor <worker>`, section 6.2) as the recovery path after an unknown deployment. Since r5 SF-1 such a deployment keeps every receipt run, the preflight and the drift check red until a receipt moves the anchor, which it cannot; `--accept-drift` covers only the local preflight. The mode re-anchors one Worker, only while it is at a single known version at 100% (r7 SF-2, r8 Nit 4), after printing the skipped history and a typed confirmation; it writes a separate variable `WORKERS_DRIFT_REANCHOR`, adds no known version, makes the drift check fail distinctly until four scheduled drift runs have completed after the next receipt, and that receipt copies the skip into `reanchored` (r7 SF-3, r8 SF-A). Cost: it turns off detection for the skipped deployments, and anyone acting with the owner's `gh` (or an org owner) could set the variable directly; agents are forbidden to. The drift check reports any re-anchor, but a well-shaped hand edit looks like the owner's own; only the owner can tell, from a re-anchor mail he did not cause; and an actor able to edit the variable can also delete the receipt Deployment, so against that actor the mail is best-effort (r8 SF-A).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
