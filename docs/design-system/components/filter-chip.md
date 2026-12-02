# FilterChip

`import { FilterChip, FilterChipGroup } from 'basics/filter-chip';` (named exports; also the types
`FilterChipProps`, `FilterChipGroupProps`).

## Purpose

A filter toggle (ChipIn-one/chipin-frontend#1013, Comp-Actions board "FilterChip 36 pill (44
hit)"): a 36 high pill in a 44 hit area that keeps or drops items of the list below it.
`FilterChipGroup` names a row of them as one set. It replaced the secondary buttons with a
selected class of the dashboard debt filter, the activity type `SegmentedControl` and the
friends currency `Dropdown`.

## When to use

- Filtering a list in place: the groups debt filter (All / Owed to you / You owe), the activity
  type filter (All / Expenses / Settlements), the friends currency filter (All / one per
  currency).
- Not a view or mode switch of the same content (a [SegmentedControl](segmented-control.md)),
  not a form value (a radio list), not an action (a [Button](button.md)), never a
  [Badge](badge.md).
- One chip per value plus "All"; the selected chips are the ones whose filter is on. The callers
  today select one at a time.

## Props

Source: [`basics/filter-chip/FilterChip.tsx`](../../../apps/app/src/basics/filter-chip/FilterChip.tsx).

`FilterChip`:

| Prop       | Type        | Default  | Description                                 |
| ---------- | ----------- | -------- | ------------------------------------------- |
| `selected` | `boolean`   | required | The filter is on: `aria-pressed` and accent |
| `count`    | `number`    | —        | Items the filter keeps, after the label     |
| `children` | `ReactNode` | required | The label, from i18n (or a currency code)   |

Every other `<button>` prop goes to the button: `onClick`, `disabled`, `ref` (the groups list
returns focus to "All" after Show all), `className`. `type` is always `button`.

`FilterChipGroup`:

| Prop        | Type        | Default  | Description                           |
| ----------- | ----------- | -------- | ------------------------------------- |
| `label`     | `string`    | required | The translated name of the filter set |
| `children`  | `ReactNode` | required | The chips; 8 apart, they wrap         |
| `className` | `string`    | —        | Caller layout                         |

## States

| State      | Look                                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Default    | `--cp-fill-secondary`, 1 px `--cp-border-default`, label `--cp-type-label` `--cp-text-primary`                                                 |
| Selected   | `--cp-accent-surface`, `--cp-accent-border`, `--cp-accent-text`; `aria-pressed="true"`                                                         |
| With count | Caption medium, tabular, after the label in the label colour (`--cp-text-primary`, accent when selected; secondary text on the fill is 4.32:1) |
| Hover      | `--cp-fill-secondary-hover` and `--cp-border-strong` (selected: `--cp-accent-surface-strong`), only under `(hover: hover)`                     |
| Pressed    | `--cp-fill-secondary-pressed` (selected: `--cp-accent-surface-strong`) on `:active`                                                            |
| Focus      | `--cp-focus-ring` 2 px, offset 2 px, on `:focus-visible`                                                                                       |
| Disabled   | The real look at `--cp-opacity-disabled`, no pointer                                                                                           |

Height `--cp-control-height-sm` (36), side padding 14, gap 6, pill; a transparent `::after`
extends the target to `--cp-touch-target` (44). Loading: a `chip` `SkeletonBlock`
(`GroupsCardsSkeleton`, [skeletons](skeletons.md)).

## Accessibility and i18n

- A native `<button type="button">` with `aria-pressed`: a screen reader says "Owed to you,
  toggle button, pressed". The count is part of the name ("Owes you 3").
- `FilterChipGroup` is `role="group"` named by `label`: `dashboard:groups.filtersLabel`,
  `activity:filtersLabel`, `friends:filter.byCurrencyLabel`.
- The labels come from the caller through i18n.

## Example

```tsx
import { FilterChip, FilterChipGroup } from 'basics/filter-chip';

<FilterChipGroup label={t('groups.filtersLabel')}>
    {filterItems.map(item => (
        <FilterChip
            key={item.value}
            selected={activeFilter === item.value}
            onClick={() => setActiveFilter(item.value)}
        >
            {item.label}
        </FilterChip>
    ))}
</FilterChipGroup>;
```

## Platform mapping

Platforms board row "FilterChip":

| Platform | Component               |
| -------- | ----------------------- |
| Web (M3) | Filter chip             |
| iOS      | Custom (capsule toggle) |
| Flutter  | `FilterChip`            |

36 pill in a 44 hit; selected = accent + `aria-pressed`.
