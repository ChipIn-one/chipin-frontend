# Process

How the design system changes: adding or changing a component, what a UI PR checks, how a rule
changes, and the plan for when a designer joins. Read [README.md](README.md) first.

## Adding or changing a component

1. **Search [components.md](components.md) first.** If a component does the job, use it; if it
   almost does, extend its props instead of creating a near copy.
2. **A configured Radix primitive needs no wrapper.** Use `Button`, `Card`, `Dialog`, `Text` and
   the rest directly with their props; a wrapper that only renames props is not added.
3. **A ChipIn-specific component goes to `basics` or `components`.** `apps/app/src/basics` holds
   presentational components without a store; `apps/app/src/components` holds compositions that
   may read stores, hooks and entities (layer rules: [components.md](components.md#basics-and-components)).
   Styles go to a CSS Module (`Component.module.css`) with `var(--cp-*)` only; Radix `color`
   props take `PROP_COLOR` (lint `[prop-color-roles]`, [tokens.md](tokens.md)). styled-components was removed; importing it is a lint error.
4. **Card and registry row in the same PR.** A new ChipIn-specific component gets a card in
   [`components/`](components/) (purpose, when to use, props, states, accessibility and i18n,
   example) and a row in [components.md](components.md). A changed component updates its card.
   There is no gallery section: ds-gallery was removed (D33, ChipIn-one/chipin-frontend#830).
5. **A new token lands in `tokens.css` first.** Add it to
   [`packages/tokens/tokens.css`](../../packages/tokens/tokens.css) in the same PR that uses it,
   then run `npx vitest run packages/tokens/tokens.test.ts` from the repository root ([tokens.md §How to add a token](tokens.md#how-to-add-a-token)).
   There is no `tokens.json` and no generator (D31).

## UI PR checklist

The author checks this before review; the reviewer checks the same list (`AGENTS.md` §Review).

- [ ] Existing components reused; nothing in [components.md](components.md) already did the job.
- [ ] A new ChipIn-specific component has a card and a registry row; a changed one has its card
      updated.
- [ ] Colors only through `var(--cp-*)` and `PROP_COLOR`; no raw colors or palette variables.
- [ ] Styles are Radix props or a CSS Module; no styled-components (removed,
      [tokens.md](tokens.md#styled-components-frozen-then-gone)).
- [ ] A screen has one primary action and a title that says what the screen is for
      ([patterns/hierarchy.md](patterns/hierarchy.md)).
- [ ] Amounts, loading, empty, error and form states follow their pattern
      ([money](patterns/money.md), [states](patterns/states.md), [forms](patterns/forms.md)).
- [ ] User-facing text and `aria-*` go through i18n in every locale.
- [ ] The PR body has the `Design:` line copied from the Issue (the Issue has `design-approved`; CI
      checks the Issue, the reviewer checks the PR line); or the PR has the `no-design-needed` label
      (owner or orchestrator, with the one-line PR comment); or the owner put `design-approved` on
      the PR for a small visible change or bugfix and the screenshots show it.
- [ ] The before/after PNGs of the sticky "Screen capture" PR comment (light 390) match the approved
      mockup (after only for a new screen; none needed with `no-design-needed`); screenshots in the
      PR body are optional.

## Changing a rule

A rule lands in the docs and, where possible, in lint or CI in the same PR. A rule that exists only
as text is a recommendation, not a law: reviewers may point to it, but it fails nothing.

- The design system owns patterns and tokens; `docs/engineering/rules/30-ui.md` links here and never
  repeats a rule, so a rule has one place to change.
- A rule with a check names that check next to it (as in
  [tokens.md §What is forbidden](tokens.md#what-is-forbidden)). Removing a check removes or
  downgrades the rule in the same PR.
- Existing violations of a new lint rule go to `eslint-suppressions.json`; that baseline only
  shrinks.
- A rule that contradicts a recorded owner decision (`DECISIONS.md` in
  `docs/superpowers/specs/2026-10-28-frontend-refactor/`) is not changed in a task: ask the owner.

## Mockups and design review

UI work is design-first (D35, `AGENTS.md` rule 21). An Issue that adds or changes UI follows this
flow:

1. **Design.** The screen is designed in Claude Design on the
   [ChipIn design system v5](https://claude.ai/artifact/JqkfMT6zk9RvEBKVMGG6qw), with its `--cp-*`
   tokens (tokens v2) and its L0 foundation, L1 base component and L2 domain widget cards. Pencil is
   no longer the mockup tool.
2. **Approval.** The design track writes the line `Design: <https link to the mockup>` into the
   Issue body when it asks the owner for approval. The owner reviews the mockup and approves it by
   adding the label `design-approved` to the Issue. Only then does implementation start (a small visible change or bugfix may instead be approved by
   the owner on the PR with `design-approved`, see below).
3. **Implementation** follows the mockup.
4. **PR.** The PR body has the `Design:` line copied from the Issue. The before/after screenshots
   are the PR's sticky **Screen capture** comment (`screen-capture-pr.yml`, light 390, before at
   the merge base and after at the PR head,
   [`docs/e2e-tests.md`](../e2e-tests.md#pr-screen-captures)); the reviewer checks that they match
   the mockup (after only for a new screen; none needed with `no-design-needed`). Screenshots in the
   PR body are optional. Desktop (1440) or dark variants, when the owner or the reviewer asks for
   them, come from a manual Screen capture run of the PR branch. No session signs in by hand to take
   screenshots. When only shared code changed (design system, styles, tokens), or another state
   should be shown, the PR body names the rows with a line `Screens: id, id`
   ([screens.md](screens.md#pr-capture-map)).
5. **After merge** the ChipIn screens artifact is refreshed.

Who sets what:

- `design-approved` is owner-only: no session (agent, orchestrator, design track) ever adds or
  removes it. On a PR it counts only for a small visible change or bugfix that the PR's
  screenshots show; the screenshots then stand in for the mockup and the Issue's `Design:` line.
- The `Design:` line is written by the design track, not by the orchestrator after approval.
- `no-design-needed` is added by the owner, or by the orchestrator session when the review states
  that nothing visible changes or the owner approved the change in chat; the orchestrator leaves a
  one-line PR comment saying which. No other session adds or removes it.
- What the CI check `design-gate` accepts is in the gate paragraph below.

For an approved design the mockup is the spec for screen layout, content and states. For token
values, and for already-built screens without a newer approved design, code wins and the artifacts
are refreshed from code. A mockup never becomes a token source: a new token lands in
[`tokens.css`](../../packages/tokens/tokens.css) first and is then shown in the design system (D17,
D35).

The CI check `design-gate` ([`scripts/design-gate.mjs`](../../scripts/design-gate.mjs)) fails a PR
that changes UI files (`apps/app/src/**/*.tsx`, CSS and `styled.ts` files, `apps/site/src/**`,
locale files in `apps/*/src/i18n` and `packages/i18n-content`) unless `design-approved` is on its
Task identity Issue or on the PR and a `Design: <https link>` line is in the Issue body or the PR
body (text after the link, after a space, is allowed). A change that touches UI files but changes
nothing visible gets the PR label `no-design-needed`. Only the owner adds or removes
`design-approved` and `no-design-needed`. The check re-runs by itself when the PR's labels or body
change, and when the Issue gets or loses `design-approved` or its body is edited
([`design-gate-retrigger.yml`](../../.github/workflows/design-gate-retrigger.yml) re-runs it on
every open PR whose `Task identity:` names the Issue). On failure it posts one sticky PR comment
that names the missing step, updates it on later runs and turns it into a "passed" note on pass.

Two Claude Design artifacts hold the review material:

- [ChipIn design system v5](https://claude.ai/artifact/JqkfMT6zk9RvEBKVMGG6qw): the `--cp-*` tokens
  (tokens v2) in light and dark, L0 foundations, L1 base component and L2 domain widget cards (the
  cards in [`components/`](components/) among them) with their states in a light and a dark panel,
  the [patterns](patterns/), logos and icons.
  Its _Design artifacts_ section is the index of every ChipIn design artifact: which one is current,
  which one is superseded, and where new mockups go (one new Claude Design artifact per UI Issue,
  built on v5). The [v4 artifact](https://claude.ai/artifact/AtzC72Gji4PkXbfpt8Qwov) is
  superseded by v5 (ChipIn-one/chipin-frontend#1006) and kept for history; do not build on it.
- [ChipIn screens](https://claude.ai/artifact/WNBRd6Z4QhcDoatv97mYSB): screenshots of the key
  screens (dashboard, group, add expense, settle up, friends, activity, settings, invite join) in
  light and dark, desktop and phone, taken from a `master` Preview with staging data. Sign-in is not
  there yet: it needs a signed-out browser.

Both name the `master` commit they were refreshed from. They are private to the owner until the
owner shares them.

The design system artifact (v5, ChipIn-one/chipin-frontend#1006, approved by the owner
2026-11-29) was generated from `master` commit `49f92e12` and shows the L0, L1 and L2 cards with
the variants, sizes and states the code has, in light and dark. The cards are static HTML
renditions from the tokens,
not the React components; the running app wins when they differ.

## Design board

The "Design" view of [Project #5](https://github.com/orgs/ChipIn-one/projects/5) is the owner's
single place to see the design state of every Issue. It has two fields:

- `Design`: the link from the Issue's `Design:` line; when the Issue has none, the `Design:` line
  of its first open or merged PR (empty when there is none).
- `Design status`: Needed, Drawing, Awaiting approval, Approved, In code, On production or Not
  needed.

The status follows these rules, in this order. `design-approved` and `no-design-needed` count on
the Issue or on a linked PR that is open or merged; a closed, unmerged PR does not count. PRs from
forks are ignored. A PR counts for its `Task identity:` Issue as soon as it is opened, before
GitHub links it.

- Issue closed as not planned or duplicate, or closed with no reason recorded: nothing changes.
- No `Design:` line, no `design-approved`, and `no-design-needed`: Not needed.
- A `Design:` line or `design-approved`: On production when the Issue is closed as completed; In
  code when approved and a linked PR is open or merged; Approved when approved; otherwise Awaiting
  approval.
- Otherwise, on an open Issue: Needed when a linked PR that is still open changes UI files
  (merged or closed PRs do not count), except that a hand-set `Drawing` stays `Drawing`; else a
  hand-set `Drawing` or `Needed` is kept and any other value is cleared.
- Otherwise, on an Issue closed as completed: the field is cleared.

`Drawing` and `Needed` may be set by hand (the orchestrator sets `Drawing` when a design track
starts). On an open Issue they are kept until a computed status replaces them.

[`design-board.yml`](../../.github/workflows/design-board.yml)
([`scripts/design-board.mjs`](../../scripts/design-board.mjs)) syncs the fields on Issue and PR
events and in a daily backfill. On an Issue or PR event, an error on one Issue only warns; a setup
error (token, Project fields) fails the run. In the backfill any error fails the run. To run the backfill now, start the workflow by hand
(workflow_dispatch); its `dry-run` input prints the planned changes without writing.

## Designer onboarding plan

Future work, recorded here and not executed in v1. Each step is a separate owner decision.

1. **Choose the exchange format.** Export `tokens.css` to a DTCG file for Figma Variables; this
   brings back a token file, which D31 postponed.
2. **Import the tokens into Figma Variables** (native DTCG import or a community plugin).
3. **Attach the official Radix Themes Figma kit** and bind it to the ChipIn variables.
4. **Draw the ChipIn-specific components** from their cards in [`components/`](components/) and
   the running app.
5. **Authorize the Figma MCP** so agents can read mockups, and decide whether code or Figma is the
   token master. Until that decision code stays the master, and a change from Figma reaches code
   only as a PR into `tokens.css` that passes the same checks.
