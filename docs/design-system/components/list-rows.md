# Row recipes: GroupRow, MemberRow, FriendRow, ExpenseRow, SettlementRow

`import { ExpenseRow, FriendRow, GroupRow, MemberRow, SettlementRow } from 'components/list-rows';`
(named exports; also `OwnDebtAmount`, type `MemberRowUser`).

## Purpose

Ready rows for people, groups, expenses and payments, built on [ListRow](list-row.md), 64 high
(ChipIn-one/chipin-frontend#1008, Comp-Lists board "Row recipes"). Names stay primary text; a debt
colour appears only on the viewer's own debt, always with its words.

## When to use

| Recipe          | Leading              | Title          | Trailing                                                           | Used by                                                |
| --------------- | -------------------- | -------------- | ------------------------------------------------------------------ | ------------------------------------------------------ |
| `GroupRow`      | group `Avatar` 40    | group name     | the viewer's balance with words, `amount`, or `trailing`           | Home supporting pane from 1280 (`GroupNetRow`, #1235)  |
| `MemberRow`     | `Avatar` 40          | display name   | the viewer's balance, or `trailing` (a button); neutral Owner, You | group members, balances and settings tabs              |
| `FriendRow`     | `Avatar` 40          | display name   | the viewer's balance with words, then `actions`                    | friends page (per currency, settled up)                |
| `ExpenseRow`    | category tile 40     | expense title  | the viewer's share ("You lent", "You borrowed"), or the total      | not yet (the group feed moves in a later screen Issue) |
| `SettlementRow` | neutral swap tile 40 | "You paid Sam" | the amount in text colours with the word "payment"                 | not yet (activity)                                     |

Use them inside a `List dividerInset="leading"`. A debt between two other people, or a payment,
is shown in text colours (`RowAmount tone="neutral"`).

## Props

Source: [`components/list-rows`](../../../apps/app/src/components/list-rows/). Every recipe takes
`to` (a router link) or `onClick` (a button), never both; without both it is a static row. A
control never sits inside a link or a button, so the types make a row with controls static:
`MemberRow` and `GroupRow` with `trailing`, or `FriendRow` with `actions`, take no `to` or
`onClick` (`RecipeTargetOrControls`).

- `GroupRow`: `group` (`name`, `coverUrl`), `description`, `balance` (`{ amount, currency }`,
  the viewer's net), `amount` (a ready, non-interactive trailing amount in place of `balance`
  that keeps `to`; the Home pane's `GroupNetRow` passes the DSH-001 group net), `trailing`,
  `isSelected`.
- `MemberRow`: `user` (`displayName`, `picture`), `isOwner`, `isCurrentUser`, `description`,
  `balance`, `trailing`.
- `FriendRow`: `user`, `description`, `balance`, `actions`.
- `ExpenseRow`: `title`, `description`, `category` (`icon`, `color` from
  `constants/category-ui`), `share` (`{ amount, currency, direction: 'lent' | 'borrowed' }`),
  `total`.
- `SettlementRow`: `title`, `description`, `amount`, `currency`.
- `OwnDebtAmount`: `amount` (positive is owed to the viewer), `currency`: the trailing amount with
  `--cp-debt-*` colour and the words `common:balances.*`; the sign comes from
  `getBalanceDirection`, the number is absolute and whole (`Amount` default type, currency minor units, no
  K/M abbreviation).
- `MemberRow` draws the "Owner" and "You" badges as the neutral [Badge](badge.md) preset.

## States

The ListRow states (hover pointer-only, pressed, selected, disabled, focus); loading is
`ListRowSkeleton` in the same `List`. A settled balance shows "Settled up" in `--cp-debt-settled`.

## Accessibility and i18n

- Avatars are `decorative`: the name is the visible title.
- Every debt has visible words next to the amount, never a minus sign ([patterns/money.md](../patterns/money.md)).
- i18n: `common:balances.*`, `common:roles.owner`, `group:page.membersTab.you`,
  `activity:event.youLent`, `activity:event.youBorrowed`, `activity:event.payment`; every locale.

## Platform mapping

| ChipIn      | Material 3 / Android       | iOS                    | Flutter                                                                               |
| ----------- | -------------------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| Row recipes | List item (2-line, avatar) | List row with subtitle | `ListTile` (`leading`, `subtitle`, `trailing`) in `CupertinoListSection.insetGrouped` |

## Example

```tsx
import { List } from 'basics/list';
import { FriendRow } from 'components/list-rows';

<List dividerInset="leading">
    {friends.map(({ friend, balance }) => (
        <FriendRow
            key={friend.user.id}
            user={friend.user}
            balance={{ amount: balance.net, currency: balance.net.currency }}
            actions={<FriendActionsDropdown friend={friend} balance={balance} />}
        />
    ))}
</List>;
```
