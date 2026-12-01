# SplitEditor

`import { SplitEditor, SplitEditorRow, SplitProgress } from 'basics/split-editor';` (named exports;
also types `SplitEditorProps`, `SplitEditorMethod`, `SplitEditorRowProps`, `SplitEditorField`,
`SplitEditorInclude`, `SplitProgressProps`, `SplitProgressState`).

## Purpose

The money editor of a split (ChipIn-one/chipin-frontend#1012, Comp-Lists board "SplitEditor:
progress" and "SplitEditor: Percent and Shares", Flow-AddExpense-Phone c): the method (Equally,
Amounts, Percent, Shares) as a radio list, one row per person with the computed share and the
method's field, and a progress line under the list that says whether the split adds up. Amounts and
remainders always carry the currency code. It replaced `ExpenseSplitModeControl`,
`SplitTypeHeader`, `ExpenseUsersList` and `ExpenseInputActions` in Add expense.

## When to use

- The split of an expense (Add expense and Edit expense,
  `features/add-expense/components/expense-split-editor`): the body of the Split sheet that the
  form's "Split" `PickerRow` opens (`expense-split-sheet`, #1080), with one primary Done. In a
  direct expense the "With" row (the friend) opens the same sheet: the include checkbox picks the
  friend.
- Not for a read-only list of shares (the expense details): those are list rows
  ([list-rows.md](list-rows.md)).
- The component holds no money logic: the caller passes the computed shares (`Amount`), the
  values and the progress state from its store.

## Props

Source: [`basics/split-editor/SplitEditor.tsx`](../../../apps/app/src/basics/split-editor/SplitEditor.tsx).

`SplitEditor`:

| Prop                 | Type                             | Default  | Description                                             |
| -------------------- | -------------------------------- | -------- | ------------------------------------------------------- |
| `title`              | `ReactNode`                      | —        | Section title above the method list; none in a sheet    |
| `methodLabel`        | `string`                         | required | Name of the method radio group ("Split method")         |
| `methods`            | `readonly { value: M; label }[]` | required | The methods in order: Equally, Amounts, Percent, Shares |
| `method`             | `M`                              | required | The picked method                                       |
| `onMethodChange`     | `(method: M) => void`            | required | Called with the picked method                           |
| `participantsTitle`  | `ReactNode`                      | required | Visible title that names the people list                |
| `participantsAction` | `ReactNode`                      | —        | One action at the end of that title (Select all)        |
| `progress`           | `ReactNode`                      | —        | The `SplitProgress` under the people list               |
| `children`           | `ReactNode`                      | required | `SplitEditorRow`s                                       |

`SplitEditorRow` (a 64 `ListRow`, avatar 40):

| Prop          | Type                                                              | Description                                                    |
| ------------- | ----------------------------------------------------------------- | -------------------------------------------------------------- |
| `avatar`      | `ReactNode`                                                       | A decorative [`Avatar`](avatar.md) 40                          |
| `name`        | `string`                                                          | The row title                                                  |
| `description` | `ReactNode`                                                       | "You" under the viewer's name                                  |
| `share`       | `ReactNode`                                                       | The computed share, an `Amount` with the code (not in Amounts) |
| `field`       | `{ value, onChange, label, unit, inputMode, width, isDisabled? }` | The method's field; none in Equally                            |
| `include`     | `{ checked, onCheckedChange, label }`                             | The include checkbox; none for a person who cannot be left out |

`field.width`: `amount` (112, the currency code inside) or `compact` (72, "%" or the shares unit
inside). The field is the 44 inline `TextField` with a hidden label ("Alex amount").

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

Rows: default; an excluded person has an unchecked box, a 0 share and a disabled field; the method
row picked has the accent subtle fill. Light and dark come from the roles only.

## Accessibility and i18n

- The methods are native radios in `label` rows (`RowRadio`, named by the row title); the people
  list is a `group` named by its visible title.
- A row without a field is a `label`: a tap anywhere toggles its checkbox. Beside a field the
  checkbox keeps its own 44 x 44 hit area. Every row is 64 high, fields 44.
- The checkbox is named by its own sentence ("Include Alex in split"), the field by a hidden label
  ("Alex amount"); the bar is named (`label`) and described by the caption.
- The caption has no live role: the one blocker message beside the primary announces a failed
  save (KB EXP-064).
- i18n: none inside; the caller passes every text (`group:expenses.modal.split.*`).

## Platform mapping

| Platform | Component                                                            |
| -------- | -------------------------------------------------------------------- |
| Web (M3) | Custom: list items (radio, checkbox, inline field) + linear progress |
| iOS      | Custom: list + progress view                                         |
| Flutter  | `ListView` + `LinearProgressIndicator`                               |

The radio sits at the row end on every platform (`RadioListTile`, trailing); nothing depends on
hover.

## Example

```tsx
import { SplitEditor, SplitEditorRow, SplitProgress } from 'basics/split-editor';

<SplitEditor
    methodLabel={t('expenses.modal.split.method')}
    methods={methods}
    method={splitMode}
    onMethodChange={setSplitMode}
    participantsTitle={t('expenses.modal.split.participants')}
    progress={
        <SplitProgress state="valid" value={100} label={t('expenses.modal.split.totalAssigned')}>
            {caption}
        </SplitProgress>
    }
>
    <SplitEditorRow
        avatar={<Avatar name={member.displayName} src={member.picture} seed={member.id} decorative />}
        name={member.displayName}
        share={<Amount value={share} tokenCode={currency} precision={precision} />}
        include={{ checked, onCheckedChange, label: includeLabel }}
    />
</SplitEditor>;
```
