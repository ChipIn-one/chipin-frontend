# Forms: fields, buttons, modals and confirmations

How ChipIn takes input. Paths are inside `apps/app/src`; money fields follow
[money.md](money.md#input-goes-through-amountinput). Component cards: [Field family](../components/field.md), [TextInput](../components/text-input.md), [AmountInput](../components/amount-input.md), [Select](../components/select.md), [SegmentedControl](../components/segmented-control.md), [Dropdown](../components/dropdown.md).

## Field set

Use these; a new field type is added here first:

| Input                 | Component                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Text, one line        | `TextField` (`basics/field`); existing forms keep `TextInput` (`basics`) until they move                                            |
| Text, several lines   | `TextArea` (`basics/field`); existing forms keep `TextArea` (`basics`) until they move                                              |
| Money                 | `AmountField` (`basics/field`); Settle up keeps `AmountInput` (`basics`) until #1010                                                |
| Photo                 | `PhotoField` (`basics/field`), the group cover                                                                                      |
| One of a short list   | `SegmentedControl` (`basics/SegmentedControl`), 2-3 options; four or more: a radio list in a Sheet                                  |
| One of a few, rich    | `RadioCards` (`basics`), options with a title and a description                                                                     |
| One of a long list    | `Select` (`basics/Select`); searchable: `SearchSelect` (`components/search-select`), `CurrencySelect` (`components/CurrencySelect`) |
| Search box            | `SearchField` (`basics/field`): the 44 pill with a clear button (`GroupsCards`, `SearchSelect`, `FriendsSearchBar`)                 |
| Date                  | Radix `TextField.Root` with a visible label (`ExpenseDateField`)                                                                    |
| Yes/no, several picks | Radix `Checkbox` (as in the expense participants list)                                                                              |
| On/off setting        | `RowSwitch` in a `ListRow` label row ([list-row](../components/list-row.md))                                                        |

- A field that none of these covers: extend the nearest basic, then add it to
  [components.md](../components.md).

## Label above, error below

The Field family ([field.md](../components/field.md), #1009) draws this: label above (label
role), 48 box, hint or error below in caption; the error replaces the hint and carries an alert
icon; the invalid box has a 1.5 `--cp-field-invalid-border`.

### When an error shows (#1025)

- Never on open: a form opens without errors and without `aria-invalid`.
- A field's error shows after the user leaves the field (blur) or after a submit attempt
  (`isSubmitAttempted`), whichever comes first; it goes away as soon as the value is valid.
- The one exception is a limit the user already knows: `AmountField` over its `max` (the debt
  in Settle up) shows the error while typing.
- `useFieldError` (`basics/field`) implements this for custom controls; the Field family
  components use it inside.
- Until #1025 lands in a form, a form-level blocker that keeps the primary disabled may stay
  visible from open (Add expense, KB EXP-064, in a polite region).

- Every field has a visible label above it, tied to the control (the Field family and
  `TextInput`/`TextArea` render a `<label htmlFor>` from their `label` prop). A placeholder is never the label. A search box is
  the one exception: its icon and `aria-label` name it.
- Help text goes in `description` (under the label in `TextInput`, beside it in `TextArea`); it is
  linked by `aria-describedby`.
- Field family: `aria-invalid` is set only while the error shows; the message mounts below the
  field in `--cp-status-danger-text` with `role="alert"`. Legacy `TextInput`/`TextArea`: the
  control's `aria-invalid` follows its validity from the first render and the text (only when
  `validationMessage` is passed) shows after blur, in `PROP_COLOR.danger` with `role="alert"`.
  Messages come from i18n.
- The label stays; the message never replaces it. `aria-describedby` lists the description and the
  message ids, only those shown (`TextInput`, `TextArea`, `SettlementAmountField`,
  `ExpenseAmountFields`).
- `ExpenseAmountFields` shows the expense's "amount greater than zero" blocker below the
  `AmountField` from the first render, as the form-level blocker message did (KB EXP-064: one
  visible explanation while save is disabled; `isErrorVisible`); `ExpenseButtons` leaves that
  blocker out of its form-level status, which keeps every other blocker. Because it is visible
  from open, it sits in an always-mounted `aria-live="polite"` `aria-atomic` region
  (`errorLive="polite"`), not `role="alert"`: an alert would be announced assertively as the
  dialog mounts and again with the autofocused input.
