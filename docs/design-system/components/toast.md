# Toast

`import { toast } from 'helpers/toast';` (named export) to show one; the toaster is
`AppToaster` from `basics/toast`, rendered once by `app/router/TopLayer.tsx`. Nothing else in the
app imports `sonner`.

## Purpose

The result of an action the person just took (#1011, Comp-Feedback board): an inverse surface
(`--cp-surface-inverse`, `--cp-text-inverse`) with elevation 3, an icon, one line and an optional
action. One wrapper over sonner, so durations, position and look are the same everywhere.

## When to use

- Saved, created, copied, deleted (with Undo), failed to save. The allowed system events are in
  [patterns/states.md §Toasts](../patterns/states.md#toasts).
- Not for a load error, an empty screen or the offline status: those are inline states
  ([Banner](banner.md), `EmptyState`).

## API

Source: [`helpers/toast.ts`](../../../apps/app/src/helpers/toast.ts) (in `helpers` so hooks and
stores can call it) and [`basics/toast/AppToaster.tsx`](../../../apps/app/src/basics/toast/AppToaster.tsx).

| Call                            | Duration        | Look                                                   |
| ------------------------------- | --------------- | ------------------------------------------------------ |
| `toast.success(message, opts?)` | 4 s             | Check icon (`--cp-accent-border`)                      |
| `toast.error(message, opts?)`   | until dismissed | Alert icon (`--cp-status-danger-border`), close button |
| `toast.info(message, opts?)`    | 4 s             | Info icon                                              |
| `toast.warning(message, opts?)` | 4 s             | System notices only (session, outbox)                  |
| `opts.undo: { onUndo, label? }` | 6 s             | Undo action (`toasts:common.undo`)                     |
| `toast.custom(render, opts?)`   | as given        | A custom body (the PWA update prompt)                  |
| `toast.dismiss(id?)`            | —               | Closes one toast or all                                |

`opts` also takes `id`, `description`, `duration` (wins over the default; `undefined` keeps it),
`action`, `onDismiss` and `onAutoClose`. Undo is the one action: `undo` and `action` are exclusive
(the types forbid both), and `undo.label` defaults to `toasts:common.undo`.

## Layout and states

- One toast at a time: `toast.*` dismisses the current toast before it shows a new one (a toast
  that reuses the current `id` updates it in place). `visibleToasts={1}` only hides; on its own an
  older error would come back when the newer toast closes. The PWA update prompt (`toast.custom`)
  replaces the current toast too, but a later result toast only covers it until it closes.
- Phone: bottom centre, 16 above the tab bar, or 16 above the FAB when it is shown, or 16 above
  the top of an open sheet; on a full-height sheet it sits 16 above the sheet's footer anchor
  (`StickyActionBar`), or 16 from the bottom edge without one. Measured by `useToastBottomOffset`
  (`app/router`) from the `data-toast-anchor` elements (the mobile tab bar, the FAB and
  `StickyActionBar`) and the open dialog. Desktop: bottom left, 16 from the edges. Never over the
  top-bar controls.
- Height 48 (also with the close button or an action: they overflow into the padding with
  negative block margins), padding 8 / 8 / 8 / 16, gap 12, radius `--cp-radius-card`, `body-sm`.
  These rules apply only to sonner's styled toasts; a `toast.custom` body keeps its own look.
- The action and the close button keep a 44 px hit area.
- Above every dialog, sheet and the unavailable screen, below the update-required screen
  (`--cp-z-toast`, NET-003); its controls stay operable over an open dialog and do not close it.

## Accessibility and i18n

- Announced by sonner's polite live region, labelled `toasts:common.region`; the close button is
  `common:buttons.close`.
- All text comes from i18n (`toasts:*`, `errors:*` or the API error mapping).

## Example

```ts
toast.success(t('toasts:ledger.entryDeleted'), { undo: { onUndo: restoreEntry } });
```

## Platform mapping

| Platform | Component                                                  |
| -------- | ---------------------------------------------------------- |
| Web (M3) | Snackbar                                                   |
| iOS      | Custom (no system toast), same placement and one at a time |
| Flutter  | `SnackBar` via `ScaffoldMessenger`                         |

One feedback pattern on every platform: 16 above the tab bar or FAB, 16 above an open sheet, one at
a time, never over top-bar controls.
