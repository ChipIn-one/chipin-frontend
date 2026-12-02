# GroupNextStep

`import { GroupNextStep } from './components';` inside `pages/group-page` (page-local, named
export).

## Purpose

DSH-017 (board 3 a of the
[first-run canvas](https://claude.ai/artifact/63rqTz3JA6hhZxXJJLr79C#page-onboarding)): a group
with one member cannot take an expense, so its page says why and offers the one next step:
invite someone. It replaces the tab invitation surface of DSH-014.

## When to use

- Only on the Group page, under the group header, once the first read of the group detail is no
  longer loading (`!isGroupDataLoading`), for a shown group with fewer than two members
  (`!isGroupExpenseTarget(group)` from `helpers/expenseTargets.ts`) and no expense or settlement
  in its activity (`hasLedgerActivity` in `helpers/activityEvent.ts`: lifecycle events such as
  "group created" do not count, a reversed entry does not count, a feed with more pages does).
  The shown group is the detail, or the listed group when the detail read failed or waits
  offline; its first activity page is the one it embeds. While the detail loads the page keeps its
  usual loading state, so a group of two or more never shows it.
- Not for a one-member group with a history (DSH-019): that keeps the ordinary page (tabs,
  balance, Settle up as before; Add expense hidden by EXP-060) with an info
  [Banner](banner.md) "You're the only member" and an Invite people `BannerAction` over the
  expenses (`GroupTabsContent`, `isOnlyMember`).
- Not for an empty group of two or more: that is the `noGroupExpenses` preset of
  [EmptyState](empty-state.md).

## Props

| Prop              | Type                     | Default  | Description                                             |
| ----------------- | ------------------------ | -------- | ------------------------------------------------------- |
| `group`           | `Group`                  | required | The one-member group                                    |
| `onRefresh`       | `() => Promise<unknown>` | required | Pull to refresh: reads the group and its activity again |
| `hasRefreshError` | `boolean`                | `false`  | A failed refetch: the Retry line above the next step    |

Source:
[`pages/group-page/components/GroupNextStep.tsx`](../../../apps/app/src/pages/group-page/components/GroupNextStep.tsx).
Built on [OnboardingCard](onboarding-card.md) `surface="group"` (#1016): the layout, the sizes
and the pinned action are the card's. Parts: `EmptyGroupScene.tsx` (the #763 "Huddle cast, empty
group": Chip waves at the dashed place for the first friend; `illus-cast-invite.svg` from
`@chipin/tokens` rendered inline with svgr on `viewBox` 240 x 180, `aria-hidden`,
`focusable="false"`, colours are roles only) and `GroupNextStep.module.css` (the Edit or leave group
disclosure chevron).

## States

- Default: scene, eyebrow "Next step" (label, accent text, uppercase), title "Invite someone to
  start splitting" (h2, title-2; title-1 from `md`), the reason (body, secondary), the note with an info icon
  "We'll let you know when someone joins." (caption, secondary), then the one primary "Invite
  people" (share icon), pinned 16 above the tab bar on a phone: it opens the
  [InviteSheet](invite-sheet.md) "Invite to {group}" (#1036, DSH-025). Nothing is focused on
  mount.
- Refresh: pull to refresh reads the group again (a second member brings the ordinary page
  back); a failed refetch shows the Retry line (`RefreshErrorRow`).
- Edit or leave group: under it a tertiary "Edit or leave group" disclosure (#1160) (`aria-expanded`, `aria-controls`) shows the
  group settings (the Invite people row, members, simplify debts, leave, delete) in place, since the tabs are
  hidden. Edit stays in the header.
- Around it the page hides Settle up, the balance card, Add expense (FAB and desktop primary, by
  `useAddExpenseAvailability`) and the Expenses and Balances tabs. With a second member the
  ordinary page returns.

## Accessibility and i18n

- A `section` named by its title. The scene is decorative.
- Keys: `group:solo.eyebrow`, `group:solo.title`, `group:solo.description`, `group:solo.note`,
  `group:solo.invite`, `group:solo.editOrLeave`; the sheet's keys are on its card.

## Native mapping (M3 / iOS HIG)

| Part                | Material 3                        | iOS HIG                             |
| ------------------- | --------------------------------- | ----------------------------------- |
| Next step           | Empty state with hero art         | `ContentUnavailableView` style      |
| Invite              | One filled button with an icon    | One prominent button                |
| Edit or leave group | Text button that expands in place | Disclosure (plain button + chevron) |
