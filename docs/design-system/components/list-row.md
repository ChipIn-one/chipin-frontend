# ListRow, List, SectionHeader and row controls

`import { List, ListRow, ListSection, ListSections, SectionHeader } from 'basics/list';`
(named exports; also `ListRowSkeleton`, `RowAmount`, `RowValue`, `RowCheck`, `RowCheckbox`,
`RowRadio`, `RowSwitch`; types `ListRowProps`, `ListRowContentProps`, `RowAmountTone`).

## Purpose

One list row and the grouped inset list it sits in (ChipIn-one/chipin-frontend#1008, Comp-Lists
board: ListRow variants and states, List + SectionHeader). Rows replace card stacks: a white list
(card surface) on the grey page with a 1px `--cp-border-default` ring (surface B, #1180), 48 / 64
px rows with hairlines between them.

## When to use

- Any list of people, settings, actions or debts: `ListRow` inside a `List`, under a
  `SectionHeader`. For people, groups, expenses and payments use the recipes in
  [list-rows.md](list-rows.md); for a picker trigger use [PickerRow](picker-row.md).
- A setting with a checkbox, a radio or a switch: `ListRow as="label"` with `RowCheckbox`,
  `RowRadio` or `RowSwitch` as `trailing`; the whole row is the tap target.
- Not for the dashboard group cards and the group expense feed yet (later screen Issues), and
  never inside a `Card`: the `List` is the card.

## Props

Source: [`basics/list/ListRow.tsx`](../../../apps/app/src/basics/list/ListRow.tsx),
[`List.tsx`](../../../apps/app/src/basics/list/List.tsx),
[`RowControls.tsx`](../../../apps/app/src/basics/list/RowControls.tsx),
[`RowParts.tsx`](../../../apps/app/src/basics/list/RowParts.tsx).

`ListRow`:

| Prop             | Type                                            | Default                     | Description                                                                      |
| ---------------- | ----------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------- |
| `as`             | `'div' \| 'button' \| 'a' \| 'link' \| 'label'` | `'div'`                     | Static row, action, `href` link, router `Link` (`to`), row around a control      |
| `title`          | `ReactNode`                                     | required                    | Primary text (body, medium; truncated); names a trailing control                 |
| `titleWeight`    | `'medium' \| 'regular'`                         | `'medium'`                  | `regular` for settings and pickers                                               |
| `titleAddon`     | `ReactNode`                                     | —                           | Badges after the title ("Owner", "You")                                          |
| `isTitleWrapped` | `boolean`                                       | `false`                     | A long sentence title wraps instead of truncating                                |
| `description`    | `ReactNode`                                     | —                           | Secondary line (body-sm, secondary text); describes a trailing control           |
| `leading`        | `ReactNode`                                     | —                           | Avatar (40, or 32 in a 48 row), icon tile, or nothing                            |
| `trailing`       | `ReactNode`                                     | check when selected         | `RowAmount`, `RowValue`, a control, a `Badge` or a button                        |
| `height`         | `'single' \| 'double'`                          | `double` with a description | 48 (`--cp-row-height`) or 64 (`--cp-row-height-2`: two lines or a 40 avatar)     |
| `isSelected`     | `boolean`                                       | `false`                     | Accent subtle fill and a trailing check in accent text                           |
| `isDisabled`     | `boolean`                                       | `false`                     | 40 % opacity; a button is `disabled`, a link `aria-disabled` and untabbable      |
| element props    | the props of the element chosen by `as`         | —                           | `onClick`, `href`, `to`, `ref`, `aria-*`; a `button` defaults to `type="button"` |

- `List`: `dividerInset` `'default'` (hairline from 16) or `'leading'` (from 68, for rows with a
  40 leading); every `div` prop.
- `SectionHeader`: `title`, `as` (`h3` by default, `h2`/`h4`), `action` (icon buttons, each with a
  translated name), `total` (an `Amount`, caption, tabular), `id`.
- `ListSection` (a `section`: header + list) and `ListSections` (stacks sections 24 apart).
- `RowValue`: trailing value in secondary text; `hasChevron`, `isInvalid` (danger text).
- `RowAmount`: `amount` (an `Amount`), `word` (the direction words), `tone`
  `'owed' | 'owing' | 'settled' | 'neutral'`. The debt tones are only for the viewer's own debts.
- `RowCheckbox`, `RowSwitch`: `checked`, `onCheckedChange`, `disabled`; `RowSwitch` also takes
  `tone` (`'accent'` by default, `'solo'` for a Solo setting: `--cp-mode-solo-solid` when on).
  `RowRadio`: `checked`, `name`, `value`, `onChecked`, `disabled`. Other `input` props pass
  through.
- The secondary line is a `div`, so it may hold block content (a `BalanceText`).
- `ListRowSkeleton`: `hasLeading`, `hasDescription`.

## States

- Default, hover (only under `@media (hover: hover)`, `--cp-fill-hover`), pressed (`:active`,
  `--cp-fill-pressed`), selected (`--cp-accent-surface-subtle` and a check in
  `--cp-accent-text`), disabled (`--cp-opacity-disabled`), focus (`:focus-visible`, or a focused
  control inside: `--cp-focus-ring` with `--cp-focus-ring-offset-inset`, rounded to
  `--cp-radius-card`), skeleton (`ListRowSkeleton`, hidden from assistive technology).
- A label row whose control is disabled (its own `disabled` or a disabled `fieldset`, such as
  `OnlineOnlyGroup` offline) takes no hover or pressed fill.
- Switch: 44 x 26 (a literal 44, the thumb travels 18), `--cp-accent-solid` when on, `--cp-border-control` track when off, a white
  thumb (`--cp-media-on`) without an icon. Checkbox and radio: 22, `--cp-border-control` off,
  accent when on.
- Empty, error: the screen's own states ([patterns/states.md](../patterns/states.md)).

## Accessibility and i18n

- Native elements only: `button`, `a`, `label` with a real `input` (checkbox, radio, or checkbox
  with `role="switch"` and `aria-checked`). No clickable `div`.
- A trailing control is named by the row title (`aria-labelledby`) and described by the secondary
  line (`aria-describedby`); the whole row toggles it.
- Every row is at least 48 high; no hit area under 44 (the switch is 44 wide). No hover-only
  behaviour.
- i18n: none inside; pass translated `title`, `description`, badges and words.

## Platform mapping

| ChipIn                       | Material 3 / Android            | iOS                                 | Flutter                                                                  |
| ---------------------------- | ------------------------------- | ----------------------------------- | ------------------------------------------------------------------------ |
| ListRow                      | List item (1-line, 2-line)      | List row                            | `ListTile`                                                               |
| grouped List + SectionHeader | List + subheader (custom inset) | Inset grouped list + section header | `CupertinoListSection.insetGrouped`                                      |
| RowCheckbox                  | Checkbox                        | custom (iPhone has no checkbox)     | `CheckboxListTile`                                                       |
| RowRadio                     | Radio button                    | Checkmark row; ChipIn draws a radio | `RadioListTile` with `controlAffinity: ListTileControlAffinity.trailing` |
| RowSwitch                    | Switch (no thumb icon)          | Toggle (accent, not green)          | `CupertinoSwitch` (accent track) in a `ListTile`                         |

The circle of a radio sits at the row end on every platform; nothing depends on hover.

## Example

```tsx
import { List, ListRow, ListSection, RowSwitch, RowValue, SectionHeader } from 'basics/list';

<ListSection>
    <SectionHeader title={t('settings.title')} />
    <List>
        <ListRow
            as="link"
            to={ROUTES.language}
            titleWeight="regular"
            title={t('settings.language')}
            trailing={<RowValue hasChevron>{languageName}</RowValue>}
        />
        <ListRow
            as="label"
            titleWeight="regular"
            title={t('settings.weeklySummary')}
            description={t('settings.weeklySummaryHint')}
            trailing={<RowSwitch checked={isOn} onCheckedChange={setIsOn} />}
        />
    </List>
</ListSection>;
```
