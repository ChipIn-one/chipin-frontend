# GroupNextStep

`import { GroupNextStep } from './components';` inside `pages/group-page` (page-local, named
export).

## Purpose

DSH-017, the waiting state (#1180 boards o1180-Phone e and o1180-Desktop b, replacing board 3 a
of #1069): a group with one member cannot take an expense, so its page shows the
[Get started guide](get-started-guide.md) at 1 of 3 (step 2 "Link shared, waiting for someone to
join", step 3 "Splitting needs at least two people") and the one next step: invite someone.

## When to use

- Only on the Group page, under the group header, once the first read of the group detail is no
  longer loading, for a shown group with fewer than two members (`!isGroupExpenseTarget(group)`)
  and no expense or settlement in its activity (`hasLedgerActivity`). This is
  `getStartedProgress(...) === 1`.
- Not for a one-member group with a history (DSH-019): the ordinary page with the only-member
  Banner over the expenses.
- Two or more members and no history (#1180 board f): `GroupFirstExpense` (a success Banner
  naming who joined, the guide at 2 of 3, step 3 opens the expense editor) above the tabs, and
  `GroupFirstExpenseBar` ("Add the first expense", pinned on a phone; from `sm` the header's Add
  expense is the primary). After the first expense of a group that showed the guide, the page
  opens `GroupDoneSheet` ("You're all set", the #763 success art, Done) and the guide is gone.

## Props

| Prop              | Type                     | Default  | Description                                             |
| ----------------- | ------------------------ | -------- | ------------------------------------------------------- |
| `group`           | `Group`                  | required | The one-member group                                    |
| `onRefresh`       | `() => Promise<unknown>` | required | Pull to refresh: reads the group and its activity again |
| `hasRefreshError` | `boolean`                | `false`  | A failed refetch: the Retry line above it               |
| `isDesktop`       | `boolean`                | `false`  | From `lg`: the Invite people rail card, nothing pinned  |

Source:
[`pages/group-page/components/GroupNextStep.tsx`](../../../apps/app/src/pages/group-page/components/GroupNextStep.tsx)
with `GroupInviteRail.tsx` (desktop), `GroupFirstExpense.tsx`, `GroupDoneSheet.tsx` and
`groupGetStarted.ts` (`joinedMemberOf`: the last other member in list order; the group has no
join time).

## States

- Phone and tablet: the guide (step 2 is a button that opens the [InviteSheet](invite-sheet.md)),
  the note "We'll let you know when someone joins.", "Group settings" as a list row (a Sheet with
  the group settings: invite, members, simplify debts, leave, delete), and the one primary "Share
  invite link" pinned 16 above the tab bar; it opens the InviteSheet.
- Desktop (`lg`): the same column and a right rail card "Invite people": the read-only invite
  link, the primary "Copy invite link", "Show QR code" as a row that expands the QR in place, the
  trust line.
- Header meta: "1 member · Trip" (`useGroupMeta`; the count alone for `OTHER`).
- A group just created opens with the InviteSheet on top (Q1 A; router state from Create group,
  used once); "Skip for now" closes it onto this state.
- Refresh: pull to refresh reads the group again; a failed refetch shows the Retry line.

## Accessibility and i18n

- Nothing is focused on mount; overlays leave the focus to Radix.
- Keys: `group:getStarted.*`, `group:inviteSheet.shareLink`, `group:inviteSheet.copyLink`,
  `group:page.meta`, `dashboard:getStarted.*`.

## Native mapping (M3 / iOS HIG)

| Part           | Material 3                  | iOS HIG                                |
| -------------- | --------------------------- | -------------------------------------- |
| Waiting        | Card + list + filled button | Inset grouped list + borderedProminent |
| Someone joined | Banner (success)            | Inline notice                          |
| Done           | Modal bottom sheet          | Sheet, medium detent                   |
| Desktop rail   | Supporting pane card        | Inspector-style card                   |
