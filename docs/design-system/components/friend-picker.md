# FriendPicker

`import { FriendPicker, FRIEND_PICK_LIMIT, joinFriendNames } from 'components/friend-picker';`
(named exports; also the type `FriendPickerProps`, `FREQUENT_GRID_SIZE`, `SEARCH_THRESHOLD` and
`friendShortName`).

## Purpose

Pick friends (known users) to add to a group: the "Add friends" section of New group
(ChipIn-one/chipin-frontend#1101, KB `GRP-007`, boards friends1101 1 a-f, 3 a, 5 a) and, unchanged,
the Add people sheet of an existing group (ChipIn-one/chipin-frontend#363, board 2). It reads the
friends (`useKnownUsers`), the loaded groups (`useGroups`) and the self user itself; the caller
owns the selection and sends it.

## When to use

- Choosing several friends to add to a group, before one request sends them all.
- Not a single-select person picker (a [Combobox](combobox.md)), not a filter
  ([FilterChip](filter-chip.md)).

## Props

Source: [`components/friend-picker/FriendPicker.tsx`](../../../apps/app/src/components/friend-picker/FriendPicker.tsx).

| Prop                  | Type                      | Default  | Description                                                                                     |
| --------------------- | ------------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| `selectedIds`         | `readonly string[]`       | required | The picked user ids, in pick order                                                              |
| `onSelectedIdsChange` | `(ids: string[]) => void` | required | Every toggle, Clear and list pick                                                               |
| `excludedIds`         | `readonly string[]`       | —        | Never offered: the group's members (#363) or the ids the server refused; the caller drops picks |
| `disabled`            | `boolean`                 | `false`  | While saving or once the result is final                                                        |
| `selectionHint`       | `string`                  | —        | Caption under the grid while something is picked (New group: "They join right away.")           |
| `emptyState`          | `ReactNode`               | —        | Replaces the default prompt ("No friends on ChipIn yet" / "Invite by link after creating")      |
| `className`           | `string`                  | —        | Caller layout                                                                                   |

## Rules

- Offered: the known users only (removed and blocked friends are not known users), never the
  signed-in user, never `excludedIds`.
- Frequent grid: up to 10 (`FREQUENT_GRID_SIZE`), 5 per row. Order (`orderFrequentFriends`): the
  number of loaded groups the friend is a member of, then friends with an outstanding direct
  balance (a settled zero balance does not count), then the display name. A friend picked in
  search or All friends who is not in the grid joins it at the front, picked. A picked friend is
  never pushed out of the grid while it has an unpicked cell (a reload that reorders, a list
  pick): such picks take the last unpicked cells and read left to right in pick order, the
  earliest first. With all 10 cells picked, further picks show only in All friends and the count.
- A cell never moves under a tap: a cell dropped by a grid tap stays in its place, unpicked, and
  keeps the focus; Clear also leaves every cell in place, unpicked (Clear itself hides, so the
  focus does not stay on it). A kept cell never keeps a picked friend out of the grid: with no
  other room, the pick takes its place. The kept cells go when a list pick lays the grid out anew.
- Search and All friends show only from 11 eligible friends (`SEARCH_THRESHOLD`). Search filters
  by name and keeps the selection; its results are checkbox rows under the box. All friends is a
  [Sheet](overlays.md) (Dialog from `sm`): its own search on top, the count with Clear, the
  alphabetical checkbox rows, Done.
- Limit 50 (`FRIEND_PICK_LIMIT`): at 50 the other cells are `aria-disabled` and the other rows
  disabled, with the hint "You can add up to 50 at a time".

## States

| State     | Look                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| Loading   | A `SkeletonGroup` of 10 cells (52 circle, name bar)                                                                 |
| Error     | A `danger` [Banner](banner.md) with Retry (refetches the friends)                                                   |
| No friend | `emptyState`, or the default two lines; no grid                                                                     |
| One       | One cell; no search, no All friends                                                                                 |
| Cell      | 52 avatar (`Avatar size={52}`), the first name (else the display name) on one line with an ellipsis, 80 tall target |
| Picked    | 2 px ring `--cp-accent-solid` with a 2 px gap, check badge, name `--cp-accent-text` bold                            |
| Blocked   | At the limit: `--cp-opacity-disabled`, `aria-disabled`, a tap does nothing                                          |
| Disabled  | `disabled`: every cell, row, Clear and search disabled                                                              |
| Focus     | `--cp-focus-ring` 2 px, offset 2 px, on `:focus-visible`                                                            |

## Accessibility and i18n

- Each cell is a native `<button type="button" aria-pressed>` named by the display name; the
  grid is a `group` named by the "Frequent" heading. Picked is shown by the ring, the badge and the
  bold name, never by colour alone.
- A list row is a `ListRow as="label"` with a `RowCheckbox`: the whole row toggles.
- Nothing takes the focus when the picker or the All friends sheet opens (AGENTS 22); a search
  box focuses only on a tap.
- Keys: `group:friendPicker.*` (`frequent`, `selected` plural, `clear`, `search`, `allFriends`,
  `done`, `limit`, `noResults`, `loading`, `loadError`, `retry`, `emptyTitle`,
  `emptyDescription`, `namesAnd`). `joinFriendNames(names, parts => t('friendPicker.namesAnd',
parts))` gives "Sam, Riley and Noor" for toasts and banners.

## Example

```tsx
import { FriendPicker } from 'components/friend-picker';

<FriendPicker
    selectedIds={memberIds}
    onSelectedIdsChange={setMemberIds}
    excludedIds={refusedIds}
    disabled={isSaving}
    selectionHint={t('modal.friends.joinNow')}
/>;
```

## Platform mapping

| Platform | Component                                                                        |
| -------- | -------------------------------------------------------------------------------- |
| Web (M3) | Grid of selectable avatars (filter-chip semantics), search bar, checkbox list    |
| Android  | M3 selectable avatar grid, search bar, list items with trailing checkbox         |
| iOS HIG  | People grid like the share sheet's people row with a checkmark, rows with checks |
