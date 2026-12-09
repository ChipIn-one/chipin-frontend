# ChipIn Frontend

ChipIn web app (Vite 8, React 19, TypeScript strict, Radix Themes, i18next, PWA) and the public site (Astro), in one npm workspaces repository.
Agent and contributor rules: [`AGENTS.md`](./AGENTS.md); full rulebook: [`docs/engineering/rules/`](./docs/engineering/rules/).
Delivery, environments and domains: [`DEPLOYMENT.md`](./DEPLOYMENT.md).

## Repository layout

| Path                    | Workspace              | Contents                                              |
| ----------------------- | ---------------------- | ----------------------------------------------------- |
| `apps/app`              | `@chipin/app`          | The web app (PWA) served on `app.chipin.one`          |
| `apps/site`             | `@chipin/site`         | The public site (Astro) served on `chipin.one`        |
| `packages/tokens`       | `@chipin/tokens`       | Design tokens (`var(--cp-*)`)                         |
| `packages/i18n-content` | `@chipin/i18n-content` | Texts shared by the app and the site                  |
| `config/`, `scripts/`   | (root)                 | ESLint layer config, repository checks and CI helpers |

## Requirements and installation

- Node.js 24 (`engines.node` is `24.x`; CI pins an exact 24.x patch, see [`DEPLOYMENT.md` §Build toolchain](./DEPLOYMENT.md#build-toolchain-575)) and the npm that ships with it.

```bash
git clone https://github.com/ChipIn-one/chipin-frontend.git
cd chipin-frontend
npm ci
```

`npm ci` installs every workspace from `package-lock.json` and sets up the Husky `pre-commit` hook.

## Local development

```bash
npm run dev
```

starts the app on the Vite dev server. The browser calls only the same-origin `/api/*`; locally Vite proxies it to `https://api-dev.chipin.one` (the staging backend) and strips the `/api` prefix, so no local backend or environment file is needed. On `localhost` the app runs as the `dev` environment.

The site runs with `npm run dev -w @chipin/site`.

### Environment variables

Names only; values live in the Vercel project settings, never in the repository. Details: [`DEPLOYMENT.md`](./DEPLOYMENT.md).

| Name                          | Used by   | Purpose                                                                                                               |
| ----------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------- |
| `VITE_CHIPIN_ENV`             | app build | `dev` or `prod`; required for Vercel builds; without it the app resolves the environment from its host                |
| `VITE_SENTRY_DSN`             | app       | Sentry reporting; absent or empty disables it                                                                         |
| `VITE_FEATURE_OFFLINE_WRITES` | app       | Offline expense writes through the outbox only when exactly `true`; unset (off) everywhere for now                    |
| `PUBLIC_APP_ORIGIN`           | site      | App origin of the site's buttons and invite landing; required for Vercel builds, local builds fall back to production |

The e2e and contract suites read their own variables: [`docs/e2e-tests.md`](./docs/e2e-tests.md), [`docs/contract-tests.md`](./docs/contract-tests.md).

## Commands

Root scripts (`package.json`); a workspace script runs with `-w <workspace>`.

| Command                             | Description                                                                                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                       | Start the app dev server                                                                                                           |
| `npm run build`                     | App production build: `tsc -b`, `vite build`, then the service worker check                                                        |
| `npm run preview`                   | Serve the app production build locally                                                                                             |
| `npm run vercel-build`              | Vercel deployment build of the app: production build and service worker check, no typecheck or tests                               |
| `npm run test -- <paths>`           | App tests in Vitest watch mode                                                                                                     |
| `npm run test:task -- <test paths>` | Run only the listed tests; refuses to run without a path                                                                           |
| `npm run test:full`                 | All app tests, then the repository tests (`scripts/`, `config/`, `packages/`; `npm run test:repo`)                                 |
| `npm run test:contract`             | Contract tests against a live backend ([`docs/contract-tests.md`](./docs/contract-tests.md)); also `:smoke` and `:full`            |
| `npm run test:e2e`                  | Playwright e2e suite ([`docs/e2e-tests.md`](./docs/e2e-tests.md)); `test:e2e:sw` runs the service worker suite                     |
| `npm run lint`                      | Rule registry check, Stylelint (`lint:css`), Astro sync of the site, then ESLint with `--max-warnings 0`                           |
| `npm run lint:full`                 | `lint` in full mode (`CHIPIN_ESLINT_FULL=1`), which adds the whole-project `import-x/no-cycle`; part of `verify:full`              |
| `npm run check:file-layout`         | File layout check (`index.ts` placement, no new `useConnect`)                                                                      |
| `npm run baseline:update`           | Remove fixed entries from `eslint-suppressions.json` (the lint baseline only shrinks)                                              |
| `npm run fix`                       | `eslint --fix`, then Prettier, over the whole repository                                                                           |
| `npm run format`                    | Format the repository with Prettier (`prettier --write .`)                                                                         |
| `npm run format:check`              | Check formatting with Prettier without writing; part of `verify` and `verify:full`                                                 |
| `npm run typecheck`                 | `tsc -b` for the app, then `typecheck:packages`                                                                                    |
| `npm run verify`                    | Fast check: `format:check`, `lint`, `check:file-layout`, `typecheck`                                                               |
| `npm run verify:full`               | CI's full gate (agents: not locally): `format:check`, `lint:full`, `check:file-layout`, `typecheck:packages`, `test:full`, `build` |
| `npm run api:gen`                   | Regenerate the API types from `apps/app/openapi`; `api:check` fails when they are stale (CI), `api:fetch` refreshes the schema     |
| `npm run icons:generate`            | Regenerate the PWA icons                                                                                                           |
| `npm run layers:doc`                | Regenerate the layer table from `config/eslint/layers.js`                                                                          |
| `npm run pr:create`                 | Check the task branch name and Issue admission, then open or update the task pull request with `gh` (`scripts/create-pr.mjs`)      |

Site workspace: `npm run dev|build|preview|check|test -w @chipin/site`.

During implementation, pass the smallest set of test files that covers the change (app scripts run in `apps/app`, so paths are relative to it):

```bash
npm run test:task -- src/store/authStore.test.ts
```

Before handing work over, run `npm run verify` and the targeted `npm run test:task -- <paths>`. `npm run verify:full` (all tests, build) is CI's full gate, together with the site checks and `api:check` in `frontend-ci`: AI agents run only fast local checks (about 2 minutes per pass at most) and never run it, `test:full`, `npm run build` or e2e locally; a red CI is fixed with a new commit ([`AGENTS.md` §Commands](./AGENTS.md#commands)). Husky `pre-commit` runs `lint-staged` in ESLint FAST mode: it only applies `eslint --fix` and then Prettier to staged files and prints the remaining errors; lint never blocks the commit (only a syntax error that Prettier cannot parse does); there is no `pre-push` hook, only CI blocks.

Feature PRs never change the `version` field; every PR body carries `## Version impact`, which sets the release increment (the release tag is created at Promote to Production). Release: see [`AGENTS.md` §Release](./AGENTS.md#release).

## Developer documentation

| Topic                                  | Where                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invariants that bind every change      | [`AGENTS.md`](./AGENTS.md)                                                                                                                                                                                                                                                                         |
| Architecture and layers                | [`10-architecture.md`](./docs/engineering/rules/10-architecture.md), source of truth `config/eslint/layers.js`; [modal router](./docs/architecture/modal-router.md)                                                                                                                                |
| React, UI and i18n                     | [`20-react.md`](./docs/engineering/rules/20-react.md), [`30-ui.md`](./docs/engineering/rules/30-ui.md); locales in `apps/app/src/i18n/locales`, `apps/site/src/i18n/locales`, `packages/i18n-content`                                                                                              |
| State, API data, auth/session, errors  | [`40-state.md`](./docs/engineering/rules/40-state.md), [`50-api-data.md`](./docs/engineering/rules/50-api-data.md), [API notes](./docs/api-notes/README.md); code in `apps/app/src/app/auth`, `apps/app/src/shared/api`                                                                            |
| Money                                  | [`60-money-helpers.md`](./docs/engineering/rules/60-money-helpers.md), `apps/app/src/shared/money`                                                                                                                                                                                                 |
| Testing                                | [`70-testing.md`](./docs/engineering/rules/70-testing.md), [e2e](./docs/e2e-tests.md), [contract](./docs/contract-tests.md)                                                                                                                                                                        |
| Design system                          | [`docs/design-system/README.md`](./docs/design-system/README.md)                                                                                                                                                                                                                                   |
| PWA and service worker                 | `apps/app/pwa.config.ts`; delivery and `/sw.js` in [`DEPLOYMENT.md`](./DEPLOYMENT.md#domains-and-rollback)                                                                                                                                                                                         |
| Deployment, environments, release      | [`DEPLOYMENT.md`](./DEPLOYMENT.md), [release QA](./docs/engineering/release-qa.md), [PR metadata](./docs/engineering/pr-metadata.md), [completion canary](./docs/engineering/frontend-production-completion-canary.md), [Workers release flow (spec)](./docs/architecture/workers-release-flow.md) |
| Dependency updates                     | [`docs/dependabot-security-updates.md`](./docs/dependabot-security-updates.md)                                                                                                                                                                                                                     |
| Release check for testers (in Russian) | [`docs/qa/README.md`](./docs/qa/README.md)                                                                                                                                                                                                                                                         |

## License

ChipIn is proprietary and source-available, not open source. The public
repository may be viewed and used for personal, non-commercial, local,
non-production study and private experimentation. Commercial use, production
deployment, and public distribution of ChipIn proprietary code or derivative
versions are restricted without prior written permission from Mikhail Douhun.

See the full terms in [LICENSE](./LICENSE). Third-party package notices are
listed in [THIRD_PARTY_NOTICES.txt](./THIRD_PARTY_NOTICES.txt).
