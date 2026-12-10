# AGENTS.md

ChipIn frontend on Vite 8, React 19, TS strict, Radix Themes, i18next, PWA.
Do not change backend contracts without an explicit request. The full rulebook is only `docs/engineering/rules/*`.

## Applies now

These invariants hold on `master` today (lint, `check:file-layout`, CI, or the existing code) and bind every task.

1. Imports follow `LAYER_GRAPH` in `config/eslint/layers.js`, the source of truth (table: `docs/engineering/rules/10-architecture.md`). `app` may import every layer; `features` and `entities` reach another slice of their own layer only through its `index.ts`.
2. In short: pages → features → components → basics. Only `app`, `hooks`, `store`, `entities` and `api` see `shared-api` (`shared/api`, `shared/offline`); `entities` never import `store` or `hooks`; `basics` and `helpers` see only helpers, `shared-lib` and base; `api` sees only `shared-api` (its re-exports while legacy callers migrate) and base, and `shared-api` never imports `api`.
3. UI (pages, features, components, basics) does not import `axios` or runtime `api/` modules (`no-restricted-imports`; type imports are allowed). Server data reaches UI through `entities/*` queries, hooks, or a store.
4. New code: money is `Money { minor: bigint }` (ledger units, scale 4) from `apps/app/src/shared/money/`. Legacy code keeps `helpers/numbers.ts` until it migrates (`60-money-helpers.md`); add no money parsing, rounding or arithmetic anywhere else. Display is only `basics/numbers/amount/Amount.tsx`.
5. On the wire money is a JSON number of scale 4. `shared/api/wireJson.ts`, used only inside the `api()` wrapper, reads it without doubles into an opaque `WireAmount`; only `moneyFromWire`/`moneyToWire` in the `entities/*/model` mappers convert it.
6. Types: no `any`, `as any`, `@ts-ignore`, unjustified `as`, or `!`; type-only imports use `import type`. Data read from IndexedDB and localStorage is validated (zod; the landing-path `LocalUser` reader is hand-written for bundle size).
7. Promises are never lost: return, await, or mark them `void`; do not swallow errors. `await` and `.then` are both fine. A JSX attribute never returns a promise: `onClick={() => void action()}`.
8. The server is the source of truth for finances: do not patch balances or debts locally, and a stale response never overwrites newer state. Every TanStack mutation has `retry: false`. A `queryFn` writes no other query cache ([`50-api-data.md` §Query Functions](docs/engineering/rules/50-api-data.md#query-functions)).
9. There are no offline financial writes in production: the expense outbox core (`shared/offline/outbox*.ts`, `entities/ledger/api/outbox.ts`) runs only behind `VITE_FEATURE_OFFLINE_WRITES`, which stays unset (off) until 03-17; flag off, every write takes the online path. A task changes the outbox only when it asks to. Settle-up and payments, including editing or deleting a settlement, are online-only.
10. An `index.ts` exists only at `apps/app/src/<layer>/<slice>/index.ts`, and no new `useConnect.ts` file or `useConnect` hook is added: `check:file-layout` fails both (existing files are baselined). `export *` (`no-restricted-syntax` `#export-all`) and default exports (`import-x/no-default-export`) are lint errors; existing default exports are suppressions that only shrink, and a touched file switches to `export { X }` with its importers and `vi.mock` calls. Do not rewrite existing files incidentally.
11. Server state is TanStack Query; Zustand is UI state. Legacy server stores remain until migrated: do not create new ones or add server-data fields. Read one value with a selector, several with one object selector in `useShallow`; `useStore()` without a selector is forbidden.
12. `localStorage` and `sessionStorage` go only through `helpers/localStorage.ts` (lint checks `localStorage`, `sessionStorage` and their `window.`/`globalThis.`/`self.` forms; tests may arrange storage directly). Logout clears all user data (cache, user `id`/`role`); only the language and theme settings survive.
13. Tokens, invite tokens and personal data never reach logs, Sentry or URLs.
14. `npx eslint --fix <changed files>` fixes everything auto-fixable; do not fix style by hand. A lint error is about correctness or a boundary, and its message says how to fix it; `eslint-disable` only with a reason.
15. All user-facing text, including `aria-*`, `placeholder`, `title` and toasts, goes through i18n in every locale. Interactive elements are native elements or Radix; icon buttons have a translated name (review).
16. Import order is `simple-import-sort` (fixed by `--fix`); formatting is Prettier (`prettier.config.js`), enforced by `format:check` in CI. Run `prettier --write` only on the files you changed; do not reformat code the task does not change.
17. Every task PR body has `## Version impact` (`none|patch|minor|major`): the input of the release increment, read by the release engine at Promote to Production. A task never changes `version` in `package.json`/`package-lock.json` (see Release).
18. A change to the domain, API or visible behavior starts in the KB (`chipin-knowledge-base/common/glossary.md`, `common/specs/<capability>.md`) through a linked PR; tests are named by requirement IDs. A conflict with an ADR in `common/adr/` means stop and ask the owner.
19. Take the KB from `../chipin-knowledge-base`, otherwise `git clone` it there, otherwise read it through GitHub; if it is unavailable both locally and through GitHub, the task is BLOCKED.
20. UI follows the design system: before a UI task read [`docs/design-system/README.md`](docs/design-system/README.md) and [`30-ui.md`](docs/engineering/rules/30-ui.md), then only the files the README names. New and touched UI code takes colors only from `@chipin/tokens`: `var(--cp-*)` in CSS Modules (stylelint; ESLint `no-raw-colors` in TS/TSX) and `PROP_COLOR` for Radix `color` props (ESLint `prop-color-roles`; palette names only in `constants/category-ui.ts`). styled-components is removed and importing it is a lint error; styles live in CSS Modules ([`tokens.md`](docs/design-system/tokens.md)).
21. UI work is design-first (D35). Do not start implementing an Issue that changes UI (`apps/app/src/**/*.tsx`, CSS and `styled.ts` files, `apps/site/src/**`, locale files in `apps/*/src/i18n` and `packages/i18n-content`) unless the Issue has the `design-approved` label and a `Design:` line with the approved Claude Design link (a small visible change or bugfix may instead be approved by the owner on the PR, see below); otherwise stop and ask the owner for a design. The design track writes the `Design: <https link to the mockup>` line into the Issue when it asks the owner for approval; the owner approves by adding `design-approved`. The PR follows the mockup and copies the Issue's `Design:` line into its body; pull requests get no automatic screen capture (removed, owner decision 2026-12-10, #1296): when the owner or the reviewer asks for screenshots, they come from a manual Screen capture run of the PR branch (Actions → Screen capture → Run workflow with `ref`, the only capture); no session signs in by hand for screenshots. `design-approved` is owner-only: no session ever adds or removes it. On a PR, `design-approved` counts only for a small visible change or bugfix that the owner checked on the PR Preview or, when asked, on a manual Screen capture run of the PR branch dispatched by the orchestrator; that check then stands in for the mockup and the Issue's `Design:` line. `no-design-needed` (a change that touches UI files but changes nothing visible) is added by the owner or by the orchestrator session, only when the review states no visible change or the owner approved the change in chat, with a one-line PR comment saying which; no other session adds or removes it. CI check `design-gate` (`scripts/design-gate.mjs`) enforces the Issue gate; flow: [`process.md` §Mockups and design review](docs/design-system/process.md#mockups-and-design-review).
22. The on-screen keyboard opens only on the user's tap: nothing focuses a text input by itself when a screen, sheet, dialog or picker opens (no `autoFocus`, no `.focus()` into a field on mount or open, no initial focus into a field; lint `no-restricted-syntax` `#no-autofocus`). An overlay leaves the focus to Radix (the header control or the panel) or its title. Focus after a user action is allowed: a label tap, the groups list search button (one tap opens the search and focuses its field in the same tap handler, owner 2026-12-02), the search clear button, Other amount, a failed submit moving to its error field.

## Target (refactor in progress)

Where the refactor goes: `docs/superpowers/specs/2026-10-28-frontend-refactor/00-overview.md`; owner decisions: `DECISIONS.md` in the same folder (D28–D31 of 2026-11-10 land through #662). A target item becomes a rule only when its PR lands; until then do not build it in an unrelated task.

- All server state moves to TanStack Query in `entities/*`; Zustand keeps UI state only and the legacy server stores go away.
- Expense create/edit/delete goes through an outbox (spec 03 §2): offline writes with a client UUID, sent in order; a failed op blocks only its own expense, and tabs coordinate only through `navigator.locks`. Settle-up and payments stay online-only.
- Legacy money helpers in `helpers/numbers.ts` go away as the code moves to `apps/app/src/shared/money/`; route composition moves from `features/routing` into the `app` layer (spec 04).

## Commands

- Local runs: agents (sessions, tracks, subagents) run only fast, light checks on a developer machine, at most about 2 minutes per check pass: `npm run verify` and `npm run test:task -- <paths>` with the smallest set of test files. Never run `npm run verify:full`, `npm run test:full`, a full `vitest run`, `npm run build`, the site build, or e2e locally. If `verify` alone grows past ~2 minutes, run instead `npx prettier --check` and `npx eslint` on the changed files, `npm run check:file-layout`, `test:task`, and `npm run typecheck` only if it fits. CI is the full gate: push, read CI, and fix a red CI with a new commit.
- `npm run test:task -- <test paths>` — targeted tests; refuses to run without a path.
- `npx eslint --fix <files>` — ESLint auto-fixes in changed files only.
- `npx prettier --write <files>` — format the files you changed; never `npm run format` in a task.
- `npm run verify` — format check, lint (`--max-warnings 0`: every rule is error or off), `check:file-layout`, typecheck.
- `npm run baseline:update` — prune fixed entries from `eslint-suppressions.json`; the lint baseline only shrinks. Prune only through this script (it sets `CHIPIN_ESLINT_FULL=1`): a plain `eslint . --prune-suppressions` drops the `import-x/no-cycle` entries and CI `lint:full` goes red.
- `npm run verify:full` — CI's full gate: format check, `lint:full`, `check:file-layout`, `typecheck:packages`, all tests, build. CI runs it on every PR that touches the app (modes `app`/`full`); agents do not run it locally. Before `IMPLEMENTATION_COMPLETE` run `npm run verify` and the targeted `test:task`.
- `npm run typecheck` — `tsc -b`, then `typecheck:packages` (`tsc -p` in each `packages/*`).
- `npm run fix` — `eslint --fix`, then Prettier, over the whole repository (not in a task).
- Husky `pre-commit` only auto-fixes staged files (`lint-staged`, FAST mode) and does not block on lint (only a syntax error, which Prettier cannot parse, blocks it); there is no `pre-push`, only CI blocks.

## Process

- Roles, gates, and reading order: [org canon FLOW.md](https://github.com/ChipIn-one/.github/blob/master/docs/workflow/FLOW.md).
- A task needs a fresh `INTAKE_COMPLETE` before execution: [org issue-intake contract](https://github.com/ChipIn-one/.github/blob/master/automation/issue-intake.md).
- Task branch is `<type>/issue-<n>-<slug>` from `master`; PR into `master`, squash; only a human merges.
- A task PR opens non-draft in one step after local `npm run verify`, targeted `test:task` and the independent review pass (CI then runs `verify:full`), with a complete body (Task identity, `## Version impact`, `## Dependencies`); no draft-to-ready step; only a human merges ([event matrix](docs/engineering/pr-metadata.md#ci-event-matrix)).
- A FE Issue is never closed by hand; after the merge into `master` it waits in `Awaiting release`: [completion canary](docs/engineering/frontend-production-completion-canary.md#issue-lifecycle-after-the-merge-to-master).
- QA before release: [`docs/engineering/release-qa.md`](docs/engineering/release-qa.md); PR metadata: [`docs/engineering/pr-metadata.md`](docs/engineering/pr-metadata.md).

## Release

The release process owns releases: the owner runs Promote to Production for a chosen `master` build in Vercel ([`DEPLOYMENT.md`](DEPLOYMENT.md#vercel-delivery-from-master)); version policy: [org release policy](https://github.com/ChipIn-one/.github/blob/master/docs/workflow/release.md) (the version is a git tag that `.github/workflows/release-on-production.yml` creates at Promote to Production, incrementing by the highest `## Version impact` (`major|minor|patch`) of the PRs merged since the previous tag; ChipIn-one/.github#172). The `version` field in `package.json` is not the release version; no PR bumps it.

## Review

An independent reviewer checks the "Applies now" invariants and that changed logic has regression tests. In a UI change it also checks that a new ChipIn component has a card and a registry row ([`process.md`](docs/design-system/process.md)), that a screen has one primary action, and that the PR body has the `Design:` line copied from the Issue (CI checks the Issue, the reviewer checks the PR line) and, when the PR has screenshots (a manual Screen capture run of its branch), that they match the approved mockup. The reviewer does not comment on style, formatting, import order, or anything CI catches.
Mandatory review focus: auth/session/refresh and tokens, interceptors and permissions, routing and auth composition, request races and cancellation, service worker/PWA, CI, security (CSP), and dependency updates.

<!-- ai-workflow:agents-routing:start -->
ChipIn AI routing: start at the organization canon [FLOW.md](https://github.com/ChipIn-one/.github/blob/master/docs/workflow/FLOW.md) and follow its reading order, roles and gates. Its [precedence and availability](https://github.com/ChipIn-one/.github/blob/master/docs/workflow/FLOW.md#precedence-and-availability) rules apply: if the canon cannot be read, stop.
<!-- ai-workflow:agents-routing:end -->
