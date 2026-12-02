# DashboardOnboarding

`import { DashboardOnboarding } from 'components/dashboard-onboarding';` (named export).

## Purpose

The Home welcome (DSH-008, DSH-018; #1180 boards o1180-Phone b and o1180-Desktop a, replacing
board 2 a of #1069): the #763 empty-dashboard scene, the localized title, the
[Get started guide](get-started-guide.md) at 0 of 3 and the first actions.

## When to use

- Only on the Dashboard `welcome` view: no group and no friend yet (DSH-009).
- Not for a section without data: that is an [EmptyState](empty-state.md) preset.

## Props

None. Source:
[`components/dashboard-onboarding/DashboardOnboarding.tsx`](../../../apps/app/src/components/dashboard-onboarding/DashboardOnboarding.tsx)
and `DashboardOnboarding.module.css`. Part in the folder: `EmptyDashboardScene.tsx` (the #763
"Huddle cast, empty dashboard"; `illus-cast-dashboard.svg` from `@chipin/tokens` rendered inline
with svgr, `aria-hidden`, `focusable="false"`), shown at 200 x 150.

## States

- Phone: the scene and the title "Split costs with friends" (h1, title-2) centred, the guide at
  0 of 3 (step 1 "Create a group" is a button that opens Create group), then, pinned 16 above the
  tab bar (thumb reach), the one primary "Create group" (online only), the line "Group: a trip, a
  flat, an event. Everyone shares costs." and "Friend: just you and one person." with the tertiary
  "Invite a friend" (native share, else copy the personal invite link, as before).
- Desktop (`lg`): the scene beside the title (title-1); "Invite a friend" is the guide's footer
  row ("Just you and one friend?"); Create group and the group line in one row under the guide.
- The English tagline is gone (it showed on the Russian screen).
- Disabled: "Invite a friend" while the user has no invite token; step 1 is static offline.
- Loading, empty, error: n/a (the Dashboard decides when the welcome shows).

## Accessibility and i18n

- The scene is decorative; the heading and the guide carry the meaning.
- Keys: `dashboard:onboarding.welcome.title`, `dashboard:onboarding.explain.*`,
  `dashboard:onboarding.actions.inviteFriend`, `dashboard:getStarted.*`,
  `common:buttons.createGroup`.

Focus: none on mount.

## Native mapping (M3 / iOS HIG)

| Part    | Material 3                       | iOS HIG                                      |
| ------- | -------------------------------- | -------------------------------------------- |
| Guide   | Vertical stepper in a card       | Inset grouped list with leading status icons |
| Actions | One filled button, a text button | borderedProminent, plain                     |

One primary on the screen: Create group (no FAB on the welcome view).
