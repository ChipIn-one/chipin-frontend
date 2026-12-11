# Field family: Field, TextField, TextArea, SearchField, AmountField, DateField, PhotoField

`import { AmountField, DateField, Field, PhotoField, SearchField, TextArea, TextField } from 'basics/field';`
(named exports; also `FieldBox`, `FIELD_INPUT_CLASS`, `useFieldError`; types `AmountFieldProps`,
`DateFieldProps`, `FieldControlProps`, `FieldErrorOptions`, `FieldProps`, `FieldSize`, `PhotoFieldProps`,
`SearchFieldProps`, `TextAreaProps`, `TextFieldProps`).

## Purpose

One field family for every input (ChipIn-one/chipin-frontend#1009, Comp-Inputs board "Field:
states", "AmountField", "SearchField"; Comp-Overlays board "PhotoField: states"; Platforms board
"f3. DatePicker sheet"): the label above (never floating), a 48 control, the hint, counter or
error below, and a visible invalid state. `SegmentedControl` belongs to the family
([card](segmented-control.md)).

## When to use

- `TextField`: one line of text (group name, description). `TextArea`: several lines (a note).
- `SearchField`: a search box (groups, friends, a searchable select).
- `AmountField`: every new money input. `variant="hero"` for the amount of a form (Add expense,
  Settle up), `variant="inline"` for split rows. The legacy [AmountInput](amount-input.md) stays
  only for Settle up until #1010 moves it here.
- `DateField`: a day (the business date of an expense); never the browser date input.
- `PhotoField`: the group cover at the top of the create-group and group edit forms.
- `Field` + `FieldBox`: a custom control that needs the same label, hint and error.
- Not for picking from a list: [PickerRow](picker-row.md) or [Select](select.md).

## Props

Source: [`basics/field/`](../../../apps/app/src/basics/field/).

`TextField` (plus native `input` props; `TextArea` takes the same, with `textarea` props):

| Prop                | Type                          | Default   | Description                                                                                                                               |
| ------------------- | ----------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `label`             | `ReactNode`                   | required  | Visible `<label htmlFor>` above the control                                                                                               |
| `isLabelHidden`     | `boolean`                     | `false`   | The label is read by assistive technology only (inline split rows)                                                                        |
| `labelPlacement`    | `'above' \| 'side'`           | `'above'` | `side` (GRP-066 desktop settings): label and hint in a left column, the control and its error right; the hint stays while the error shows |
| `describedBy`       | `string`                      | —         | Ids of other texts that describe the control, first in its `aria-describedby` (the offline reason of a form, NET-006)                     |
| `hint`              | `ReactNode`                   | —         | Caption below; `${id}-hint`; the error replaces it while shown                                                                            |
| `error`             | `ReactNode`                   | —         | The validation message; shown after blur or a submit attempt                                                                              |
| `isSubmitAttempted` | `boolean`                     | `false`   | The form was submitted once: the error shows without a blur                                                                               |
| `isErrorVisible`    | `boolean`                     | —         | Overrides the timing (`true` shows now, `false` hides)                                                                                    |
| `errorLive`         | `'alert' \| 'polite'`         | `'alert'` | `polite`: an always-mounted live region (a message shown from open)                                                                       |
| `maxLength`         | `number`                      | —         | With a string `value`, a "12/60" counter in the hint row                                                                                  |
| `hasCounter`        | `boolean`                     | `true`    | Turns the counter off                                                                                                                     |
| `size`              | `'md' \| 'dense' \| 'inline'` | `'md'`    | 48; dense is 40 from `md` only (desktop toolbars); inline 44                                                                              |
| `leading`           | `ReactNode`                   | —         | An icon before the text (`TextField` only)                                                                                                |
| `trailing`          | `ReactNode`                   | —         | A control or unit after the text (`TextField` only)                                                                                       |
| `className`         | `string`                      | —         | Class of the field; `boxClassName` the box; `inputClassName` input                                                                        |

