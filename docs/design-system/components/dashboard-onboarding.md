# DashboardOnboarding

`import { DashboardOnboarding } from 'components/dashboard-onboarding';` (named export).

## Purpose

The empty dashboard welcome (DSH-008, DSH-018; board 2 a of the
[first-run canvas](https://claude.ai/artifact/63rqTz3JA6hhZxXJJLr79C#page-onboarding), variant
a-A): the #763 empty-dashboard scene, what ChipIn is for, and the first actions.

## When to use

- Only on the Dashboard `welcome` view: no group and no friend yet (DSH-009).
- Not for a section without data: that is an [EmptyState](empty-state.md) preset.

## Props

None. Source:
[`components/dashboard-onboarding/DashboardOnboarding.tsx`](../../../apps/app/src/components/dashboard-onboarding/DashboardOnboarding.tsx).

Built on [OnboardingCard](onboarding-card.md) `surface="dashboard"` (#1016): the layout, the
sizes and the pinned actions are the card's. Part in the folder: `EmptyDashboardScene.tsx` (the
#763 "Huddle cast, empty dashboard" 3-cast on drifting bars, Chip holding a phone;
`illus-cast-dashboard.svg` from `@chipin/tokens` rendered inline with svgr on `viewBox` 240 x 180,
`aria-hidden`, `focusable="false"`; colours are roles only, see
[illustrations.md](../illustrations.md#color-roles)).

## States

- Default: scene, title "Split costs with friends" (h1, title type), description (body,
  secondary text), tagline "Chip in, win-win" (label type, accent text, `lang="en"` in every
  language, owner decision 7A; the same `auth:tagline` key as the sign-in panel), then the
  primary "Create group" (opens the create modal, online only) and the tertiary "Invite a friend"
  (native share, else copy the personal invite link). Both at full width of the column, pinned
  16 above the tab bar on a phone; in one row from `md`.
- Disabled: "Invite a friend" is disabled while the user has no invite token.
- Loading, empty, error: n/a (the Dashboard decides when the welcome shows).

## Accessibility and i18n

- The scene is decorative and never next to an amount; the heading and the description carry the
  meaning.
- Keys: `dashboard:onboarding.welcome.title`, `dashboard:onboarding.welcome.description`,
  `dashboard:onboarding.actions.inviteFriend`, `common:buttons.createGroup`, `auth:tagline`.

Focus: none on mount.

## Native mapping (M3 / iOS HIG)

| Part    | Material 3                    | iOS HIG                                 |
| ------- | ----------------------------- | --------------------------------------- |
| Welcome | Empty state with hero art     | `ContentUnavailableView` style          |
| Actions | One filled button, text below | One prominent button, a plain one below |

One primary on the screen: Create group (no FAB on the welcome view).
