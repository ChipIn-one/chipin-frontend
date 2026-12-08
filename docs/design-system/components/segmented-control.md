# SegmentedControl

`import { SegmentedControl } from 'basics/SegmentedControl';` (named export; type
`SegmentedControlItem` is exported too).

## Purpose

A Radix segmented control built from an `items` list, in the Field family look (#1009,
Comp-Inputs board "SegmentedControl"): 40 high, 2-3 options.

## When to use

- Switching between two or three views or modes of the same content ("I paid / They paid",
  "Month / Year"). A filter of a list (debt, activity type, currency) is a
  [FilterChip](filter-chip.md) row (#1013).
- Four or more options become a radio list ([ListRow](list-row.md) with `RowRadio`). One
  exception: the four short split methods of [SplitEditor](split-editor.md) ("Equally · Amounts ·
  Percent · Shares", owner-approved for #469) are a `fill` segmented control, which fits EN and
  RU at 320 (size-1 font in a four-segment control below 372px) and keeps the people and the total
  on one screen.
  Group sections (Expenses, Balances, Members) are tabs, never a segmented control.
- A choice that is a form value with descriptions: a radio list ([ListRow](list-row.md) with
  `RowRadio`). Many options or a long list: [Select](select.md). An actions menu:
  [Dropdown](dropdown.md).

## Props

Source: [`basics/SegmentedControl.tsx`](../../../apps/app/src/basics/SegmentedControl.tsx). Plus
Radix `SegmentedControl.Root` props (`value`, `defaultValue`, `onValueChange`, `radius`, …).

| Prop    | Type                                    | Default  | Description                                 |
| ------- | --------------------------------------- | -------- | ------------------------------------------- |
| `items` | `{ value: string; label: ReactNode }[]` | required | Segments, keyed by value                    |
| `size`  | Radix `SegmentedControl.Root` `size`    | `'3'`    | Radix size; the DS look is 40 at every size |
| `fill`  | `boolean`                               | `false`  | Fill the container width                    |

Use `fill` when the control must fit a narrow container or column: it takes the full width, keeps
equal-width cells (the Radix indicator needs them), uses compact label padding and drops to the
size-1 font with the smallest padding when a cell gets under ~93px (below a 280px wide control
with two or three segments, below 372px with four), and clips over-long labels with an ellipsis
(ChipIn-one/chipin-frontend#969). The four split methods at 320 (a 288 sheet body, 72px cells)
take the size-1 font, so "Поровну", "Процент" and "Amounts" fit whole. At 200% text a label may
still end in an ellipsis; the help line under the control says what the selected method does
(#469). The parent must give it a definite width (a block container):
inline-size containment gives it zero intrinsic width in a shrink-to-fit parent.

## States

- Default: the secondary fill (`--cp-fill-secondary`), labels in the label role and
  `--cp-text-secondary`; 40 (`--cp-space-7`) on every breakpoint.
- Selected: mandatory; one segment (controlled `value` or `defaultValue`) on a
  `--cp-surface-card` pill inset 3 with `--cp-elevation-1`, its label `--cp-text-primary`.
- Focus: the T9 ring inset on the segment (`--cp-focus-ring`, `--cp-focus-ring-offset-inset`).
- Disabled: Radix `disabled` on the root (passed through the rest props) disables the whole
  control at `--cp-opacity-disabled`; single items cannot be disabled (Radix forces them on).
- Loading, empty, error: n/a; do not render it with no items.

## Accessibility and i18n

- Roles and keyboard come from Radix `SegmentedControl`. Pass `aria-label` through the Root props
  when no visible label names the control.
- Labels are `ReactNode`; icon-only labels need their own accessible text.
- i18n: none; pass translated `label`s.
- A `fill` label that is not plain text (an icon + text in a flex) gives its text its own ellipsis
  element: the basics guard on the label spans clips only inline text (ChipIn-one/chipin-frontend#316).

## Platform mapping

| ChipIn           | Material 3 / Android | iOS               | Flutter                            |
| ---------------- | -------------------- | ----------------- | ---------------------------------- |
| SegmentedControl | Segmented button     | Segmented control | `CupertinoSlidingSegmentedControl` |

Max 3 options; one look on both platforms.

## Example

```tsx
import { SegmentedControl } from 'basics/SegmentedControl';

<SegmentedControl
    aria-label={filterLabel}
    value={view}
    onValueChange={setView}
    items={[
        { value: 'all', label: allLabel },
        { value: 'settled', label: settledLabel },
    ]}
/>;
```

No gallery anchor: ds-gallery was removed (D33, ChipIn-one/chipin-frontend#830).