`SearchField` (plus native `input` props): `label` (the translated name, required; no visible
label), `value`, `onValueChange`, `onClear`, `clearLabel` (default "Clear search"),
`boxClassName`, `ref` (the input).

`AmountField` (plus native `input` props except `type`, `inputMode`, `max`):

| Prop                                                                | Type                                | Default                                | Description                                                                          |
| ------------------------------------------------------------------- | ----------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------ |
| `label`                                                             | `ReactNode`                         | required                               | Visible label above; `isLabelHidden` for split rows                                  |
| `value`                                                             | `string`                            | required                               | The amount text with "." ("12.5"); shown with the locale separator                   |
| `onValueChange`                                                     | `(value: string) => void`           | required                               | The next valid text; invalid keystrokes are dropped                                  |
| `currency`                                                          | `string`                            | required                               | The code, always shown (the chip, or after an inline amount)                         |
| `onCurrencyClick`                                                   | `() => void`                        | —                                      | Makes the chip a button with this press handler                                      |
| `renderCurrencyPicker`                                              | `(chip: ReactElement) => ReactNode` | —                                      | Makes the chip a button and renders it as a picker's trigger (see below)             |
| `maxFractionDigits`                                                 | `number \| null`                    | `2`, or the `max` currency minor units | Without `max`: `parseAmountInput` (legacy store path); with `max`: `parseMoneyInput` |
| `variant`                                                           | `'hero' \| 'inline'`                | `'hero'`                               | The 72 box in T6, or the 44 split-row box                                            |
| `max`                                                               | `Money`                             | —                                      | The limit (the debt); over it the error shows while typing                           |
| `renderAmount`                                                      | `(money: Money) => ReactNode`       | with `max`                             | Renders the limit and the remaining amount through `Amount`                          |
| `hint`, `error`, `isSubmitAttempted`, `isErrorVisible`, `errorLive` |                                     |                                        | As `TextField`; the over-limit error and the remaining hint come first               |

Currency chip (#1009): with neither prop the chip is static (one possible currency, as Settle up
with a debt in one currency). To open a picker from it, pass `renderCurrencyPicker` and render the
chip as the `trigger` of a [Combobox](combobox.md) (`CurrencyCombobox`): the chip gets
`aria-haspopup` and `aria-expanded`, the picker opens as a Sheet (a Dialog from `sm`), and its close
gives the focus back to the chip. Add expense renders `CurrencyCombobox` there (the same list and
store setter as its Currency picker row, which stays with its EXP-074 source note); Settle up
renders a `CurrencyCombobox` of the debt currencies (`codes`), and a pick resets the amount to Full. `onCurrencyClick` stays for a plain handler
(say, a Sheet the caller opens itself; the caller then returns the focus to the chip). The chip
hit area is 48 high (the 40 chip with a 4 outset) and at least 96 wide, over the 44 minimum.

`DateField`: `label` (string; also the Sheet title), `value` (`Date | null`, the time is
ignored), `onValueChange(day)` (the picked day at local midnight; the caller keeps its time of
day), `min` and `max` (inclusive; days outside are `aria-disabled`, the chips disabled),
`placeholder`, `hint`, `error`, `isSubmitAttempted`, `isErrorVisible`, `isDisabled`,
`className`.

`PhotoField`: `label`, `previewUrl`, `previewAlt` (translated), `emptyArt` (decorative art that
fills the empty box, a group type's default cover, GRP-019; "Add photo" and its hint then sit on a
card pill at its foot, the picker keeps its name and hint; ignored while there is a `previewUrl`),
`isUploading`, `progress` (0-100),
`error` (an upload error from outside), `onRetry` (Try again re-runs the failed upload; without it
Try again opens the picker), `isDisabled`, `unavailableReasonId` (offline: the actions stay focusable,
`aria-disabled` and described by that note, and do nothing), `ratio` (default `GROUP_COVER_RATIO`,
16:7), `onFileSelect(file | null)` (a file that passed `validateImageFile`: JPEG, PNG or WebP up to
5 MB, `helpers/imageFile.ts`; `null` when a pick was rejected, so the earlier pick is dropped),
`onRemove` (shows Remove), `isLabelHidden` (the label for assistive technology only, where a form
shows it beside the field, GRP-066), `describedBy` (the id of a text beside it that also describes
the picker and Change).

