# GroupTypePicker

`import { DEFAULT_GROUP_COVERS, DefaultGroupCover, GROUP_TYPE_KEYS, GroupTypePicker } from 'components/group-type-picker';`
(named exports; also the types `GroupTypePickerProps` and `DefaultGroupCoverProps`).

## Purpose

The group type chips of New group and Edit group (ChipIn-one/chipin-frontend#1067, boards
first-Flow-FirstGroup-Phone 2 b, b2 and 2 d; types table of #1057): six single-select chips with
icons, in a fixed order, that say what a group is for. A type sets only the name hint and the
default cover; it never changes expenses or balances (GRP-006, GRP-025).

`DefaultGroupCover` (ChipIn-one/chipin-frontend#1060, GRP-019) renders the default cover of a
type: its band role (`DEFAULT_GROUP_COVERS[type].band`) fills the box at once, and the 4:1
`cover-<type>.svg` art (inline svgr, a lazy chunk per type, `preserveAspectRatio="xMidYMin meet"`,
`aria-hidden`) loads over it, with the band as the Suspense fallback so nothing shifts. Props:
`type` (a missing or unknown value renders OTHER), `className` (the band box, it fills its parent
by default) and `artClassName` (places the art box, it fills the band by default). It shows only
while a group has no uploaded cover: the group page header and card, and the cover field of New
group (once a type is picked) and Edit group. Never in group rows, cards or avatars; nothing is
sent to the server for it.

## When to use

- Picking or changing a group's type: New group (label "What's it for?", above the name, nothing
  picked) and Edit group (label "Type", below the name, the group's type picked).
- Not a list filter (a [FilterChip](filter-chip.md)), not a view switch (a
  [SegmentedControl](segmented-control.md)).

## Props

Source: [`components/group-type-picker/GroupTypePicker.tsx`](../../../apps/app/src/components/group-type-picker/GroupTypePicker.tsx).

| Prop            | Type                        | Default  | Description                                                                                                |
| --------------- | --------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `label`         | `string`                    | required | The visible translated label; it names the radio group                                                     |
| `value`         | `GroupType \| undefined`    | required | The picked type; `undefined`: no chip picked                                                               |
| `onValueChange` | `(type: GroupType) => void` | required | A pick; pressing the picked chip again sends nothing                                                       |
| `disabled`      | `boolean`                   | `false`  | While the form saves                                                                                       |
| `className`     | `string`                    | —        | Caller layout                                                                                              |
| `hint`          | `string`                    | —        | Caption under the chips (Edit group, board 2 d), linked by `aria-describedby`; none or empty: not rendered |

Order and icons (lucide): Trip `Plane`, Flatmates `House`, Couple `Heart`, Event `PartyPopper`,
Teams `Briefcase`, Other `Shapes` (`GROUP_TYPES` in `entities/groups`).

## States

The [FilterChip](filter-chip.md) look with a 16 icon (`--cp-icon-sm`) before the label.

| State    | Look                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------- |
| Default  | `--cp-fill-secondary`, 1 px `--cp-border-default`, label `--cp-type-label` `--cp-text-primary` |
| Picked   | `--cp-accent-surface`, `--cp-accent-border`, `--cp-accent-text`; `aria-checked="true"`         |
| Hover    | `--cp-fill-secondary-hover` and `--cp-border-strong` (picked: `--cp-accent-surface-strong`)    |
| Pressed  | `--cp-fill-secondary-pressed` (picked: `--cp-accent-surface-strong`) on `:active`              |
| Focus    | `--cp-focus-ring` 2 px, offset 2 px, on `:focus-visible`                                       |
| Disabled | The real look at `--cp-opacity-disabled`, no pointer                                           |

Height `--cp-control-height-sm` (36), side padding 14, gap 6, pill; a transparent `::after`
extends the target to `--cp-touch-target` (44). Chips are 8 apart and wrap.

## Accessibility and i18n

- Radix ToggleGroup `single` with `role="radiogroup"`, named by the visible label
  (`aria-labelledby`): each chip is a native `<button role="radio">` with `aria-checked`. Tab
  enters the group (on the picked chip, else the first), the arrows move between chips, Enter or
  Space picks. A picked chip stays picked when pressed again, as a radio.
- Icons are decorative (`aria-hidden`); the name is the translated label.
- A non-empty `hint` renders under the chips and describes the group (`aria-describedby`); Edit
  group passes `group:modal.type.editNote`, New group passes none.
- Names: `group:types.<key>`; the name hints of New group: `group:modal.type.hints.<key>`; labels:
  `group:modal.type.label` and `group:modal.type.editLabel` (`GROUP_TYPE_KEYS` gives `<key>`).
- Nothing takes the focus when the form opens (no keyboard opens by itself).

## Example

```tsx
import { GroupTypePicker } from 'components/group-type-picker';

<GroupTypePicker
    label={t('modal.type.label')}
    value={groupType}
    disabled={isSaving}
    onValueChange={setGroupType}
/>;
```

## Platform mapping

Overview board row "Type chips, single select":

| Platform | Component                                              |
| -------- | ------------------------------------------------------ |
| Web (M3) | Filter chips, single-select                            |
| Android  | M3 filter chips, single-select                         |
| iOS HIG  | Toggle-button group or inline Picker (no chips on iOS) |

Same order and icons on every platform; none preselected on New group.
