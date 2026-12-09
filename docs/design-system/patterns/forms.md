# Forms: fields, buttons, modals and confirmations

How ChipIn takes input. Paths are inside `apps/app/src`; money fields follow
[money.md](money.md#input-goes-through-amountinput). Component cards: [Field family](../components/field.md), [AmountInput](../components/amount-input.md), [Select](../components/select.md), [SegmentedControl](../components/segmented-control.md), [Dropdown](../components/dropdown.md).

## Field set

Use these; a new field type is added here first:

| Input                 | Component                                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Text, one line        | `TextField` (`basics/field`)                                                                                                      |
| Text, several lines   | `TextArea` (`basics/field`)                                                                                                       |
| Money                 | `AmountField` (`basics/field`); Settle up keeps `AmountInput` (`basics`) until #1010                                              |
| Photo                 | `PhotoField` (`basics/field`), the group cover                                                                                    |
| One of a short list   | `SegmentedControl` (`basics/SegmentedControl`), 2-3 options; four or more: a radio list in a Sheet                                |
| One of a long list    | `Select` (`basics/Select`); searchable: `Combobox` (`basics/combobox`), `CurrencyCombobox`, `CategoryCombobox` (`components`)     |
| Search box            | `SearchField` (`basics/field`): the 44 pill with a clear button (`GroupsCards`, `Combobox`, `FriendsSearchBar`)                   |
| Date                  | `DateField` (`basics/field`): a month grid in a Sheet with Today and Yesterday (`ExpenseDateField`); never the browser date input |
| Yes/no, several picks | Radix `Checkbox` (as in the expense participants list)                                                                            |
| On/off setting        | `RowSwitch` in a `ListRow` label row ([list-row](../components/list-row.md))                                                      |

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
- Nothing is announced on open: no `role="alert"` and no filled live region at mount. While
  input blocks the save, the explanation before any interaction is the calm bar hint under the
  dimmed primary (see Buttons), not an error.

- Every field has a visible label above it, tied to the control (the Field family renders a
  `<label htmlFor>` from its `label` prop). A placeholder is never the label. A search box is
  the one exception: its icon and `aria-label` name it.
- Help text goes in `hint` (under the control); it is linked by `aria-describedby`.
- Field family: `aria-invalid` is set only while the error shows; the message mounts below the
  field in `--cp-status-danger-text` with `role="alert"`. Messages come from i18n.
- The label stays; the message never replaces it. `aria-describedby` lists the hint and the
  message ids, only those shown (the Field family, `SettlementAmountField`,
  `ExpenseAmountFields`).
- `ExpenseAmountFields` shows the expense's "amount greater than zero" blocker below the
  `AmountField` on the #1025 timing (after the amount's blur or a press of the primary; the
  store's `isAmountTouched`, so the bar hint gives way to it), mounted with `role="alert"`. It
  takes the place of the EXP-074 currency note, which is the field's hint (one caption slot,
  nothing below moves); the note comes back when the error clears. Before any interaction the
  explanation is the bar hint (KB EXP-064). `ExpenseButtons` leaves that blocker out of its
  form-level status, which keeps every other blocker after a press.
- `SettlementAmountField` has no `role="alert"`; fix when touched.

- Required fields set `required` and pass the "empty" message as `error` while the value is
  blank; the Field family shows it on its #1025 timing.

The expense description field (`expense-amount-fields`) has a visible label since #1009.

## Buttons

Buttons are the DS `Button` (`basics/buttons`, [button.md](../components/button.md)).

- One primary per form: the submit is `variant="primary"` (`type="submit"` where the form submits),
  named with the verb of the result ("Create group", "Save", "Settle up").
  [principles.md](../principles.md) 3 applies inside modals too.
