# Groups: avatars, members, roles and group cards

How people and groups look on every screen. Paths are inside `apps/app/src`; check
[components.md](../components.md) for the full registry. Component cards: [Avatar and AvatarStack](../components/avatar.md), [Badge](../components/badge.md).

## Avatars

| What                  | Component                               | Fallback                                                        |
| --------------------- | --------------------------------------- | --------------------------------------------------------------- |
| One user              | `Avatar` (`basics/avatar`), a circle    | Two initials on the colour seeded by the id; a skeleton loading |
| One group             | `Avatar kind="group"`, a rounded square | The group cover, else two initials on the seeded colour         |
| Several group members | `AvatarStack` (`basics/avatar`)         | Overlapping avatars, then `+N`                                  |

- A user or group picture goes through `Avatar` (the Radix avatar primitive inside), never a raw
  `<img>` or a hand-made circle; other images go through `basics/Image`.
- Icon tiles (a Radix `Avatar` with an icon `fallback`, as in `EmptyState` and the summary cards)
  are not avatars and may use Radix `Avatar` directly.
- Sizes (#1013): **40** in list rows and on group cards, **32** in compact rows and select items,
  **24** in stacks and inline next to text, **64** hero (the profile summary). Nothing else, except the photo upload
  preview in `UserAvatarModal`, which stays 128 (no design covers that modal).
- Pass the user or group id as `seed`: one person keeps one colour on every screen.
- `AvatarStack` shows at most `max` avatars (default `3`; the group page passes `4`) and one
  `+N` counter for the rest. Do not list members as a wrapped avatar grid on cards.
- `Avatar` names itself with the name (photo or initials); pass `decorative` when the name is
  visible next to it. `AvatarStack` is one image named by the names and the hidden count.

## Roles

- A role is the neutral [Badge](../components/badge.md) preset (#1013): "Owner" for the owner,
  "You" for the viewer, nothing for other members; `MemberRow` draws them after the name. Do not
  add a "Member" badge.
- The badge sits right after the display name in member rows (members, balances and settings tabs
  of the group page). It only labels; it is not a permission check.

Those three tabs (`GroupMembersTab`, `GroupBalancesTab`, `GroupSettingsTab` in
`pages/group-page/components`) render `MemberRow` ([list-rows.md](../components/list-rows.md)),
which draws `Avatar` and the role badges (#1008, #1013).

## Group card: fixed order

`GroupCard` ([`components/group-card`](../../../apps/app/src/components/group-card/GroupCard.tsx))
shows one group in this order, left to right, on every screen:

1. Cover: `Avatar kind="group"`, size 40.
2. Name (size `3`, bold, truncated) with the member count below it (size `1`, gray).
3. Balance, right-aligned: the net amount through `Amount` with its currency and debt color, a
   `~` prefix when converted, and the direction in words for screen readers
   ([money.md](money.md#direction-in-words-and-color-together)). Settled groups show a neutral
   "Settled" `Badge` instead. A second neutral `Badge` gives the source currency amount or the number of
   currencies.

Rules:

- Lists of groups render `GroupCard` (through `GroupsCards`, with its loading skeleton
  `GroupsCardsSkeleton`); do not compose a new group row.
- New data on the card goes into the existing slots; do not reorder or add a fourth column.
- The selected group (the group list in the group page's side column, from `sm` up) is marked with `aria-current="page"` and
  `data-selected`, not a different card.

## Interactive cards

A card that opens something is the ChipIn [Card](../components/card.md) as the target itself:

- Use `Card as="link"` with `to` (or `as="button"` for an action) from `basics/card`. The card
  is the `<a href>`: hover (pointer devices only), pressed and the inset focus ring are on it.
- Selected styling (`data-selected`) belongs to the caller's CSS Module (as in `GroupCard`).
- `Card` replaced `InteractiveCard` (ChipIn-one/chipin-frontend#1012), whose fills Radix hid.
  Today `GroupCard` and the activity expense and settlement events use it.
- A whole card is one link. No nested buttons or links inside it; a secondary action goes next
  to the card, not on it.
- Never make a card clickable with `onClick` on a `div` or a `Card` (see
  [principles.md](../principles.md) 4).

## Forbidden

- An avatar stack outside `AvatarStack`, a user or group picture outside `Avatar`, or an avatar
  size other than 24 / 32 / 40 / 64.
- A badge that is not a `Badge` preset, or a badge in another size.
- A group row that is not `GroupCard`, or a `GroupCard` with its slots reordered.
- A new clickable card that is not `Card as="link"` or `Card as="button"`.
