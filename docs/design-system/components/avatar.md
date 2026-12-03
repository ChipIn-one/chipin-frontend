# Avatar and AvatarStack

`import { Avatar, AvatarStack } from 'basics/avatar';` (named exports; also the types
`AvatarProps`, `AvatarSize`, `AvatarKind`, `AvatarStackProps`, `AvatarStackPerson`).

## Purpose

The one picture of a person or a group (ChipIn-one/chipin-frontend#1013, Comp-Lists board
"Avatar 24 / 32 / 40 / 64"): the photo, else two initials on a colour seeded by the id, else an
icon when there is no name; a skeleton while loading. A user is a circle, a group a rounded
square. `AvatarStack` overlaps several people with a "+N" counter. They replaced `UserAvatar`,
`GroupAvatar`, `UsersRow` and the raw Radix avatars of people and groups.

## When to use

- One user or one group anywhere: `Avatar` (`kind="group"` for a group).
- Several members in a compact preview (the group page header): `AvatarStack`. A full member
  list with names is a [List](list-row.md) of rows with an `Avatar` each.
- Not for an icon tile (a category, a settlement, an empty state): that is a Radix `Avatar` with
  an icon `fallback`, not a person.

Sizes: **40** in list rows (the [ListRow](list-row.md) `leading`), **32** in compact rows and
select items, **24** in stacks and inline next to text, **52** in the [FriendPicker](friend-picker.md)
grid (#1101), **64** hero (the profile summary). The photo upload
preview in `UserAvatarModal` stays **128**, off this scale (no design covers that modal). An avatar that opens something sits inside a 44 target (a link row such as the
[Sidebar](sidebar.md) profile row, a list row).

## Props

Source: [`basics/avatar/Avatar.tsx`](../../../apps/app/src/basics/avatar/Avatar.tsx).

| Prop         | Type                                | Default  | Description                                                          |
| ------------ | ----------------------------------- | -------- | -------------------------------------------------------------------- |
| `name`       | `string`                            | `''`     | The display name or group name: the initials and the accessible name |
| `src`        | `string \| null`                    | —        | Photo or cover; the initials show while it loads and if it fails     |
| `seed`       | `string`                            | `name`   | Seeds the initials colour: pass the user or group id                 |
| `kind`       | `'user' \| 'group'`                 | `'user'` | Circle or rounded square (radius 6 / 9 / 12 / 18 by size)            |
| `size`       | `24 \| 32 \| 40 \| 52 \| 64 \| 128` | `40`     | See the sizes above                                                  |
| `isLoading`  | `boolean`                           | `false`  | A Radix `Skeleton` of the same shape and size, hidden from readers   |
| `decorative` | `boolean`                           | `false`  | Hides the avatar from assistive technology (the name is next to it)  |
| `alt`        | `string`                            | `name`   | Replaces the name as the accessible name                             |
| `className`  | `string`                            | —        | Caller position (the activity actor badge over its tile)             |

`AvatarStack` ([`AvatarStack.tsx`](../../../apps/app/src/basics/avatar/AvatarStack.tsx)):

| Prop        | Type                                                              | Default  | Description                           |
| ----------- | ----------------------------------------------------------------- | -------- | ------------------------------------- |
| `people`    | `{ id: string; displayName: string; picture?: string \| null }[]` | required | In order; the id seeds each colour    |
| `max`       | `number`                                                          | `3`      | Avatars shown before the "+N" counter |
| `size`      | `24 \| 32`                                                        | `24`     | Avatar size                           |
| `className` | `string`                                                          | —        | Caller layout                         |

## States

| State    | Look                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Photo    | The image covers the shape (`object-fit: cover`); the initials stay under it until it loads                                           |
| Initials | Two letters (first letters of two words, else the first two letters) on `--cp-avatar-<color>-surface` with `--cp-avatar-<color>-text` |
| No name  | A user or users icon on the neutral pair (`--cp-avatar-olive-*`)                                                                      |
| Skeleton | `isLoading`: a Radix `Skeleton` of the same shape and size                                                                            |
| Stack    | 6 px overlap, a 2 px `--cp-surface-card` ring; "+N" on `--cp-avatar-olive-surface` with `--cp-avatar-olive-text`                      |

The colour is one of `AVATAR_COLORS` (blue, amber, violet, teal, red, olive) picked by an FNV-1a
hash of `seed`, so a person keeps the same colour on every screen. The pairs are light step 12
and dark step 11 on step 4: 6.05:1 or more in both themes ([tokens.md](../tokens.md#values-and-contrast-1034)).
Initials are bold, 12 px at 24 and 32, 14 px at 40, 18 px at 52, 20 px at 64, 35 px at 128 (`--cp-font-size-*`).

## Accessibility and i18n

- The `Avatar` root is one `role="img"` named by `alt` or `name` in every state, photo or
  initials: a screen reader hears "Misha", not "MI". The `<img>` inside has an empty `alt`.
- Pass `decorative` when the name is visible next to the avatar (list rows, select items, a
  button with its own label): the root gets `aria-hidden="true"`. With no name and no `alt` the
  avatar is hidden too.
- `AvatarStack` is one `role="img"` named by the shown names and the hidden count:
  `common:members.stackLabel` ("Alex, Sam, Jordan, Riley") or the plural
  `common:members.stackLabelMore` ("Alex, Sam, Jordan and 1 more", ru "… и ещё 1"); names are
  joined with `common:members.namesSeparator`. The visible counter is `common:members.overflow`
  ("+1"). The avatars inside are decorative.
- `Avatar` has no text of its own; the name comes from the user or group.

## Example

```tsx
import { Avatar, AvatarStack } from 'basics/avatar';

<ListRow
    leading={<Avatar name={user.displayName} src={user.picture} seed={user.id} decorative />}
    title={user.displayName}
/>;

<Avatar kind="group" name={group.name} src={group.coverUrl} seed={group.id} size={32} decorative />;

<AvatarStack people={members} max={4} />;
```

## Platform mapping

Platforms board row "Avatar / AvatarStack":

| Platform | Component                |
| -------- | ------------------------ |
| Web (M3) | Custom                   |
| iOS      | Custom                   |
| Flutter  | `CircleAvatar` + `Stack` |

24 / 32 / 40 / 64; groups are rounded squares.