`Field`: `id`, `label`, `isLabelHidden`, `labelPlacement`, `describedBy`, `hint`, `counter`, `error` (shown as given),
`errorLive`, `className`, and `children(control)` that spreads `{ id, aria-describedby,
aria-invalid }` on the control. `FieldBox`: `size`, `shape` (`'pill'` for search),
`isInvalid`, `isDisabled`, `isReadOnly`, `isMultiline`.

`useFieldError({ error, isSubmitAttempted, isErrorVisible })` returns `{ visibleError,
isTouched, markTouched }`; call `markTouched` from `onBlur`.

## States

- Default: the 1 px `--cp-border-field` box (T10) on `--cp-surface-card`, 48
  (`--cp-control-height`, T4), `--cp-radius-control`.
- Focus: one 2 px T9 ring (`--cp-focus-ring`, `--cp-focus-ring-width`) drawn over the border
  and 1 px outside it (offset -1 px, so nothing moves and there is no gap); the border does not
  change on focus. Invalid and read-only fields move the ring just outside the border (offset 0,
  still no gap), so the 1.5 danger border or the dashed border stays fully visible in focus.
  This departs from the Comp-Inputs board's border-plus-ring (owner decision,
  ChipIn-one/chipin-frontend#1072).
- Filled: the text in `--cp-text-primary`; the counter follows the length.
- Invalid: `--cp-field-invalid-border` at 1.5, the error below in `--cp-status-danger-text` with
  a 16 alert icon; it replaces the hint, the counter stays. A hero amount turns danger too.