- `SettlementAmountField` has no `role="alert"`; fix when touched.

- Required fields pass `isRequired` to the basic, which sets `required` and checks for an empty
  value.

The expense description field (`expense-amount-fields`) has a visible label since #1009.

## Buttons

Buttons are the DS `Button` (`basics/buttons`, [button.md](../components/button.md)).

- One primary per form: the submit is `variant="primary"` (`type="submit"` where the form submits),
  named with the verb of the result ("Create group", "Save", "Settle up").
  [principles.md](../principles.md) 3 applies inside modals too.
- Cancel is `variant="secondary"` (`OverlayFooter`'s `cancelAction`, the cancel of
  `BaseAlertDialog`).
- `destructive` only on the confirm button of a destructive confirmation (`BaseAlertDialog`, see
  below), never as a form submit.
- The primary is `disabled` while the form is invalid (today's rule, KB EXP-064) and shows
  `loading` while it saves; loading keeps the focus (`aria-busy`, `aria-disabled`, no native
  `disabled`). Do not hide it. #1025 later changes the invalid case: the primary stays enabled and
  the errors show on submit.
- Online-only submits are wrapped in `OnlineOnly` ([states.md](states.md#offline)).
- After a failed submit the form stays open with the user's input; the result goes to a toast
  ([states.md](states.md#toasts)).

## Modals

- A form in a dialog is `BaseModal` with `OverlayBody` for the fields and `OverlayFooter` for the
  buttons (`components/modals`). `OverlayFooter` takes `cancelAction` and `primaryAction`.
- A flow of several steps uses `ModalRouter` inside one `BaseModal`: each step is content, never a
  second dialog. Rules: [`docs/architecture/modal-router.md`](../../architecture/modal-router.md).
- Every dialog has a translated title and description: `BaseModal` requires `accessibleDescription`
  and renders `Dialog.Title`/`Dialog.Description`.
- Close is the header close button, Escape or an outside click (where permitted); back inside a
  flow is the header back control (see [hierarchy.md](hierarchy.md#navigation)).

## Destructive actions: `AlertDialog`

- Delete, remove, leave and kick are confirmed in `BaseAlertDialog` (Radix `AlertDialog`), never
  done straight from a button and never in a plain `Dialog`.
- Use a ready one (`RemoveGroupAlertDialog`, `RemoveFriendAlertDialog`,
  `RemoveLedgerEntryAlertDialog`, `LeaveGroupAlertDialog`, `KickGroupMemberAlertDialog`) or add a
  new one on `BaseAlertDialog`. Most live in `components/modals`; `useSignOutConfirm`,
  `AccountSwitchDialog` (`pages/oauth-callback-page`) and `OutboxItemRow` (`features/offline-queue`)
  use it in place.
- The action button says what happens ("Remove group"), with `actionColor={PROP_COLOR.danger}`
  (it renders the `destructive` Button);
  leave and kick use it too ([hierarchy.md](hierarchy.md#button---outcome-map)). Radix
  `AlertDialog` focuses Cancel on open; keep it that way.

## Mobile first

- One column. Fields stack full width; two fields side by side only from `sm` up, through Radix
  responsive props (`{ initial, sm }`). The one pair allowed side by side on phones is an amount
  and its currency ([money.md](money.md#input-goes-through-amountinput)).
- On phones (below `sm`) `BaseModal` fills the screen, the header and footer are sticky, and
  `OverlayFooter` puts the buttons at the bottom in a `1fr 2fr` grid (cancel, then the wider
  primary) above the safe area. A single button takes the full width.
- Fields are 48 (`--cp-control-height`) on phones; 40 (`size="dense"`) only from `md` in dense
  toolbars; inline split amounts at least 44. Radix controls use `size="3"` in modal forms.
- The keyboard type matches the data: `inputMode="decimal"` for money comes from `AmountField`
  (and the legacy `AmountInput`).

## Forbidden

- A raw `<input>`, `<select>` or `<textarea>` in product UI, or a Radix `TextField` without a
  visible label (search boxes aside).
- Two primary buttons in one form, or a primary button named with a noun.
- A second `BaseModal` or `Dialog.Root` opened from inside a modal step.
- A destructive action without `AlertDialog`.
- Side-by-side fields on phones (amount + currency aside).
