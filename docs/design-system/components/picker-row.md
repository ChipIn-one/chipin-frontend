# PickerRow

`import { PickerRow } from 'basics/list';` (named export; type `PickerRowProps`).

## Purpose

A list row that opens a picker (ChipIn-one/chipin-frontend#1008, Comp-Inputs board "PickerRow"):
leading icon or avatar, label, value, chevron; 48 high. It replaces the select triggers: `Select`
with `trigger="picker"`, the default triggers of `CurrencyCombobox`, `CategoryCombobox` and
`LanguageSelector`, and the expense payer, category, currency and group pickers
(`ExpensePickerRow`).

## When to use

- Picking one value from a list, as a row of a `List` ([list-row.md](list-row.md)).
- A searchable list opens from it as a [Combobox](combobox.md) (a Sheet on phone, a Dialog from
  `sm`, #1014); a short fixed list as the Radix `Select` content.
- A value that is typed (an amount, a name): a field ([field.md](field.md)), not a picker.

## Props

Source: [`basics/list/PickerRow.tsx`](../../../apps/app/src/basics/list/PickerRow.tsx). Every
other `button` prop and the `ref` pass through.

| Prop          | Type        | Default  | Description                                                  |
| ------------- | ----------- | -------- | ------------------------------------------------------------ |
| `label`       | `ReactNode` | required | What is picked ("Paid by", "Category")                       |
| `value`       | `ReactNode` | —        | The picked value, secondary text                             |
| `placeholder` | `ReactNode` | —        | Shown when `value` is empty                                  |
| `leading`     | `ReactNode` | —        | A 32 icon tile (`Avatar size="2"`) or avatar                 |
| `isInvalid`   | `boolean`   | `false`  | Danger value text and `aria-invalid`; message under the list |
| `isLoading`   | `boolean`   | `false`  | A spinner in place of the value, `aria-busy`, disabled       |
| `disabled`    | `boolean`   | —        | Disabled button (40 %); a Radix trigger's `disabled` is kept |

`Select` adds `trigger` (`'default' | 'picker'`), `pickerLabel`, `pickerLeading`, `isInvalid`
and `isDisabled` ([select.md](select.md)). In picker mode its list opens as a popover under the
row (`position="popper"`, 4 apart): the item-aligned position needs a `Select.Value`.

## States

Default, pressed (`--cp-fill-pressed`), hover (pointer only), focus (inset ring), disabled,
invalid (`--cp-status-danger-text` value), loading. Empty: `placeholder`.

## Accessibility and i18n

- A real `button`; as a Radix `Select.Trigger asChild` it is a `combobox`. Its name is the label
  and the value (`aria-labelledby`), unless the caller passes `aria-label` or `aria-labelledby`.
- It spreads every prop and the `ref`, so `Select.Trigger asChild` and `Popover.Trigger` (in
  `Dialog.Trigger` (in `Combobox`) work on it; `aria-describedby` from the caller is kept (the
  currency source note).
- Touch target: the row, 48 high.
- i18n: none inside; pass translated `label`, `value` and `placeholder`.

## Platform mapping

| ChipIn    | Material 3 / Android          | iOS                                | Flutter                             |
| --------- | ----------------------------- | ---------------------------------- | ----------------------------------- |
| PickerRow | List item with trailing value | Picker row (navigation link style) | `ListTile` + `showModalBottomSheet` |

No native `<select>` on phone; nothing depends on hover.

## Example

```tsx
import { List } from 'basics/list';
import { Select } from 'basics/Select';

<List>
    <Select
        trigger="picker"
        pickerLabel={t('expenses.modal.split.title')}
        items={splitItems}
        value={splitType}
        onChange={setSplitType}
    />
</List>;
```
