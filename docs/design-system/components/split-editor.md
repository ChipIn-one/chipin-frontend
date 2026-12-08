# SplitEditor

`import { SplitEditor, SplitEditorRow, SplitProgress } from 'basics/split-editor';` (named exports;
also types `SplitEditorProps`, `SplitEditorMethod`, `SplitEditorRowProps`, `SplitEditorField`,
`SplitEditorInclude`, `SplitProgressProps`, `SplitProgressState`).

## Purpose

The money editor of a split (ChipIn-one/chipin-frontend#1012; one editor since #469, Design
`#page-i469`): the method (Equally, Amounts, Percent, Shares) as a segmented control with one line
of help, then one list of people in fixed columns (tick · person · money), and a progress line
that says whether the split adds up, pinned above the primary. Amounts and remainders always carry
the currency code. It replaced `ExpenseSplitModeControl`, `SplitTypeHeader`, `ExpenseUsersList`
and `ExpenseInputActions` in Add expense.

## When to use

- The split of an expense (Add expense and Edit expense,
  `features/add-expense/components/expense-split-editor`): the body of the Split sheet that the
  form's "Split" `PickerRow` opens (`expense-split-sheet`, #1080), with one primary Done and the
  `SplitProgress` in the `StickyActionBar` `summary` above it. In a direct expense the "With" row
  (the friend) opens the same sheet: the include checkbox picks the friend.
- Not for a read-only list of shares (the expense details): those are list rows
  ([list-rows.md](list-rows.md)).
- The component holds no money logic: the caller passes the computed shares (`Amount`), the
  values and the progress state from its store.

## Props

Source: [`basics/split-editor/SplitEditor.tsx`](../../../apps/app/src/basics/split-editor/SplitEditor.tsx).

`SplitEditor`:

| Prop                       | Type                             | Default  | Description                                                                    |
| -------------------------- | -------------------------------- | -------- | ------------------------------------------------------------------------------ |
| `methodLabel`              | `string`                         | required | Name of the method radio group ("Split method")                                |
| `methods`                  | `readonly { value: M; label }[]` | required | The methods in order: Equally, Amounts, Percent, Shares                        |
| `method`                   | `M`                              | required | The picked method                                                              |
| `onMethodChange`           | `(method: M) => void`            | required | Called with the picked method                                                  |
| `methodHelp`               | `ReactNode`                      | —        | One line under the method on what it does                                      |
| `participantsTitle`        | `ReactNode`                      | required | Visible title with the count ("Who is in this split · 3 of 4"); names the list |
| `participantsAction`       | `ReactNode`                      | —        | At most one quiet text action in that header (Clear selection, Select all)     |
| `participantsAnnouncement` | `string`                         | —        | A polite, hidden announcement after that action ("Selection cleared")          |
| `children`                 | `ReactNode`                      | required | `SplitEditorRow`s                                                              |

`SplitEditorRow` (tick 44 · avatar 32 · name · money column):

| Prop            | Type                                                 | Description                                                                         |
| --------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `avatar`        | `ReactNode`                                          | A decorative [`Avatar`](avatar.md) 32                                               |
| `name`          | `string`                                             | The row title: two lines, then an ellipsis                                          |
| `description`   | `ReactNode`                                          | "You", "paid", and in Percent and Shares the computed share ("You · paid · 48 USD") |
| `share`         | `ReactNode`                                          | The money column without a field (Equally): the computed share, an `Amount`         |
| `field`         | `{ value, onChange, label, unit, inputMode, width }` | The method's field in the money column; none in Equally                             |
| `include`       | `{ checked, onCheckedChange, label }`                | The include checkbox; none for a person who cannot be left out (the column stays)   |
| `excludedLabel` | `ReactNode`                                          | The money column of a person left out ("Not in split")                              |

`field.width`: `amount` (112, the currency code inside) or `compact` (88, "%" or the shares unit
inside). The money column keeps that width at least and never shrinks; the name takes the rest.
The field is the 44 inline `TextField` with a hidden label ("Alex amount").

`SplitProgress`:

| Prop           | Type                                     | Default  | Description                                      |
| -------------- | ---------------------------------------- | -------- | ------------------------------------------------ |
| `state`        | `'valid' \| 'under' \| 'over' \| 'idle'` | required | See States                                       |
| `value`        | `number`                                 | required | The assigned part, 0..100 (clamped)              |
| `label`        | `string`                                 | required | Name of the progress bar ("Total assigned")      |
| `isErrorShown` | `boolean`                                | `false`  | Under and over in the danger role (after a save) |
| `children`     | `ReactNode`                              | required | The caption                                      |

