# Combobox

`import { Combobox } from 'basics/combobox';` (named export; types `ComboboxItem`,
`ComboboxProps`). Domain wrappers: `import { CurrencyCombobox } from 'components/CurrencyCombobox';`,
`import { CategoryCombobox } from 'components/CategoryCombobox';`.

## Purpose

One searchable single-select picker (ChipIn-one/chipin-frontend#1014, Comp-Inputs board "Combobox in
a Sheet"). A [PickerRow](picker-row.md) or the `AmountField` currency chip opens a
[Sheet](overlays.md) titled by what is picked ("Currency"), a Dialog from `sm`: a
[SearchField](field.md) on top (search fill, 8 to the list) and the rows under it. Single select:
picking a row closes the sheet, there is no Done button, and the focus returns to the trigger.

It replaces the earlier popover pickers (the generic, category and currency search selects and the
expense payer and group popovers). Its users: the expense currency, category, payer and group pickers, the amount chip of
Add expense and Settle up, the Settings default currency, default category and interface language.

## When to use

- Picking one value from a list long enough to search (currencies, categories, members, groups).
- A short fixed list (a split type): [Select](select.md); two or three always-visible options:
  [SegmentedControl](segmented-control.md). Several picks: checkboxes in a list.

## Props

Source: [`basics/combobox/Combobox.tsx`](../../../apps/app/src/basics/combobox/Combobox.tsx).

| Prop            | Type                        | Default  | Description                                                                         |
| --------------- | --------------------------- | -------- | ----------------------------------------------------------------------------------- |
| `title`         | `string`                    | required | The sheet title and the listbox name ("Currency")                                   |
| `trigger`       | `ReactElement`              | required | A `PickerRow` or the chip; spreads props and `ref` (Radix `Dialog.Trigger asChild`) |
| `items`         | `ComboboxItem[]`            | required | The rows, in order                                                                  |
| `value`         | `string`                    | —        | The picked value: its row is selected with a trailing check                         |
| `onChange`      | `(value: string) => void`   | required | Called with the picked value; the sheet then closes                                 |
| `searchLabel`   | `string`                    | required | The search box name and placeholder ("Search currencies")                           |
| `noResultsText` | `(query: string) => string` | required | The one no-results line: `No currencies match "xyz"`                                |
| `emptyText`     | `string`                    | required | Shown when `items` is empty and nothing is typed                                    |
| `recentValues`  | `readonly string[]`         | `[]`     | Shown first under "Recent" while the search is empty; unknown or repeated dropped   |
| `allLabel`      | `string`                    | —        | The title of the full list under Recent ("All currencies"); only with Recent        |
| `recentLabel`   | `string`                    | `Recent` | The title of the `recentValues` section (KB USR-112: "Suggested")                   |
| `subtitle`      | `string`                    | —        | The Sheet's helper line under the title (KB USR-119: "Who paid the bill?")          |
| `headerAction`  | `ReactNode`                 | —        | The Sheet's icon button before the title (KB USR-118: the help ⓘ)                   |

`ComboboxItem`: `value`, `label` (the row title; searched and highlighted), `detail?` (the trailing
value in secondary text; searched and highlighted; `CurrencyCombobox` omits it when the name is the
code, as BTC), `leading?` (an icon tile, icon or avatar),
`searchFields?` (more text the search matches but the row does not show, a subcategory's parent
category), `lang?` (the row language), `isIndented?` (a child row, one level in; only in the full
list, Recent and results are flat).

Recent is not stored: each caller passes it.

| Caller                                              | Recent                                      |
| --------------------------------------------------- | ------------------------------------------- |
| `CurrencyCombobox` (expense row and chip, Settings) | the picked currency, the user's default one |
| `CurrencyCombobox` with `codes` (Settle up chip)    | none: the debt currencies only              |
| `CurrencyCombobox` with `suggested` (first run)     | the suggested currency, under "Suggested"   |
| `CategoryCombobox` (expense row, Settings)          | the picked category, the user's default one |
| `ExpensePayerCombobox`                              | the payer, then the user                    |
| `ExpenseGroupCombobox`                              | the picked group                            |
| `LanguageSelector`                                  | none (two languages)                        |

`CurrencyCombobox`: `value`, `onChange`, `codes?` (the list; the currencies with a rate by default;
a given list has no Recent), `trigger?` (the chip), `label?`, `leading?`, `isLoading?`, `suggested?`
(KB USR-112, first-run step 1: Recent becomes "Suggested" with that currency only); rows are the
code with the currency name as the trailing value, the default row shows "USD - US Dollar".
`CategoryCombobox`: `value`, `onChange`, `renderTrigger?(item)`, `label?`, `leading?`,
`isLoading?`, `isDisabled?`.

## States

- Empty search: Recent (a `SectionHeader`) and then "All …" when Recent has rows; otherwise one
  list without headers.
- Results: while typing, one list of the items whose label, detail or search fields contain every
  typed word; the matched parts are bold (`<mark>`, no fill, the row's color). The first match is
  active.
- No results: one centred secondary body-sm line, `role="status"`; no illustration.
- Selected: the picked row has the selected fill and a trailing check in accent text,
  `aria-selected="true"`. While the search is empty the picked item shows in both Recent and All
  (as drawn on the board), and both rows are selected (`aria-selected="true"`, check).
- Empty list: `emptyText` in the same line (required, so no caller shows a blank sheet). The line
  is one always-mounted `role="status"` region, visually hidden while empty, so its text is
  announced. Loading and disabled are the trigger's
  ([PickerRow](picker-row.md) `isLoading`, `disabled`).

## Accessibility and i18n

- The search box is a `combobox` (`aria-expanded`, `aria-autocomplete="list"`, `aria-controls` the
  listbox, `aria-activedescendant` the active row). It never takes the focus as the sheet opens
  (#1123): the keyboard opens on a tap on the box, and Tab reaches it from the close control. The rows
  are the `option`s of one `listbox` named by the title; Recent and All are its `group`s, named by
  their section headers. The rows are native buttons out of the tab order: the focus stays in the
  box.
- Keyboard: ArrowDown / ArrowUp move the active row, Home / End too while the box is empty (with
  text they move the caret), Enter picks it, Escape closes the sheet without a pick. The focus
  returns to the trigger after a pick and after Escape, close, scrim or swipe.
- Touch targets: rows 48 (`--cp-row-height`); the clear button and the close control 44.
- Tokens only: the search fill (T5b), scrim and elevation (T8) come from the Field and Sheet; the
  active row takes `--cp-fill-hover`, the check `--cp-accent-text`.
- i18n: "Recent" is `common:combobox.recent`; the caller passes the translated title, search label,
  no-results line, empty text and "All …" title.

## Platform mapping

| ChipIn           | Material 3 / Android                | iOS                        | Flutter                                           |
| ---------------- | ----------------------------------- | -------------------------- | ------------------------------------------------- |
| Combobox (Sheet) | Search view in a modal bottom sheet | Searchable list in a sheet | `showModalBottomSheet` + `SearchBar` + `ListView` |

Phone = Sheet; from `sm` the same tree is a Dialog (one code path). No native `<select>`.

## Example

```tsx
import { Combobox } from 'basics/combobox';
import { PickerRow } from 'basics/list';

<Combobox
    title={t('common:fields.currency')}
    trigger={<PickerRow label={t('common:fields.currency')} value={currency} />}
    items={codes.map(code => ({ value: code, label: code, detail: t(`currencies:${code}`) }))}
    value={currency}
    onChange={setCurrency}
    searchLabel={t('currencies:searchPlaceholder')}
    noResultsText={query => t('currencies:noMatch', { query })}
    recentValues={[currency, defaultCurrency]}
    allLabel={t('currencies:all')}
/>;
```
