# Forms: fields, buttons, modals and confirmations

How ChipIn takes input. Paths are inside `apps/app/src`; money fields follow
[money.md](money.md#input-goes-through-amountinput). Component cards: [TextInput](../components/text-input.md), [AmountInput](../components/amount-input.md), [Select](../components/select.md), [SegmentedControl](../components/segmented-control.md), [Dropdown](../components/dropdown.md).

## Field set

Use these; a new field type is added here first:

| Input                 | Component                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Text, one line        | `TextInput` (`basics`)                                                                                                              |
| Text, several lines   | `TextArea` (`basics`)                                                                                                               |
| Money                 | `AmountInput` (`basics`)                                                                                                            |
| One of a short list   | `SegmentedControl` (`basics/SegmentedControl`)                                                                                      |
| One of a few, rich    | `RadioCards` (`basics`), options with a title and a description                                                                     |
| One of a long list    | `Select` (`basics/Select`); searchable: `SearchSelect` (`components/search-select`), `CurrencySelect` (`components/CurrencySelect`) |
| Search box            | Radix `TextField.Root` with a search icon slot and a translated `aria-label` (`GroupsCards`, `SearchSelect`)                        |
| Date                  | Radix `TextField.Root` with a visible label (`ExpenseDateField`)                                                                    |
| Yes/no, several picks | Radix `Checkbox` (as in the expense participants list)                                                                              |
| On/off setting        | `RowSwitch` in a `ListRow` label row ([list-row](../components/list-row.md))                                                        |

- A field that none of these covers: extend the nearest basic, then add it to
  [components.md](../components.md).

## Label above, error below

- Every field has a visible label above it, tied to the control (`TextInput`/`TextArea` render a
  `<label htmlFor>` from their `label` prop). A placeholder is never the label. A search box is
  the one exception: its icon and `aria-label` name it.
- Help text goes in `description` (under the label in `TextInput`, beside it in `TextArea`); it is
  linked by `aria-describedby`.
- The control's `aria-invalid` follows its validity from the first render. The validation text
  (only when `validationMessage` is passed) shows after the field is touched (on blur), below the
  field, in `PROP_COLOR.danger` with `role="alert"`. It comes from i18n.
- The label stays; the message never replaces it. `aria-describedby` lists the description and the
  message ids, only those shown (`TextInput`, `TextArea`, `SettlementAmountField`,
  `ExpenseAmountFields`).
- `ExpenseAmountFields` shows the expense's "amount greater than zero" blocker below the amount
  field from the first render, as the form-level blocker message did (KB EXP-064: one visible
  explanation while save is disabled); `ExpenseButtons` leaves that blocker out of its form-level
  status, which keeps every other blocker. Because it is visible from open, it sits in an
  always-mounted `aria-live="polite"` `aria-atomic` region, not `role="alert"`: an alert would be
  announced assertively as the dialog mounts and again with the autofocused input.
- `SettlementAmountField` has no `role="alert"`; fix when touched.

- Required fields pass `isRequired` to the basic, which sets `required` and checks for an empty
  value.

Today the expense description field (`expense-amount-fields`) has only a placeholder and an
`aria-label`, no visible label, and `FriendsSearchBar` (`pages/friends-page`) has no `aria-label`,
only a placeholder; fix them when touched.

## Buttons

Buttons are the DS `Button` (`basics/buttons`, [button.md](../components/button.md)).

- One primary per form: the submit is `variant="primary"` (`type="submit"` where the form submits),
  named with the verb of the result ("Create group", "Save", "Settle up").
  [principles.md](../principles.md) 3 applies inside modals too.
- No Cancel where a close control exists (#1010): Dialog, Sheet and FullScreenTask close with the
  X. Only a confirmation has Cancel (`ConfirmSheet`, tertiary, under the action on phone).
- `destructive` only on the confirm button of a destructive confirmation (`ConfirmSheet` /
  `BaseAlertDialog`, see below), never as a form submit.
- The primary is `disabled` while the form is invalid (today's rule, KB EXP-064) and shows
  `loading` while it saves; loading keeps the focus (`aria-busy`, `aria-disabled`, no native
  `disabled`). Do not hide it. #1025 later changes the invalid case: the primary stays enabled and
  the errors show on submit.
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
- `BaseModal` (`components/modals`) is only an adapter over `Dialog` for `InviteQRModal` until
  #1036; do not use it in new code.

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
- Controls use Radix `size="3"` in modal forms, so the tap target stays large.
- The keyboard type matches the data: `inputMode="decimal"` for money comes from `AmountInput`.

## Forbidden

- A raw `<input>`, `<select>` or `<textarea>` in product UI, or a Radix `TextField` without a
  visible label (search boxes aside).
- Two primary buttons in one form, or a primary button named with a noun.
- A second overlay or `Dialog.Root` opened from inside a modal step (the discard confirm of a
  `dirty` overlay aside).
- A Cancel button next to a close control.
- A destructive action without `AlertDialog`.
- Side-by-side fields on phones (amount + currency aside).
