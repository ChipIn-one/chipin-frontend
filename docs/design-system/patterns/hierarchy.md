# Hierarchy: where to tap and what is responsible for what

Applies [principles.md](../principles.md) 3 and 4 to a whole screen.

## Visibility scale

From most to least visible:

1. Primary action
2. Screen title
3. Key amount
4. List content
5. Secondary actions
6. Utility

Typography size and weight per level come from the token scale (`--cp-font-size-*`,
`--cp-font-weight-*`, see [tokens.md](../tokens.md)) through Radix `size`/`weight` props, not
chosen per screen.

## One screen = one task

Every screen does one job. Its title answers "what am I doing here".

## Navigation

- Phone and tablet (below `md`, 1024): the [TabBar](../components/tab-bar.md) with four labelled
  sections, Home, Friends, Activity, Settings (`AppTabBar`, `nav-bars/constants.ts`), and the
  Add expense FAB beside it on a phone. From `md` (the desktop page layouts start at `lg`): the
  [Sidebar](../components/sidebar.md) (`AppSidebar`): Home, Activity, Friends, Settings and the
  profile row. Every item is a link with `aria-current="page"`; no solo look.
- Every app page starts with one [TopBar](../components/top-bar.md), the page heading: a large
  title on the top-level sections, compact with back on a pushed page, on-cover over a group
  cover. Desktop has no FAB: "Add expense" is the primary in the page header.
- Back is always top-left on a pushed page: the TopBar back link (chevron, no label) to the parent
  page that goes back in history when the app has one, so the browser and Android back match.
- Sections of one page are underline [Tabs](../components/tabs.md), at most 3 on a phone.
- Home, group Expenses, Friends and Activity refresh with
  [pull to refresh](../components/pull-to-refresh.md).
- Modals close with the close button in their header (`Dialog`, `Sheet`, `FullScreenTask` in `basics/overlays`), which also
  holds the back control of multi-step modals.

## Button -> outcome map

| Outcome                          | Looks like                                                          |
| -------------------------------- | ------------------------------------------------------------------- |
| Destructive (delete, remove)     | Red action inside an `AlertDialog` (`BaseAlertDialog`)              |
| Navigation (opens a page)        | A link or a card ([interactive cards](groups.md#interactive-cards)) |
| Mutation (creates, saves, sends) | A button                                                            |

`BaseAlertDialog` ([`components/modals/base-alert-dialog`](../../../apps/app/src/components/modals/base-alert-dialog/BaseAlertDialog.tsx))
is the confirmation for every destructive action, and every one passes
`actionColor={PROP_COLOR.danger}`: remove/delete, and also leave-group and kick-member. Their
`orange` was dropped by the approved #1007 proposal (destructive = danger; orange has no role).

## Audit checklist

Used by the screen audit. A screen fails if it has any of these:

- [ ] two primary actions
- [ ] clickable non-buttons
- [ ] unlabeled icons
- [ ] screens without a title
- [ ] actions named with nouns
- [ ] empty screens without an action
