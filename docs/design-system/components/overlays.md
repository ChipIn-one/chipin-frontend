# Overlays: Dialog, Sheet, FullScreenTask, ConfirmSheet, StickyActionBar, Menu and Tooltip

`import { Dialog, Sheet, FullScreenTask, ConfirmSheet, StickyActionBar, Menu, Tooltip, OverlayScroll, OverlayTitle } from 'basics/overlays';`
(named exports; types `DialogProps`, `DialogSize`, `SheetProps`, `FullScreenTaskProps`,
`ConfirmSheetProps`, `ConfirmSheetTone`, `StickyActionBarProps`, `MenuProps`, `MenuItem`,
`TooltipProps`).

The overlay family of the approved design (Comp-Overlays board, ChipIn-one/chipin-frontend#1010),
built on the unstyled Radix Dialog, AlertDialog, DropdownMenu and Tooltip primitives (`radix-ui`)
and styled in CSS Modules from the `--cp-*` roles only. Each overlay is one Radix tree laid out by
media queries: below `sm` (768, `MEDIA_QUERIES.belowSm`) the phone layout,
from `sm` a centred Dialog. Only `Menu` renders a different tree on phone (a Sheet instead of a
popover); it follows the `sm` media query.

The app's overlays use them (phase B of #1010): Add expense and New / Edit group are
FullScreenTasks, Settle up (`ModalRouter` for a group), the avatar upload, sign-in, the promo and
the outbox are Sheets, and `BaseAlertDialog` (`components/modals`) is an adapter over
`ConfirmSheet`. `BaseModal` is an adapter over `Dialog` with no caller left since #1036 removed `InviteQRModal`.

## Purpose

- **Dialog:** a centred dialog: title-2 left, close X right (44 x 44), radius 18, elevation 3 over
  the scrim. Widths: `form-lg` 560 (Create group, Add expense), `form` 480 (other forms),
  `confirm` 400.
- **Sheet:** a bottom sheet on phone for picks and short tasks (L7): grabber 36 x 4, top radius 18,
  content height up to 90 % of the viewport, header 56 with a centred title-3 and close right. A
  Dialog of `size` (480 by default) from `sm`.
- **FullScreenTask:** a form on phone (Add expense, Create group; owner Q2): full screen on the page
  surface, close X left, title-2 left, a scrolling body and the `StickyActionBar`. A 560 Dialog
  from `sm`.
- **ConfirmSheet:** a question before an action: an action sheet on phone (icon tile 48, title,
  one line of consequence, stacked full-width buttons: the action first, Cancel tertiary under
  it); a 400 confirm Dialog from `sm` (no close X, Cancel left of the action). Cancel is first in
  the DOM, so the Tab order follows the desktop order; on phone CSS draws the action above it.
- **StickyActionBar:** the bottom bar of a task: one full-width primary (optionally a tertiary under
  it), 16 + 48 + 16 + the safe area, elevation 1. On phone the on-screen keyboard shrinks the
  overlay panel, so the body stays scrollable and the bar sits on the keyboard. In a Dialog
  from `sm` it is the right-aligned footer with a top border (`.k-bar.desk`).
- **Menu:** a list of actions, always opened by a visible button: an action sheet (48 rows in a
  Sheet, no Cancel row) on phone, a 240 popover (items 44, elevation 2, a divider before the danger
  items) from `sm`.
- **Tooltip:** a plain tooltip for an icon-only button on pointer hover and keyboard focus.

## When to use

- One overlay kind per job (L7): **Sheet** for picks (Paid by, Split, Date, Currency on phone),
  **FullScreenTask** for forms, **ConfirmSheet** for questions. Do not open a Dialog directly for
  a phone flow: use the kind, which becomes the Dialog from `sm`.
- **No Cancel where a close control exists**: Dialog, Sheet and FullScreenTask close with the X
  (and the scrim, Escape, swipe). Only ConfirmSheet has Cancel, and a destructive confirm always
  keeps Cancel + the action.
- **Single select closes the Sheet:** picking a row closes it, so there is no Done and no action bar.
- **StickyActionBar** holds one primary (L8). On forms a primary blocked by a missing value is
  dimmed with `aria-disabled` (still focusable; a press shows the errors) and a calm `primaryHint`
  under it (#1025, [forms.md](../patterns/forms.md#buttons)); a natively disabled primary at
  `--cp-opacity-disabled` (40 %) with a `hint` is only for gated steps, never on forms.
- **Menu** never opens by right-click or long press only. A danger item opens a ConfirmSheet; it
  never acts at once.
- **Tooltip** never is the only label: the button keeps its `aria-label`. Not on touch.

## Props

Source: [`basics/overlays/`](../../../apps/app/src/basics/overlays/).

### Dialog, Sheet and FullScreenTask

| Prop             | Type                               | Default                                               | Description                                                                                                                                        |
| ---------------- | ---------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`          | `string`                           | required                                              | The visible title and the dialog's accessible name                                                                                                 |
| `titleInBody`    | `true`                             | none                                                  | Instead of `title`: the body renders exactly one `OverlayTitle` (a hero heading) that names the dialog; the header shows only close; no `titleRef` |
| `description`    | `string`                           | none                                                  | Read by screen readers only (`aria-describedby`)                                                                                                   |
| `subtitle`       | `string`                           | none                                                  | One visible helper line under the header, 1-2 lines (KB USR-119); without `description` it is the `aria-describedby`                               |
| `headerAction`   | `ReactNode`                        | none                                                  | One icon button before the title (KB USR-118: a help ⓘ); close stays right; not shown with `onBack`                                                |
| `children`       | `ReactNode`                        | required                                              | The scrolling body                                                                                                                                 |
| `footer`         | `ReactNode`                        | none                                                  | Below the body, outside the scroll: a `StickyActionBar`                                                                                            |
| `size`           | `'form-lg' \| 'form' \| 'confirm'` | Dialog `form`, Sheet `form`, FullScreenTask `form-lg` | The Dialog width from `sm` (560, 480, 400)                                                                                                         |
| `open`           | `boolean`                          | own state                                             | Controlled open state; omit it with a `trigger`                                                                                                    |
| `onOpenChange`   | `(open: boolean) => void`          | none                                                  | Called on open and on every dismissal that is not guarded                                                                                          |
| `trigger`        | `ReactElement`                     | none                                                  | The visible button that opens it (Radix `Trigger asChild`)                                                                                         |
| `dirty`          | `boolean`                          | `false`                                               | Unsaved input: close, scrim, Escape and swipe ask to discard instead                                                                               |
| `busy`           | `boolean`                          | `false`                                               | While saving: close is disabled and nothing dismisses it                                                                                           |
| `ownBody`        | `boolean`                          | `false`                                               | The children render `OverlayScroll` (+ `StickyActionBar`) themselves                                                                               |
| `onBack`         | `() => void`                       | none                                                  | A step of a flow: a Back control (44 x 44) before the title                                                                                        |
| `isBackDisabled` | `boolean`                          | `false`                                               | Back is disabled                                                                                                                                   |
| `titleRef`       | `Ref<HTMLHeadingElement>`          | none                                                  | The title, focusable (`tabIndex -1`) for a step change                                                                                             |
| `onAfterClose`   | `() => void`                       | none                                                  | Runs after it closed and the focus is back on its opener                                                                                           |

### ConfirmSheet

| Prop                              | Type                             | Default         | Description                                                                                                                                               |
| --------------------------------- | -------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`                           | `string`                         | required        | The question ("Delete Lisbon trip?")                                                                                                                      |
| `description`                     | `ReactNode`                      | required        | One line of consequence                                                                                                                                   |
| `actionLabel`                     | `string`                         | required        | A verb ("Delete group")                                                                                                                                   |
| `onAction`                        | `() => void \| Promise<void>`    | required        | A promise keeps it pending; resolved closes it, rejected keeps it open; a void result closes it, unless `pending` is passed (the consumer closes it then) |
| `tone`                            | `'destructive' \| 'neutral'`     | `'destructive'` | destructive Button and danger tile, or primary Button and neutral tile                                                                                    |
| `icon`                            | `ReactNode`                      | none            | A lucide icon for the 48 tile (phone only); no tile without it                                                                                            |
| `pending`                         | `boolean`                        | none            | Pending from outside (a mutation in flight); passing it makes the consumer close it after a void `onAction`                                               |
| `isActionDisabled`                | `boolean`                        | `false`         | The action cannot run yet (a required pick is missing); Cancel works                                                                                      |
| `children`                        | `ReactNode`                      | none            | Extra content under the consequence: a warning, a pick the action needs                                                                                   |
| `open`, `onOpenChange`, `trigger` | as above                         |                 |                                                                                                                                                           |
| `fallbackFocusRef`                | `RefObject<HTMLElement \| null>` | none            | Gets the focus on close when nothing was focused at open (a scrim press) or the opener is gone                                                            |

### StickyActionBar

| Prop            | Type        | Default  | Description                                                                                                                               |
| --------------- | ----------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `primary`       | `ReactNode` | required | The one primary `Button` (not `fullWidth`: the bar stretches it on phone)                                                                 |
| `tertiary`      | `ReactNode` | none     | A tertiary `Button` under the primary (left of it from `sm`)                                                                              |
| `hint`          | `ReactNode` | none     | A caption above the primary, only on a gated step with a disabled primary                                                                 |
| `primaryHint`   | `ReactNode` | none     | A form's calm hint under its `aria-disabled` primary (left of it from `sm`), not live (#1025)                                             |
| `primaryHintId` | `string`    | none     | The hint's id, for the primary's `aria-describedby`                                                                                       |
| `summary`       | `ReactNode` | none     | A status that stays in view above the primary (left of it from `sm`): the Split sheet's `SplitProgress` (#469); the primary stays enabled |

### Menu

| Prop      | Type                           | Default  | Description                                                                                                                                                                                                                         |
| --------- | ------------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trigger` | `ReactElement`                 | required | The visible, named button (an `IconButton`)                                                                                                                                                                                         |
| `title`   | `string`                       | required | The phone sheet's title; the popover is named by its trigger                                                                                                                                                                        |
| `items`   | `MenuItem[]`                   | required | `{ value, label, icon?, onSelect, tone?: 'danger', isDisabled?, hint?, separatorBefore? }`; `hint` is a caption under the label (why a disabled item is off); `onSelect` runs after the menu closed and the focus is on its trigger |
| `align`   | `'start' \| 'center' \| 'end'` | `'end'`  | The popover's alignment to its trigger from `sm`                                                                                                                                                                                    |

### Tooltip

| Prop         | Type                                     | Default  | Description                                                              |
| ------------ | ---------------------------------------- | -------- | ------------------------------------------------------------------------ |
| `content`    | `string`                                 | required | The translated text; it repeats the button's name                        |
| `children`   | `ReactElement`                           | required | One focusable element with its own `aria-label`                          |
| `side`       | `'top' \| 'right' \| 'bottom' \| 'left'` | `'top'`  | Where it shows                                                           |
| `isDisabled` | `boolean`                                | `false`  | Never shows; the trigger stays the same element (the Sidebar rail, #419) |

Other props reach the trigger, so it composes under an outer `asChild` trigger (a menu trigger).

## States

| State           | Behaviour                                                                                                                                                                                                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open            | Scrim `--cp-fill-scrim` (olive alpha in light, black 60 % in dark, T8); panel `--cp-surface-card` (FullScreenTask on phone `--cp-surface-page`), `--cp-elevation-3`                                                                                                                          |
| Dirty           | Every dismissal opens the discard ConfirmSheet ("Discard changes?", destructive "Discard" + Cancel); Discard closes, Cancel keeps the input                                                                                                                                                  |
| Busy            | Close disabled; scrim, Escape and swipe do nothing                                                                                                                                                                                                                                           |
| Confirm pending | The action shows `loading` (`aria-busy`), Cancel is disabled, the scrim, Escape and swipe do not dismiss; the panel is `aria-busy`                                                                                                                                                           |
| Gated bar       | `hint` caption above a disabled primary (40 %); gated steps only                                                                                                                                                                                                                             |
| Form blocked    | `primaryHint` caption under an `aria-disabled` primary (40 %, still focusable, a press is a submit attempt); hidden once a field error explains it (#1025)                                                                                                                                   |
| Keyboard open   | Below `sm` the panel shrinks by the keyboard height from `visualViewport` (sheet `bottom`, task height), the body stays scrollable, the bar sits on the keyboard without the safe-area padding; a pinch zoom is not read as a keyboard; from `sm` and without `visualViewport` nothing moves |
| Menu item       | Hover / keyboard highlight `--cp-fill-hover`; danger `--cp-status-danger-text`; disabled at `--cp-opacity-disabled`                                                                                                                                                                          |

## Motion

| Overlay                     | In (`--cp-duration-slow`, `--cp-easing-enter`) | Out (`--cp-duration-base`, `--cp-easing-exit`) |
| --------------------------- | ---------------------------------------------- | ---------------------------------------------- |
| Dialog (every kind from sm) | fade + scale from 0.96                         | fade + scale to 0.96                           |
| Sheet, ConfirmSheet (phone) | slide up from the bottom                       | slide down                                     |
| FullScreenTask (phone)      | page push from the right                       | back out to the right                          |
| Scrim                       | fade                                           | fade                                           |

The board names 300 ms (push, sheet) and 200 ms (dialog); the code uses the motion tokens the
Issue names (`--cp-duration-slow` 240 in, `--cp-duration-base` 160 out) until a token changes.
Reduced motion: every overlay only fades (and the durations are 0 there, `tokens.css`). A swipe
follows the finger and snaps back under `--cp-duration-base`.

## Accessibility and i18n

- Radix Dialog / AlertDialog: `role="dialog"` (`alertdialog` for ConfirmSheet), `aria-modal`, the
  title as the name, focus trapped inside and returned on close to what opened it (the `trigger`,
  or the element focused when a controlled overlay opened). When that element is gone or nothing
  was focused (the discard confirm opened by a scrim press), the focus goes to the parent panel.
- No text field takes the focus as an overlay opens (#1123): the keyboard opens only on the user's
  tap. Radix focuses the first header control (Back or Close); while `busy` disables them, the
  panel. There is no initial-focus prop.
- Menu: an item's action runs after the menu closed and the focus is back on its trigger, so a
  ConfirmSheet it opens returns the focus to the trigger.
- NET-003: a press inside `[data-top-layer]` (toasts, the update-required screen) is not an
  outside press, so it never closes an overlay and drops a draft.
- `titleInBody` (the early supporter promo, #1118): the body renders exactly one `OverlayTitle`; it is
  the Radix title (`aria-labelledby`), styled by the caller, and the header keeps only the close X.
  `titleRef` is not available in this mode (there is no header title to focus).
- The close X is a ghost `IconButton` named `t('buttons.close')`, 44 x 44; the primary is 48.
- The grabber is decorative (`aria-hidden`); swipe is an extra: close, Escape and the scrim do
  the same.
- Menu: Radix DropdownMenu from `sm` (arrow keys, typeahead, named by its trigger); on phone a
  Sheet of plain buttons.
- Tooltip: Radix Tooltip ignores touch (a tap never opens it) and opens on keyboard focus at once.
  Its text repeats the trigger's name, so it is visual only: the content is `aria-hidden` and the
  trigger gets no `aria-describedby` (the name is read once). The provider is the root `Theme`.
- Strings: `buttons.close`, `buttons.cancel`, `buttons.discard`, `overlays.discardTitle`,
  `overlays.discardBody` (`common`, every locale). Titles, labels and tooltip text come from the
  caller through i18n.

## Known limits

- iOS Safari pans the visual viewport when a field near the bottom gets the focus, which can push a
  FullScreenTask's header above the visible area; this needs a check on a device.
- The board's 6 x 10 tooltip padding, 6 px menu padding and 8 px radius have no tokens: the code
  takes the next step up (`--cp-space-2` / `--cp-space-3`, `--cp-radius-control`).

## Platform mapping

From the Platforms board (rows Sheet, FullScreenTask, Confirm, StickyActionBar, Dialog, Menu,
Tooltip, Transitions):

- **Sheet:** M3 modal bottom sheet; iOS sheet with detents; Flutter `showModalBottomSheet`.
- **FullScreenTask:** M3 full-screen dialog; iOS full-screen cover; Flutter
  `MaterialPageRoute(fullscreenDialog: true)`.
- **ConfirmSheet:** action sheet (M3 modal bottom sheet, iOS action sheet, Flutter
  `showModalBottomSheet`); a 400 Dialog from `sm`.
- **StickyActionBar:** a bottom toolbar at the end of the body, padded by
  `MediaQuery.viewInsets.bottom` (`resizeToAvoidBottomInset`) + `SafeArea`, not
  `Scaffold.bottomNavigationBar` (which stays under the keyboard).
- **Dialog:** M3 basic dialog; iOS alert (confirm) or form sheet (form); Flutter `showDialog`.
- **Menu:** M3 menu; iOS context menu or action sheet; Flutter `MenuAnchor`, on phone
  `showModalBottomSheet`.
- **Tooltip:** M3 plain tooltip; iOS custom (pointer only); Flutter `Tooltip`.

## Example

```tsx
import { Button, IconButton } from 'basics/buttons';
import { ConfirmSheet, FullScreenTask, Menu, StickyActionBar, Tooltip } from 'basics/overlays';

<FullScreenTask
    title={t('group:newGroup')}
    open={isOpen}
    onOpenChange={setIsOpen}
    dirty={isDirty}
    footer={
        <StickyActionBar
            primary={
                <Button variant="primary" type="submit" form="group-form" loading={isSaving}>
                    {t('buttons.createGroup')}
                </Button>
            }
        />
    }
>
    <form id="group-form">…</form>
</FullScreenTask>;

<ConfirmSheet
    open={isConfirmOpen}
    onOpenChange={setIsConfirmOpen}
    icon={<Trash2Icon />}
    title={t('group:deleteTitle', { name })}
    description={t('group:deleteBody')}
    actionLabel={t('buttons.removeGroup')}
    onAction={() => removeGroup(groupId)}
/>;

<Menu
    title={group.name}
    trigger={
        <IconButton variant="neutral-soft" aria-label={t('group:actions')}>
            <EllipsisIcon />
        </IconButton>
    }
    items={[
        { value: 'edit', label: t('group:edit'), icon: <SlidersIcon />, onSelect: openEdit },
        { value: 'delete', label: t('buttons.removeGroup'), icon: <Trash2Icon />, tone: 'danger', separatorBefore: true, onSelect: openConfirm },
    ]}
/>;

<Tooltip content={t('copy.inviteLink')}>
    <IconButton aria-label={t('copy.inviteLink')} onClick={copy}>
        <CopyIcon />
    </IconButton>
</Tooltip>;
```

No gallery anchor: ds-gallery was removed (D33, ChipIn-one/chipin-frontend#830).
