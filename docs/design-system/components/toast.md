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
| `opts.undo: { label, onUndo }`  | 6 s             | Undo action (`toasts:common.undo`)                     |
| `toast.custom(render, opts?)`   | as given        | A custom body (the PWA update prompt)                  |
| `toast.dismiss(id?)`            | —               | Closes one toast or all                                |

`opts` also takes `id`, `description`, `duration` (wins over the default), `action`, `onDismiss`
and `onAutoClose`.

## Layout and states

- One toast at a time (`visibleToasts={1}`): a new toast replaces the shown one.
- Phone: bottom centre, 16 above the tab bar, or 16 above the FAB when it is shown, or 16 above
  the top of an open sheet; a full-height sheet sends it back to 16 above the bottom edge. Measured
  by `useToastBottomOffset` (`app/router`) from the `data-toast-anchor` elements (the mobile tab bar
  and the FAB) and the open dialog. Desktop: bottom left, 16 from the edges. Never over the
  top-bar controls.
- Min height 48, padding 8 / 8 / 8 / 16, gap 12, radius `--cp-radius-card`, `body-sm`.
- The action and the close button keep a 44 px hit area.
- Above every dialog, sheet and the unavailable screen, below the update-required screen
  (`--cp-z-toast`, NET-003); its controls stay operable over an open dialog and do not close it.

## Accessibility and i18n

- Announced by sonner's polite live region, labelled `toasts:common.region`; the close button is
  `common:buttons.close`.
- All text comes from i18n (`toasts:*`, `errors:*` or the API error mapping).

## Example

```ts
toast.success(t('toasts:ledger.entryDeleted'), {
    undo: { label: t('toasts:common.undo'), onUndo: restoreEntry },
});
```

## Platform mapping

| Platform | Component                                                  |
| -------- | ---------------------------------------------------------- |
| Web (M3) | Snackbar                                                   |
| iOS      | Custom (no system toast), same placement and one at a time |
| Flutter  | `SnackBar` via `ScaffoldMessenger`                         |

One feedback pattern on every platform: 16 above the tab bar or FAB, 16 above an open sheet, one at
a time, never over top-bar controls.