## States

| State | Bar                                       | Caption                                                                                                |
| ----- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| valid | full, accent                              | check icon in `--cp-status-success-text`; "120 USD of 120 USD · fully split"                           |
| under | the assigned part, accent                 | alert icon; "115 USD of 120 USD · 5 USD left"                                                          |
| over  | full, accent; danger after a save attempt | alert icon; "125 USD of 120 USD · 5 USD over"                                                          |
| idle  | empty                                     | no icon; "0 USD of 30 USD" (no amount yet, or a direct expense that is not exactly you and one friend) |

The caption is secondary text (`--cp-text-secondary`, caption, tabular numbers); under and over
switch to `--cp-status-danger-text`, and the over bar to danger, only after a save attempt
(#1025). The amounts are the exact values (precision 4) of the Amounts blocker message beside the
primary, so both show the same remainder. Percent counts in percent
("95 of 100 % · 5 % left"); Shares is valid with any positive share total and amount ("5 shares · 120 USD of
120 USD · fully split") and under while every share is 0 ("Give at least one person a share").

Rows: default; a person left out has an unchecked box, a grey regular-weight name and "Not in
split" in the money column (no field; the entered value stays in the store). Header action
(group expense): none while everyone is in, "Clear selection" (tertiary text button, no icon)
after someone is left out, "Select all" when nobody is ticked; a direct expense has none. Light
and dark come from the roles only.

## Accessibility and i18n

- The method is a `SegmentedControl` (`fill`) with `role="radiogroup"`, named by `methodLabel`;
  its segments are radios with `aria-checked` (arrows move, Enter or Space picks).
- The people list is a `group` named by its visible title, the count included.
- The row is always a `div`, so the checkbox never remounts on toggle. Without a field, the part
  of the row after the tick is a `label` stretched over the row: a tap anywhere toggles the checkbox. Beside a field the
  checkbox keeps its own 44 x 44 hit area at the row start. Rows are at least 48 high, fields 44.
- The checkbox is named by its own sentence ("Include Alex in split"), the field by a hidden label
  ("Alex amount"); the bar is named (`label`) and described by the caption.
- Clear selection keeps the focus (the button turns into Select all) and announces "Selection
  cleared" in a polite live region; Select all removes the action, so the focus moves to the
  first tick (a checkbox, never a text field).
- No field takes the focus when the sheet opens (AGENTS.md rule 22): the keyboard opens on a tap.
- The caption has no live role: the one blocker message beside the primary announces a failed
  save (KB EXP-064).
- Long names wrap to two lines and end in an ellipsis; the money column never shrinks, so at 320
  and at 200 % text the name never runs under the values.
- i18n: none inside; the caller passes every text (`group:expenses.modal.split.*`).

## Platform mapping

| Platform | Component                                                                                |
| -------- | ---------------------------------------------------------------------------------------- |
| Web (M3) | Segmented button (single select) + list with leading checkbox + sticky bottom area       |
| iOS      | Segmented control + inset grouped list with leading selection + bottom toolbar           |
| Flutter  | `SegmentedButton` + `ListView` (`CheckboxListTile`, leading) + `LinearProgressIndicator` |

The tick sits at the row start on every platform; nothing depends on hover.

## Example

```tsx
import { SplitEditor, SplitEditorRow, SplitProgress } from 'basics/split-editor';
import { StickyActionBar } from 'basics/overlays';

<SplitEditor
    methodLabel={t('expenses.modal.split.method')}
    methods={methods}
    method={splitMode}
    onMethodChange={setSplitMode}
    methodHelp={t('expenses.modal.split.help.equal')}
    participantsTitle={t('expenses.modal.split.participantsCount', { included: 3, total: 4 })}
>
    <SplitEditorRow
        avatar={<Avatar name={member.displayName} src={member.picture} seed={member.id} size={32} decorative />}
        name={member.displayName}
        share={<Amount money={share} tokenCode={currency} precision={precision} />}
        include={{ checked, onCheckedChange, label: includeLabel }}
        excludedLabel={t('expenses.modal.split.notInSplit')}
    />
</SplitEditor>;

<StickyActionBar
    summary={
        <SplitProgress state="valid" value={100} label={t('expenses.modal.split.totalAssigned')}>
            {caption}
        </SplitProgress>
    }
    primary={<Button variant="primary">{t('expenses.modal.split.done')}</Button>}
/>;
```