- Disabled: `--cp-surface-muted` fill and muted text. Read-only: a dashed border, no fill.
- Timing (#1025): never on open. An error shows after the field was blurred once or the form was
  submitted (`isSubmitAttempted`). Exception: `AmountField` over `max` (the limit is known, so
  it shows as you type). Add expense (EXP-064) keeps its primary enabled: a press with a blocker
  sets `isSubmitAttempted`, and the amount error mounts as an alert under the field.
- AmountField with `max`: the field holds currency minor units, so an amount less than one minor
  unit from `max` counts as `max` (a 3.3350 USD debt takes 3.34 with no error and no remaining
  hint); the remaining hint shows only while at least one minor unit remains. A lone "." or ","
  is taken only in a currency with fraction digits (not JPY).
- SearchField: empty, typing, with clear (the 44 clear button shows only with text; clearing
  keeps the focus in the box).
- AmountField: empty (placeholder `0.00` with the locale separator), filled, invalid, disabled;
  the font steps 40/48 up to 8 characters, 32/40 for 9-12, 24/32 from 13 (`data-font-step`),
  never an ellipsis; at most 10 integer digits. The chip is min 88 x 40 with a 48 hit, 12 from
  the amount; the amount is `flex: 1; min-width: 0`, so it never runs under the chip.
- DateField: the 48 box with a calendar icon shows "Today", "Yesterday" or the date (`Intl`,
  day, short month, year); a press opens the Sheet (a Dialog from `sm`): Today and Yesterday
  chips, the month in title-3 with previous and next, the Monday-first grid of 44 targets. The
  picked day has an accent fill, today an accent ring. Picking a day or a chip sets the value and
  closes the Sheet (no Done); the error timing counts a closed Sheet as a blur.
- PhotoField: empty (dashed box, camera tile, "Add photo", the limits caption; the whole box is
  the file input), uploaded (16:7 preview filled, Change and Remove under it), uploading (the
  preview dimmed, progress with percent, no actions), error (a wrong type or size, or `error`:
  the message with its icon and Try again, which opens the picker).

## Accessibility and i18n

- Every control has a `<label htmlFor>` (visible, or hidden for split rows); a search box is
  named by `label` as `aria-label`.
- `aria-describedby` lists the hint id or the error id, only the one shown; `aria-invalid` is
  set only while the error shows. The error mounts in `role="alert"` (announced once), or sits in
  an always-mounted `aria-live="polite"` region with `errorLive="polite"`.
- AmountField: `type="text"`, `inputmode="decimal"`, "." and "," both work, the value shows the
  locale separator; the chip is a button named "Currency: USD, change"
  (`common:field.amount.currency`).
- DateField: the trigger is a button named by the label and the shown value; the calendar is an
  APG grid (`role="grid"`, labelled by the month): one day in the tab order, the focus starts on
  the picked day (else today); arrows move by a day or a week, Home and End to the week's ends,
  Page Up / Page Down by a month (with Shift by a year), Enter or Space picks. The picked day's
  cell has `aria-selected="true"`, today's button `aria-current="date"`; each day is named by its
  full date. Month and weekday names come from `Intl` in the interface language.
- The SearchField clear button and the PhotoField actions are native buttons with translated
  names. The PhotoField file input takes the label and "Add photo" as its name.
- i18n (`common:field.*`): `clearSearch`, `amount.currency`, `amount.overMax` ("Can't be more
  than {amount}"), `amount.remaining` ("Remaining after this: {amount}"), `photo.add`,
  `photo.hint`, `photo.change`, `photo.remove`, `photo.retry`, `photo.uploading`,
  `photo.progress`, `photo.progressLabel`, `photo.errors.*`, `date.today`, `date.yesterday`,
  `date.previousMonth`, `date.nextMonth`. Labels, hints and errors are passed
  translated.

## Platform mapping

| ChipIn           | Material 3 / Android                                | iOS                                    | Flutter                                              |
| ---------------- | --------------------------------------------------- | -------------------------------------- | ---------------------------------------------------- |
| Field, TextField | Filled text field, label above (custom label)       | Text field, label above (custom label) | `TextField` + `InputDecoration`                      |
| TextArea         | Filled text field, multi-line                       | Text view, label above                 | `TextField(maxLines: null)` + `InputDecoration`      |
| SearchField      | Search bar                                          | Search field                           | `SearchBar`                                          |
| AmountField      | custom (outlined text field + trailing assist chip) | custom (amount + currency button)      | `TextField` (decimal keyboard) + suffix `ActionChip` |
| DateField        | Date picker; custom placement: calendar in a sheet  | custom (calendar in a sheet)           | `CalendarDatePicker` in `showModalBottomSheet`       |
| PhotoField       | Image picker field                                  | PhotosPicker / camera                  | `image_picker`                                       |

The PWA opens the OS chooser from the file input; ChipIn draws no chooser of its own.

## Example

```tsx
import { AmountField, TextField } from 'basics/field';
import { Amount } from 'basics';
import { CurrencyCombobox } from 'components/CurrencyCombobox';

<AmountField
    label={t('common:fields.amount')}
    value={amount}
    onValueChange={setAmount}
    currency={currency}
    renderCurrencyPicker={chip => (
        <CurrencyCombobox value={currency} trigger={chip} onChange={setCurrency} />
    )}
    maxFractionDigits={fractionDigits}
    max={debt}
    renderAmount={money => <Amount value={toLegacyAmount(money)} tokenCode={money.currency} />}
    error={isEmpty ? t('settleUp.enterAmount') : undefined}
    isSubmitAttempted={isSubmitAttempted}
/>;

<TextField
    label={t('common:fields.description')}
    hint={t('expenses.descriptionHint')}
    maxLength={60}
    value={description}
    onChange={event => setDescription(event.target.value)}
/>;
```