- No Cancel where a close control exists (#1010): Dialog, Sheet and FullScreenTask close with the
  X. Only a confirmation has Cancel (`ConfirmSheet`, tertiary, under the action on phone).
- `destructive` only on the confirm button of a destructive confirmation (`ConfirmSheet` /
  `BaseAlertDialog`, see below), never as a form submit.
- While input blocks the save the primary is `aria-disabled` (dimmed at `--cp-opacity-disabled`,
  still focusable and pressable) with a calm hint in the `StickyActionBar` (`primaryHint`: under
  the primary, left of it from `sm`; secondary caption, no icon, no danger colour, not a live
  region; the primary's `aria-describedby` names it). Every blocker dims it, an unchanged edit
  included ("Make a change to save this expense."); only an unchanged edit opened on a conflict
  draft keeps Save undimmed, with no hint, since its save drops the draft. The hint hides once a
  field error explains the same thing (after the field's blur or a press); the primary's
  `aria-describedby` then names that error (`${id}-error`), so a later press is not silent, and
  the bar keeps the hint's line (`isPrimaryHintReserved`) so the primary does not move under the
  press on phone. A press is a submit attempt: nothing is sent and the focus stays on the
  primary, so the keyboard opens only on the user's tap. The amount (Add expense) and the group
  name (New group) show their error and scroll into view (`scrollIntoView({ block: 'center' })`);
  every other blocker is explained in the polite status line next to the primary, with no
  scroll. Native `disabled` is never used for validation (Tab and screen readers skip it). Add
  expense and New group follow this (#1025, KB EXP-064, GRP-002). The primary shows `loading`
  while it saves; loading keeps the focus (`aria-busy`, `aria-disabled`, no native `disabled`).
  Do not hide it. Offline, the `OnlineOnly` explanation replaces the hint only when the save
  cannot be queued; while the outbox can queue it, the hint stays (KB NET-007).
- Online-only submits are wrapped in `OnlineOnly` ([states.md](states.md#offline)).
- After a failed submit the form stays open with the user's input; the result goes to a toast
  ([states.md](states.md#toasts)).

## Modals

- Overlays are `basics/overlays` ([overlays.md](../components/overlays.md)): a form is a
  `FullScreenTask` (Add expense, New group; a 560 Dialog from `sm`), a pick or a short task a
  `Sheet`, a question a `ConfirmSheet`. The fields go in the body, the one primary in a
  `StickyActionBar` as `footer`. Content that owns the state of both renders them itself with
  `ownBody` (`OverlayScroll` + `StickyActionBar`).
- A form with unsaved input passes `dirty`: close, scrim, Escape and swipe ask to discard.
- A flow of several steps uses `ModalRouter` (one `Sheet`): each step is content, never a second
  overlay. Rules: [`docs/architecture/modal-router.md`](../../architecture/modal-router.md).
- Every overlay has a translated title and description (`title`, `description`).
- Close is the header close button, Escape, the scrim or a swipe (where permitted); back inside a
  flow is the header back control (see [hierarchy.md](hierarchy.md#navigation)).
- `BaseModal` (`components/modals`) is an adapter over `Dialog` with no caller left since #1036
  removed `InviteQRModal`; do not use it in new code.

## Destructive actions: `AlertDialog`

- Delete, remove, leave and kick are confirmed in a `ConfirmSheet` (Radix `AlertDialog`; through
  the `BaseAlertDialog` adapter in `components/modals`), never done straight from a button and
  never in a plain `Dialog`.
- Use a ready one (`RemoveGroupAlertDialog`, `RemoveFriendAlertDialog`,
  `RemoveLedgerEntryAlertDialog`, `LeaveGroupAlertDialog`, `KickGroupMemberAlertDialog`) or add a
  new one on `BaseAlertDialog`. Most live in `components/modals`; `useSignOutConfirm`,
  `AccountSwitchDialog` (`pages/oauth-callback-page`) and `OutboxItemRow` (`features/offline-queue`)
  use it in place.
- The action button says what happens ("Remove group"), with `actionColor={PROP_COLOR.danger}`
  (it renders the `destructive` Button);
  leave and kick use it too ([hierarchy.md](hierarchy.md#button---outcome-map)). The action comes
  first and Cancel stays next to it; while the action runs, Cancel is disabled and nothing
  dismisses it.

## Mobile first

- One column. Fields stack full width; two fields side by side only from `sm` up, through Radix
  responsive props (`{ initial, sm }`). The one pair allowed side by side on phones is an amount
  and its currency ([money.md](money.md#input-goes-through-amountinput)).
- On phones (below `sm`) a `FullScreenTask` fills the screen and a `Sheet` rises from the bottom;
  the `StickyActionBar` holds the one full-width primary above the keyboard and the safe area.
- Fields are 48 (`--cp-control-height`) on phones; 40 (`size="dense"`) only from `md` in dense
  toolbars; inline split amounts at least 44. Radix controls use `size="3"` in modal forms.
- The keyboard type matches the data: `inputMode="decimal"` for money comes from `AmountField`
  (and the legacy `AmountInput`).

## Forbidden

- A raw `<input>`, `<select>` or `<textarea>` in product UI, or a Radix `TextField` without a
  visible label (search boxes aside).
- Two primary buttons in one form, or a primary button named with a noun.
- A second overlay or `Dialog.Root` opened from inside a modal step (the discard confirm of a
  `dirty` overlay aside).
- A Cancel button next to a close control.
- A destructive action without `AlertDialog`.
- Side-by-side fields on phones (amount + currency aside).
