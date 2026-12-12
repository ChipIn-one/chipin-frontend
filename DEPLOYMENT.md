# Deployment API routing

The browser uses only the same-origin `/api/*` path for ChipIn backend traffic.
Vercel owns the deployment-to-backend mapping:

| Frontend host        | Runtime environment | `/api/*` backend               |
| -------------------- | ------------------- | ------------------------------ |
| `app.chipin.one`     | production          | `https://api.chipin.one/*`     |
| `app-dev.chipin.one` | development         | `https://api-dev.chipin.one/*` |
| `*.vercel.app`       | development         | `https://api-dev.chipin.one/*` |

All Vercel-generated domains are development surfaces, including the default
production `.vercel.app` domain. A production build opened through a
`.vercel.app` hostname is therefore treated as development at runtime so its
same-origin API traffic cannot reach production data. Only `app.chipin.one`
maps to the production API. The site hosts (`chipin.one`, `dev.chipin.one`, see
[Domains](#domains-and-rollback)) get no `/api/*` rule from the app project.

Vercel builds still require an explicit `VITE_CHIPIN_ENV` configuration: the
build-time guard in `apps/app/vite.config.ts` fails a Vercel production build
without it (and a preview build unless it is `dev`), as defined by #180. At
runtime an invalid value, an unknown host, or a `.vercel.app` host without the
variable fails closed. The app hostnames (`app.chipin.one`,
`app-dev.chipin.one`) resolve from `ENV_URLS` in
`apps/app/src/constants/env.ts` when the variable is absent (a build
without it served on those hosts; Vercel builds always set it, 04-2g). Custom `*.dev.chipin.one` branch domains are intentionally not
part of the deployment contract.

Sentry runtime reporting reads `VITE_SENTRY_DSN` from the deployment
environment. Configure it independently for the Vercel environments that should
send events. When the variable is absent or empty, runtime Sentry reporting is
disabled even if the build would otherwise enable telemetry. Vercel Git
integration builds use the normal Vercel environment configuration; only a
tagged production build (the automatic redeploy after the release tag) creates
the Sentry release and uploads source maps (see Build toolchain below).

`VITE_FEATURE_OFFLINE_WRITES` turns on offline expense writes through the
outbox (spec 03 §2.7) only when it is exactly `true`; it is unset (off) in every
environment until PR 03-17 enables it. Since 03-15b the outbox is persisted in
IndexedDB (`chipin:outbox:<userId>`, `chipin:outbox-failed:<userId>`). Since
03-15c1 every read-modify-write of the keys runs under a Web Lock
(`chipin-outbox-write:<userId>`), so concurrent appends from two tabs no longer
lose an op. Since 03-15c2 only the tab holding the drain lock
(`chipin-outbox-drain:<userId>`) sends the queue; the other open tabs append and
ping it over `BroadcastChannel('chipin-outbox:<userId>')`, so two tabs no longer
both drain. Offline writing also needs `BroadcastChannel`. Keep the flag unset
in every deploy, previews included, until 03-17 enables it (03-16a/03-16b come
first). Off, the outbox modules are loaded but inert: nothing of the outbox is
started, read or written, and no lock, channel or page listener is created
(only `clearUserData` deletes its keys, as before).

The blocking "App update required" screen (spec 04 §2.11 item 4) has no build
flag: the backend `MIN_CLIENT_VERSION` drives it (KB API-002, API-004,
API-006). Every request sends `X-Client-Version`; a 426 `CLIENT.OUTDATED` or an
`X-Min-Client-Version` above the build closes the outbox gate with the reason
`outdated` (the outbox is kept and sent by the updated version) and shows the
screen, whose button activates a waiting service worker or says the update is
not published yet. With `MIN_CLIENT_VERSION` unset nothing changes; only the
update policy (toast, forced update after 24 h at a safe point) is active.

Owner step before setting `MIN_CLIENT_VERSION` on the backend, and after every
production deploy while it is set: open the production app, Settings, "App
version", and confirm it is a real release `x.y.z`, not `0.0.0-dev-…` (the
fallback of `scripts/version-resolver.mjs` when the release tag lookup fails). A
`0.0.0` build is below any minimum and is blocked; redeploy it at once.

There is no unconditional external API rewrite. Unknown hosts therefore cannot
fall back to production.

For local development, Vite proxies `/api/*` to
`https://api-dev.chipin.one/*` and strips the local `/api` prefix before
forwarding the request.

All Vercel `/api/*` responses are marked `no-store` for both browser and CDN
caches. Keep these rules in sync with the auth transport decision in #151 and
the token lifecycle work in #163.

## Vercel delivery from `master`

Vercel is delivery only; the repository has no deploy workflow and no Deploy
Hook or Vercel token secrets
([#497](https://github.com/ChipIn-one/chipin-frontend/issues/497)).

| GitHub event             | Required gate             | Vercel                                                                                                     |
| ------------------------ | ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Pull request to `master` | `frontend-ci`             | none since #1215 (`git.deploymentEnabled`); the PR build is a Workers preview                              |
| Merge (push) to `master` | `frontend-ci` on the push | Git integration Preview build of the exact `master` commit (dev env vars); `app-dev.chipin.one` follows it |
| Release                  | none in GitHub            | the owner runs **Promote to Production** on a chosen `master` deployment                                   |

- `master` builds are Preview deployments: the Vercel Production Branch stays
  `main` (Vercel rejects a non-existent branch), and `apps/app/vercel.json` disables Git
  deployments for `main`, so no push creates a production build.
  `app-dev.chipin.one` is attached to `master` and serves the Preview build with
  development environment variables.
- Production is always an exact `master` commit that was already built and
  served on `app-dev.chipin.one`. The owner opens that commit's deployment and runs
  **Promote to Production**; Vercel rebuilds the same commit with production
  environment variables and assigns `app.chipin.one`. Nothing in GitHub triggers it.
- Vercel records that production deployment as a GitHub Deployment,
  environment `Production`, creator `vercel[bot]`, with the commit SHA and a
  `success` status, written at Promote. Preview builds of `master` create only
  GitHub Deployments `Preview`. Since the second Vercel project `chipin-site` is
  connected (#797) the app's environments are `Production – chipin-frontend` and
  `Preview – chipin-frontend`; automation accepts both forms and never the
  site's ([release QA: Two projects](docs/engineering/release-qa.md#two-projects), #801). Verified at cutover step 7 of #497: Promote
  created Deployment `Production` 7254813070 by `vercel[bot]` on `e6d2f2e`
  (2026-10-22T14:24:47Z). That record is the production evidence for Issue
  completion (strategy `deployment-receipt`).
- After the release tag, `release-on-production.yml` (job `redeploy`,
  `scripts/redeploy-tagged-production.mjs`) redeploys the promoted deployment
  to Production once more, so the second build finds the tag on its commit and
  carries the in-app version and the Sentry release. It needs the repository
  secret `VERCEL_TOKEN` and the repository variables `VERCEL_TEAM_ID` and
  `VERCEL_PROJECT_ID`. If Production has moved to another deployment since the
  Promote (a newer Promote or a rollback), the redeploy is skipped with a
  warning and that tag stays without an in-app version until it is promoted
  again. If the job fails, redeploy by hand: Vercel → the Production deployment
  → **Redeploy**.
- A promoted untagged commit gets a tag only if its `.github/workflows/` equals
  the `master` tip: GitHub does not let `GITHUB_TOKEN` create a tag on a commit
  whose workflow files differ from the default branch (#838). If
  `.github/workflows/` of the chosen build differs from the `master` tip, the
  guard job fails with "its .github/workflows differs from the master tip" and
  release and redeploy are skipped; the untagged Production deployment stays
  live. Promote the `master` tip build instead (after a release QA round on it
  if needed, [release QA](docs/engineering/release-qa.md#owner-read-the-result-and-release)).
  A GitHub App token with the `workflows` permission would lift this limit
  (#838 option B); it is not built. The check runs only for builds that
  contain it (a `deployment_status` run uses the workflow file of the promoted
  commit): an older build still fails at the engine's tag step with a 403.
- The repository has no completion caller. The ChipIn-one/.github org sweep
  (`frontend-production-completion.yml`) runs `deployment-receipt` for the
  frontend (registry `capabilities.completion: automatic` since
  ChipIn-one/.github#217): PR merged into `master` → Issue `Awaiting release`
  → owner Promote → `forward-production-deployment.yml` sends the sweep a
  `repository_dispatch` (#559) and the Issue closes within minutes. If that
  dispatch is missing or fails, the next sweep run on a `.github` push or its
  GitHub-throttled schedule (observed every ~5–6 hours) closes it. FE Issues
  are never closed by hand; GitHub auto-close is off.
- `apps/app/vercel.json` and `apps/site/vercel.json` let Vercel deploy only `master`
  (`git.deploymentEnabled`: `"**": false`, `"master": true`; chipin-frontend#1215 owner step 12,
  after PR 3 moved PR builds to Workers previews). This keeps Git deployments off for the retired
  `dev` and `main` branches and for every PR branch. `dev` was deleted on 2026-10-22 (the owner cancelled the
  rollback window); `main` stays only as the Vercel Production Branch
  placeholder and receives no pushes. The Vercel Deploy Hooks and their
  secrets were removed.
- Preview access (QA of #497, 2026-10-27): the Preview deployment of `master`
  `39ee2dc` (Deployment 7310123775,
  `chipin-frontend-crscznela-sylliks-projects.vercel.app`), `dev.chipin.one` and
  `chipin.one` all answer an unauthenticated request with HTTP 200 and the
  ChipIn landing page, so Vercel Deployment Protection puts no login wall in
  front of QA on a selected Preview URL.

### Vercel configuration

The Vercel project remains connected to `ChipIn-one/chipin-frontend`.

- The Production Branch stays `main` with Git deployments disabled for it, so
  every `master` commit is a Preview build and production changes only through
  Promote.
- `app-dev.chipin.one` is attached to `master`.
- Preview (every `master` build) uses `VITE_CHIPIN_ENV=dev`.
- Production (the rebuild created by Promote to Production) uses
  `VITE_CHIPIN_ENV=prod`.
- Existing Sentry/runtime variables remain scoped to the environments where they
  are required.
- The site project `chipin-site` (`apps/site`, spec 04 §4.4) needs
  `PUBLIC_APP_ORIGIN`, the app origin of its buttons and invite landing:
  Preview `https://app-dev.chipin.one`, Production `https://app.chipin.one`. A
  Vercel build of the site fails while it is unset or not a bare `https` origin,
  so set both before the first site build that needs it (04-3c) and before
  Promote.

No paid custom Vercel environment is required.

### Preview builds only for changed projects (#1114)

Since #1215 (owner step 12) Vercel builds only `master` (`git.deploymentEnabled`), so of the rules
below only the `master` one applies on Vercel; the branch, Dependabot and marker rules stay until
the Vercel projects go (PR 6).

The Hobby plan allows 100 deployments a day, so each Vercel project builds a
Preview only when the commit can change what it serves. `apps/app/vercel.json`
and `apps/site/vercel.json` set `ignoreCommand` to
`node ../../scripts/vercel-ignore-build.mjs <app|site>` (Vercel's Ignored
Build Step: it runs in the Root Directory before the install, exit 0 skips,
exit 1 builds; the build log shows one `vercel-ignore-build` line with the
decision and its reason).

- Production deployments (Promote, the tagged redeploy) and every `master`
  commit always build, so release QA, Promote, `release-on-production` and
  IndexNow see the same builds as before.
- Other branches compare the commit with `VERCEL_GIT_PREVIOUS_SHA` (the last
  successful deployment of that project on the branch), or on the branch's
  first deployment with the merge base with `master`. The app builds when
  `apps/app/**`, `packages/**`, the root `package.json`, `package-lock.json`,
  `tsconfig.base.json`, `scripts/version-resolver.mjs`, the script itself or
  a file named in the `e2e-sw.yml` `pull_request.paths` filter changed; the
  site on the same rule for `apps/site/**` (its Markdown content included),
  plus `apps/app/public/favicon.ico`,
  `apps/app/public/apple-touch-icon-180x180.png` and
  `apps/app/public/pwa-512x512.png`, which the site build copies. Tests and docs inside them do not count:
  `*.test.*`, `*.spec.*`, `__tests__/`, `apps/app/e2e/**`,
  `apps/app/contract-tests/**`, `apps/site/test/**`, `playwright*.config.*`,
  `vitest*.config.*`, `README.md`, `AGENTS.md`, `CLAUDE.md`, except under
  `apps/*/public/**` and `apps/site/src/content/**`, which ship as they are.
  `docs/**`, `.github/**` and other `scripts/**` build nothing.
- Dependabot branches that change only the package manifests build a project
  only when the lockfile changed a package in its runtime dependency tree (its
  workspace's dependencies and build tools, test tools left out, followed
  through dependencies and peer dependencies, `@chipin/*` packages included).
- Undecidable cases build: no previous deployment and no merge base, a commit
  missing from Vercel's shallow clone after a short fetch, a git error, an
  unreadable lockfile, or a redeploy of the commit that is already deployed.
- To force a Preview, push a commit whose message contains `[vercel build]`
  (both projects) or `[vercel build app]` / `[vercel build site]`; an empty
  commit works: `git commit --allow-empty -m "chore: build preview [vercel build app]"`.
  The marker is read in the commits after the base above (the last successful
  deployment of the project on the branch, or the merge base with `master` on
  its first deployment), without those already on `master` when the clone knows
  `master`. Vercel's clone is shallow and may not reach far back, so put the
  marker in the latest commit of the push.
- A change of a Vercel environment variable no longer rebuilds a branch on the
  next unrelated push: push a `[vercel build]` commit, or redeploy in Vercel
  the branch's last built deployment (its commit equals
  `VERCEL_GIT_PREVIOUS_SHA`, which builds; a redeploy of a skipped commit is
  decided again and may skip).
- Vercel lists a skipped deployment as canceled by the Ignored Build Step.
  `e2e-sw.yml` first decides with the same rule whether the pull request as a
  whole builds an app Preview and ends without tests when it does not; for a
  pull request whose head was skipped it tests the Preview of the latest
  earlier commit of the pull request whose diff to the head has no app input
  ([e2e tests](docs/e2e-tests.md#service-worker-suite)).

### Build toolchain (#575)

- Node: `package.json` declares `engines.node: "24.x"`, matching the Vercel
  project Node.js Version setting `24.x`. Vercel selects the latest 24.x; CI
  workflows pin an exact 24.x patch for reproducibility. Change the major in
  `package.json`, the Vercel setting and the workflows together.
- npm install scripts: `allowScripts` in `package.json` is the reviewed policy.
  Allowed: `@sentry/cli` (fetches the `sentry-cli` binary used for source-map
  upload).
  Denied: `sharp` (prebuilt `@img/sharp-*` binaries cover supported platforms;
  the script only builds from source) and `fsevents` (macOS-only, ships a
  prebuilt binary). Review any new entry from
  `npm approve-scripts --allow-scripts-pending` before adding it.
- The npm warning `Unknown env config "cache-dir"` comes from the Vercel build
  image environment, not from this repository (no `.npmrc`, `apps/app/vercel.json` or
  project environment variable sets it). It is harmless and cannot be changed
  here.
- Sentry: the Rolldown runtime chunk (`assets/rolldown-runtime-*.js`) has no
  source map, so it is excluded from the Sentry upload via `sourcemaps.ignore`.
  Source maps stay `hidden` and are deleted from `dist` after upload.
- The Sentry release and source maps are created only by a tagged Vercel
  production build (`VERCEL_ENV=production` with a version tag on the commit:
  the automatic redeploy after the release tag). The Promote build is untagged
  and uploads nothing; preview, local and CI builds skip the upload and emit no
  source maps (`apps/app/scripts/sentry-sourcemaps.ts`).

### Rollback

Production rollback is a Vercel action independent of git: Instant Rollback, or
Promote of the previous production deployment.
Before rolling back past 04-5a, read [Domains and rollback](#domains-and-rollback).

## Workers previews

Cloudflare Workers previews and the `-dev` deploy run next to Vercel during the
move ([#1215](https://github.com/ChipIn-one/chipin-frontend/issues/1215), spec
[workers-release-flow.md](docs/architecture/workers-release-flow.md) §4, §5,
§6.1). Vercel delivery above is unchanged; production stays on Vercel until the
cut-over.

Two workflows, so the Cloudflare token never meets pull request code:

1. `workers-preview.yml` (no secret, `contents: read`) runs on pull requests to
   `master`, `master` pushes and the maintainer dispatch. Job `scope` runs
   `scripts/deploy-scope.mjs`; job `build` runs `npm ci`, builds each app in
   scope with `VITE_CHIPIN_ENV=dev`, `CHIPIN_DEPLOY_TARGET=preview` and the site
   `PUBLIC_APP_ORIGIN=https://app-dev.chipin.one`, bundles each Worker with the
   commit's own `wrangler.jsonc` (`wrangler deploy --dry-run --outdir`, which
   deploys nothing; the step fails if it ever writes a `wrangler*.json`) and
   uploads the artifact `workers-preview-<sha>`: per app `dist/`, `worker/`
   (the bundle) and `asset-manifest.json` (asset path → SHA-256), plus
   `meta.json` (`sha`, `pr`, `scope`). A `master` push also builds
   `workers-development-<sha>` (`CHIPIN_DEPLOY_TARGET=development`, both apps).
   A newer push to a pull request cancels its running build
   (`cancel-in-progress`), so a superseded PR commit gets no version and no
   Deployment. This is a declared deviation from spec §5.1 ("every commit
   gets its version and its Deployment"), which still holds for `master`
   pushes and dispatches; it saves runner time on bursts of pushes.
2. `workers-preview-deploy.yml` runs on `workflow_run` of (1), always from
   `master`, with the repository secret `CLOUDFLARE_API_TOKEN_DEV` and the
   variable `CLOUDFLARE_ACCOUNT_ID`:
   - The SHA and PR come from the event (`head_sha`; the PR from
     `pull_requests` or the single open PR of that head in this repository; two
     open PRs with one head are refused). `meta.json` is only a cross-check.
     When the PR's head has moved on since the build (or the PR closed), the
     run skips with a notice and stays green: the newer commit's run uploads.
     A run of another workflow file named `Workers preview` also skips with a
     notice.
   - The artifact is checked by `scripts/workers-artifact.mjs` before anything
     reaches `wrangler`: only `meta.json` and `app/`/`site/` with `dist`,
     `worker` (modules and Wrangler's README; `worker.js` required) and
     `asset-manifest.json`, which must match `dist`. One walk over the whole
     artifact refuses a symlink at any depth (a symlinked `dist` or `worker`
     directory included), a special file, a `wrangler*.json*`/`wrangler*.toml`,
     a `.wrangler/`, a source map (`*.map`) and a name outside printable ASCII.
     `apps/app/public/.assetsignore` and `apps/site/public/.assetsignore`
     (`*.map`) keep source maps out of any Workers asset upload as well.
   - `wrangler` 4.165.0 is installed from the committed lockfile
     `tools/wrangler/package-lock.json` with `npm ci --ignore-scripts` (in the
     build too), so its whole dependency tree is pinned next to the token; no
     `npm install -g`, no `npx wrangler`, no `cloudflare/wrangler-action`.
   - `wrangler.jsonc` comes from a sparse checkout of `master` (a PR's change
     to it takes effect after merge; its Worker code is in its bundle) and is
     refused with a `build` key. Each app is uploaded with
     `wrangler versions upload <bundle> --env preview --no-bundle --tag <sha12> --message "PR #<n> <sha>"`
     (`master <sha>` on `master`); version id and preview URL come from
     Wrangler's output file.
   - Our GitHub Deployment `Workers Preview – chipin-app` /
     `Workers Preview – chipin-site` (transient, not production, payload
     `{worker, version_id, alias_url, source}`, `source` = `pr`, `master` or
     `dispatch`) gets `success` with the immutable URL
     `https://<version8>-chipin-<app>-preview.olegbalah.workers.dev` (the
     account's `workers.dev` subdomain; the scripts accept no other), or
     `failure`.
   - Upload and Deployment run outside any `concurrency` group. The traffic
     steps run in a group per target, never cancelled in progress: the alias
     `pr-<n>` / `master` (a second upload of the same bundle with
     `--preview-alias`, group `workers-preview-<alias>`) and, for a
     same-repository push to `master` only, `wrangler versions deploy <version>@100 --env dev`
     to `chipin-app-dev` and `chipin-site-dev` (group `workers-dev`); that
     push's SHA must also be on `master` (compare API), since `head_branch`
     alone is not proof. A traffic step is skipped with a notice when the SHA
     already live there is this one or a descendant (compare API). For an
     alias, the live SHA is the newest version marked for it in
     `wrangler versions list` (a bounded window); when none is listed, the
     newest other upload for that alias from our Deployments is only reported
     and the move goes ahead (that upload's own move may have been cancelled as
     a pending job). A compare answering 404 or 422 (a live SHA unknown to
     the repository) counts as "not a descendant" with a warning, so one manual
     deploy cannot block every later move.

Every `wrangler` call in `.github/workflows` names `--env dev` or
`--env preview`; `--env production` is allowed only with `versions upload` in
the upload job of `release.yml` (`scripts/workers-workflows.test.mjs`). No
workflow job restores or saves a cache.

- **Scope** (`scripts/deploy-scope.mjs`, from `vercel-ignore-build.mjs`, which
  stays for Vercel): the same app and site inputs, test and docs exclusions and
  Dependabot runtime-tree rule as
  [Preview builds only for changed projects](#preview-builds-only-for-changed-projects-1114),
  plus the Workers build files (`deploy-scope.mjs`, `workers-artifact.mjs`,
  `workers-preview.yml`), compared from the merge base of the PR base SHA to
  its head. `master` pushes and dispatches build both. Force with
  `[preview build]`, `[preview build app]` or `[preview build site]` in the
  head commit message. Undecidable cases build. Docs and Markdown outside the
  shipped trees do not start the workflow on a pull request.
- **Runners** (D6): a same-repository pull request build may run on the
  self-hosted runner when the repository variable `CHIPIN_PREVIEW_RUNS_ON`
  holds a JSON `runs-on` value (for example `["self-hosted","chipin-box"]`);
  the `master` build, dispatched builds and anything from a fork always run
  GitHub-hosted, and the token jobs always do. The `scope` job does not even
  check out a fork's code.
  **Owner note:** a `pull_request` run uses the workflow file of the pull
  request itself, so a fork can delete these rules and name the runner's
  labels. The token is safe (the deploy job runs from `master`), the
  persistent runner is not. Register the runner and set
  `CHIPIN_PREVIEW_RUNS_ON` only after the repository is private (D7), with
  Settings → Actions → "Require approval for all outside collaborators" (fork
  pull request workflows) and the runner limited to this repository (a runner
  group or a repository-level runner); never while the repository is public.
- **Fork and Dependabot pull requests** get no upload (a notice in the run);
  Dependabot means a run by `dependabot[bot]`, a `dependabot/` branch (even
  when a person pushed to it) or a pull request opened by `dependabot[bot]`.
  After reading the diff, the owner dispatches `workers-preview.yml` on
  `master` with `pr` and the full head `sha`; the run name
  `preview-dispatch pr-<pr> <sha>` carries both to the deploy run, which
  requires event `workflow_dispatch`, branch `master` of this repository,
  actor `syllik`, an open PR whose head is still that SHA, then uploads it like
  any PR. Dependabot runs are skipped whether or not GitHub would give their
  `workflow_run` the secrets (spec Q15).
- **Pin `app-preview.chipin.one`**: run `workers-preview-pin.yml` on `master`
  with a PR number (head in this repository) or a full SHA on a branch of this
  repository. It finds the SHA's `Workers Preview – chipin-app` Deployment
  (a `master` or `dispatch` source first: those built on a GitHub-hosted
  runner), verifies the version on Cloudflare (`wrangler versions view`: tag
  `sha12`, message naming the SHA), refuses to replace an open release QA pin
  unless `force` is set, runs
  `wrangler versions deploy <version>@100 --env preview`, logs a forced
  replace in the QA Issue (only after the pin succeeded) and records the
  Deployment `Preview pin – app-preview.chipin.one`. One pin at a time.
- **Build label**: with `CHIPIN_DEPLOY_TARGET` set,
  `scripts/version-resolver.mjs` labels the checked-out `HEAD` from the local
  tags only (full-history checkout), never from `GITHUB_SHA` or the remote.
- Owner setup: repository secret `CLOUDFLARE_API_TOKEN_DEV`, variables
  `CLOUDFLARE_ACCOUNT_ID`, `VITE_SENTRY_DSN`, `VITE_FEATURE_OFFLINE_WRITES` and
  optionally `CHIPIN_PREVIEW_RUNS_ON`; the Workers `chipin-app-preview`,
  `chipin-site-preview`, `chipin-app-dev` and `chipin-site-dev` bootstrapped
  (spec §11 steps 3–5), and in the `chipin.one` zone (with the backend owner,
  spec §11 step 9) SSL/TLS → Edge Certificates → **Always Use HTTPS = on**.
  Until PR 1's `wrangler.jsonc` is on `master` the deploy workflow fails at the
  config check.
- **Smoke of the first live run** (after the first `master` deploy to
  `-dev`): the hostname redirects answer with a permanent redirect, and a
  leading `//` path never becomes a protocol-relative `Location`:

  ```sh
  curl -sI http://dev.chipin.one/es/x        # expect 301 or 308 (to https)
  curl -sI http://app-dev.chipin.one/api/x   # expect 301 or 308 (to https)
  curl -sI 'https://dev.chipin.one//evil.example/x' | grep -i '^location'
  curl -sI 'https://app-dev.chipin.one//evil.example/x' | grep -i '^location'
  ```

  The last two print no `Location`, or one that starts with
  `https://dev.chipin.one/` / `https://app-dev.chipin.one/` (or a path with a
  single leading `/`); a `Location: //evil.example/...` is a bug, so stop and
  roll `-dev` back.

## Workers release

The CI half of the production release on Workers
([#1215](https://github.com/ChipIn-one/chipin-frontend/issues/1215), spec
[workers-release-flow.md](docs/architecture/workers-release-flow.md) §6.2, D6,
D7; PR 4a). Production stays on Vercel until the cut-over: Vercel Promote,
`release-on-production.yml` and its tag keep working unchanged, as long as
`release.yml` runs only with `mode=deploy_existing_tag` until the cut-over (spec
§9.1/§9.2). A `mode=release` tag cut first would make the later Vercel Promote
of that SHA `ALREADY_RELEASED`: `close-qa` skipped, the QA Issue left open, Slack
silent. So the guard refuses `mode=release` (except `dry_run`) while
`release-on-production.yml` is enabled. `release.yml`
only **uploads** versions to `chipin-app`, `chipin-site` and `chipin-www`
(`wrangler versions upload --env production`, no traffic); no workflow moves
traffic on a prod Worker (`scripts/workers-workflows.test.mjs`). The owner
promotes from his machine with his own token (`npm run release:promote`, PR 4b).

`release.yml` (Actions → **Release on Workers**, on `master`, by the owner):

- `mode=release` with `candidate_sha`: the guard
  (`scripts/workers-release-guard.mjs`) requires the SHA on `master`, not behind
  the newest tag, `.github/workflows` equal to the `master` tip if untagged
  (#838), green `frontend-ci` and `QA PASS` in its open `Release QA <sha>` Issue.
  A `NO_MANUAL_QA_REQUIRED` round leaves no Issue: after reading that prepare run,
  dispatch with `skip_qa_check` (logged in the job summary). Then the org engine
  tags the SHA (tag-first) and the build, Sentry and upload jobs run. `dry_run`
  runs the engine with `apply: false` and nothing else (no build, Sentry release
  or upload, also for an already tagged SHA).
- `mode=deploy_existing_tag` with `tag`: rebuild and upload a released tag (the
  cut-over, a rollback past retention, the rehearsal with `dry_run`). The guard
  refuses a tag off `master`, a moved tag (a run record, a `Workers Production`
  receipt or a GitHub Release with a SHA `target_commitish` on another commit)
  and a tag never released (no valid `Workers Production – chipin-app` receipt
  naming it, no `vercel[bot]` `Production – chipin-frontend` Deployment on its
  commit and no record of a qualifying `release.yml` run).
- `targets`: `app+site` (default), `app` or `site` (`site` includes
  `chipin-www`).

Every later job uses the guard's `verified_sha`, never the tag name. The build
(no secret, GitHub-hosted) asserts `HEAD` and the tag, refuses a version label
other than the tag, builds with `VITE_CHIPIN_ENV=prod`,
`CHIPIN_DEPLOY_TARGET=production` and the site
`PUBLIC_APP_ORIGIN=https://app.chipin.one`, moves the hidden source maps to a
one-day artifact and bundles each Worker. The `sentry` job (pinned
`tools/sentry`, no `npm ci`) creates the release (the tag without `v`, as the
app reports it), uploads the maps and finalizes it unless it already has a
release date (a release of the Vercel build or of an earlier run keeps its
date). The `upload` job checks the
artifact, re-checks the tag on GitHub, uploads with `--no-bundle` and the
`wrangler*.jsonc` of `verified_sha`, and writes the run record
`release-versions.json` (artifact `release-versions-<run_attempt>`, 90 days,
with `chipin-app.asset-manifest.json` / `chipin-site.asset-manifest.json`). The
job summary prints the record and the promote command. A re-run of the upload
uploads new versions under the same tag; readers use the latest successful
attempt. The build's artifacts are named per attempt
(`workers-release-<sha>-<attempt>`, `release-sourcemaps-<sha>-<attempt>`), so
both "Re-run failed jobs" (reuses them) and "Re-run all jobs" (builds again)
work.

Owner setup before the first run (spec §11 steps 4–6, 10): the three prod
Workers bootstrapped with `workers_dev` and `preview_urls` off; repository
secrets `CLOUDFLARE_API_TOKEN_RELEASE` (token `chipin-workers-ci-release`,
Workers Scripts Edit) and `SENTRY_AUTH_TOKEN` (`project:releases`); repository
variables `CLOUDFLARE_ACCOUNT_ID`, `VITE_SENTRY_DSN`,
`VITE_FEATURE_OFFLINE_WRITES`, `SENTRY_ORG` and `SENTRY_PROJECT`.

### Receipts, follow-up and drift check (PR 4c)

After the last target, `npm run release:promote` dispatches
`release-after-promote.yml` (inputs `tag`, `release_run_id`, `targets`, `kind`)
and, when that run succeeded, `release-followup.yml` (input `receipt_run_id`).
Never press GitHub's **Re-run** on either receipt run: a re-run attempt voids
the receipt; run the promote command again (a new dispatch).

- `release-after-promote.yml` has one job, `receipt` (the registry job of the
  completion engine, task `deploy:workers-production`). With
  `CLOUDFLARE_API_TOKEN_READ` it verifies all three prod Workers on every run
  (targets on the recorded version at 100%, non-targets on the carry-forward
  receipt's version, the history since each anchor on known versions only) and
  that `app.chipin.one` / `chipin.one` serve the expected `index.html` and
  `www.chipin.one` answers `301`. Then, with `GITHUB_TOKEN`, it writes the
  informational `– chipin-site` / `– chipin-www` receipts (a failure there is
  only a warning), then a fresh `Workers Production – chipin-app` receipt whose
  payload holds all three Workers, and logs exactly one
  `Production receipt: deployment <id> for <sha>` notice; a rollback marks the
  bad release's app receipts `inactive` last.
  Before the cut-over the real hosts serve Vercel's build, so the run fails and
  writes nothing.
- `release-followup.yml` refuses anything but the newest successful receipt
  run, reads tag, kind and targets from its receipt and runs the Sentry deploy,
  the `frontend-production-deployed` dispatch to `ChipIn-one/.github`
  (`kind=release`), the Release QA close, IndexNow (`indexnow.yml` as
  `workflow_call`, when the site was promoted) and the Slack message (promote or
  rollback; a marker per tag and kind prevents a second message on a resume).
  `kind=cutover` is the Sentry deploy only.
- `workers-drift.yml` (schedule `23 */6 * * *` and by hand) compares the prod
  Workers with the carry-forward receipt (before the first receipt: the
  variable `WORKERS_DRIFT_BASELINE`) and fails on an untrusted or forged
  receipt, a different active version, an unknown version or a history that no
  longer reaches the anchor, an unfinished promote older than 6 hours,
  `workers_dev` / `preview_urls` on, a re-anchor (four scheduled runs after its
  receipt) and a left-over baseline. The failed scheduled run is the alert: GitHub
  mails it only to the user who last changed the `schedule` line, so the owner
  commits (or merges as the commit author) any change of that line himself and
  keeps email notifications for failed Actions workflows on, then confirms one
  alert mail arrived (spec §11 step 6).

Owner setup for PR 4c (spec §11): repository secret
`CLOUDFLARE_API_TOKEN_READ` (token `chipin-workers-read`, Workers Scripts
Read only; used by `release-after-promote.yml` and `workers-drift.yml`); the
existing secrets `CHIPIN_COMPLETION_DISPATCH_TOKEN`, `SENTRY_AUTH_TOKEN` and
`SLACK_WEBHOOK_FE_RELEASES` (now also read by `release-followup.yml`); the
variable `WORKERS_DRIFT_BASELINE` after the bootstrap (updated after the
rehearsal, deleted after the first release receipt). Agents never set
`WORKERS_DRIFT_BASELINE` or `WORKERS_DRIFT_REANCHOR`.

## Domains and rollback

The app moved to its own host in two steps (spec 04 §4.5,
`docs/superpowers/specs/2026-10-28-frontend-refactor/04-routing-monorepo-site.md`):
step 1 (04-4a2) moved the app to `app.chipin.one` / `app-dev.chipin.one`, and in
step 2 (04-4b, done by the owner on 2026-11-26) the site project took
`chipin.one`. The domains are:

| Project           | Domains                                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `chipin-frontend` | `app.chipin.one` (Production), `app-dev.chipin.one` (Preview, `master`)                                                            |
| `chipin-site`     | `chipin.one` and `www.chipin.one` (Production, no domain redirect), `dev.chipin.one` and `site-dev.chipin.one` (Preview, `master`) |

04-5a (owner decision 2026-11-27: the old hosts as app hosts have almost no
users) removed every move-era rule instead of switching it to `301`:

- `apps/app/vercel.json` has no rule for `chipin.one` or `dev.chipin.one`: no
  step-1 or `/join/*` compat redirects, no `/api` rewrites, no
  `/manifest.webmanifest` redirect and no `/sw.js` kill-switch rewrite. The
  app keeps the `/api` rewrites of the app hosts and previews, the host-scoped
  catch-all to the shell, the locale `301` rows and its headers. The app code
  has no legacy-host gate, handoff or notice.
- 04-5b: the app worker is `dist/sw.js` again, served at `/sw.js` from the
  filesystem (no rename to `sw-app.js`, no rewrite; the registration URL never
  changed, so no worker re-registers); `/sw.js` keeps `Cache-Control: no-cache`.
  The app no longer ships `robots.txt` or `sitemap.xml` (the site serves them;
  the app host stays `noindex` by `X-Robots-Tag` and `<meta name="robots">`).
- `apps/site/vercel.json` no longer redirects old app URLs (`/dashboard`,
  `/oauth/callback`, …) to the app host, nor `/app.html` to `/`: the old app
  paths and `/app.html` now answer the site's `404`. The site keeps its locale
  and trailing-slash `301` rows, `/sitemap.xml` → `/sitemap-index.xml`,
  `/index.html` → `/`, `/<page>/index.html` → `/<page>`, the
  `/join/group|friend/<t>` landing and the `/api/stats` proxy.
- Old invite links stay redirected: `/group/join/<t>` → `/join/group/<t>` and
  `/friends/join/<t>` → `/join/friend/<t>` answer `301` (spec 04 §4.6: "keep
  indefinitely"). 04-5a first removed them too; they came back as `301`
  because invite links already sent, and the URLs Google had indexed, ended on
  the site's `404`. On Workers the same rows are placeholder rules of
  `dist/_redirects` (`apps/site/cloudflare/headers.ts`).
- The worker kill-switch is gone (the site's `/sw.js` and the app's
  `sw-kill.js`). An old app worker still registered on `chipin.one` stays (a
  failed update fetch keeps the active registration) and keeps serving its
  precache until the visitor clears the site data. The owner decision of
  2026-11-27 (the old hosts have almost no users) accepts this residual effect
  instead of the 6-month kill-switch window of spec 04 §3.6.

#499 (owner decision 2026-11-29): `www.chipin.one` answers a `301` to the same
path and query on `https://chipin.one` from the first, host-scoped row of
`apps/site/vercel.json`, so search engines see one host. The Vercel domain
settings stay as above (no redirect there): the rule is reviewed and rolled back
with the site build. Check after the Promote:
`curl -sI 'https://www.chipin.one/ru/?a=1'` → `301`,
`Location: https://chipin.one/ru/?a=1`; `curl -sI https://chipin.one/` → `200`.

Only the app hosts are installable as the app: the site has no
`manifest.webmanifest`, no `<link rel="manifest">` and no
`mobile-web-app-capable` / `apple-mobile-web-app-*` metas (#758).

### IndexNow (#499)

`chipin.one` pings IndexNow (Bing, Yandex and the other engines that share it)
so they discover site changes sooner; it does not change ranking.

- Key: the one file `apps/site/public/206db2d02f2f52c7a8bf0f80b22a9b30.txt`;
  its body is the key, and the site serves it at
  `https://chipin.one/206db2d02f2f52c7a8bf0f80b22a9b30.txt`. The key is public.
- Trigger: `.github/workflows/indexnow.yml` runs on a successful `vercel[bot]`
  status of the site Production deployment (`Production – chipin-site`), that
  is after a site Promote. `scripts/indexnow-ping.mjs` checks the live key
  file, reads the URLs from `sitemap-index.xml` and POSTs them to
  `https://api.indexnow.org/indexnow`; `200` or `202` is a green run. The run
  uses the workflow file at the deployed SHA, so the first ping is the first
  site Promote of a `master` build that has the workflow.
- Today the trigger is dormant: GitHub has no deployment of `chipin-site`
  yet (only `… – chipin-frontend`). Run it by hand after a site Promote. It
  starts on its own once Vercel posts GitHub Deployments for `chipin-site`
  (the owner checks that project's Git settings; nothing changes in the repo).
- Manual run: `gh workflow run indexnow.yml`; dry run (prints the payload,
  sends nothing): `gh workflow run indexnow.yml -f dry_run=true`.
- Check: `curl -s https://chipin.one/206db2d02f2f52c7a8bf0f80b22a9b30.txt`
  prints the key.
- Key rotation: replace the file with `<new key>.txt` holding a new
  32-character lowercase hex key (the script reads the key from the file name)
  and Promote the site; the old key stops working once its file is gone.

Crawler access: `apps/site/vercel.config.test.ts` checks that `robots.txt` and
`apps/site/vercel.json` let `OAI-SearchBot`, `PerplexityBot`,
`Claude-SearchBot`, `GPTBot`, `bingbot` and `Googlebot` fetch the public pages
(no `Disallow`, no `X-Robots-Tag`, no rule on `User-Agent`). The Vercel
Firewall (bot protection, custom rules) of `chipin-site` is dashboard config,
not in the repository: check by hand after a Firewall change that it does not
block or challenge those crawlers.

### Rollback of the domains

The domain move is not rolled back any more: since 04-5a the app project has no
rules for `chipin.one` and `dev.chipin.one`. Fix a broken build of either
project with an Instant Rollback of that project to its previous Production
deployment.

- `www.chipin.one` → `chipin.one` (#499) cannot loop with the short-lived `308`
  `chipin.one` → `www.chipin.one` of step 2 of the move: Vercel sent that domain
  redirect with `Cache-Control: public, max-age=0, must-revalidate`, so a browser
  revalidates it and gets today's `200`. Never turn `chipin.one` into a redirect
  to `www.chipin.one` again (in the Vercel domain settings or here): the two
  redirects would loop.
- Once the offline-write flag (03-17) is enabled in prod, the outbox lives in
  the IndexedDB of `app.chipin.one`: no change of the app domain without first
  disabling the flag and letting the outbox queues drain.

The Google Play app, a Trusted Web Activity of `app.chipin.one` (#1177), is built by `.github/workflows/android-twa-build.yml`; owner steps: [`android/twa/README.md`](android/twa/README.md).
