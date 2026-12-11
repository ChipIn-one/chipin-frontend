# Banner

`import { Banner, BannerAction } from 'basics/banner';` (named exports).

## Purpose

The one inline notice (#1011, Comp-Feedback board): an icon, an optional title, the text and an
optional action, in the page flow. Variants `info`, `warning`, `danger`, `success`; colours come
only from the `--cp-status-*` roles. It replaces the raw Radix `Callout`, the old `OfflineBanner`
callout and the `InAppBrowserNotice` callout.

## When to use

- A state of the page or section the person should know about: pending sync, offline, a failed
  load next to cached data, a warning inside a confirmation dialog.
- `info` for a neutral note (never the accent green: green is the brand and success), `warning`
  for "check this", `danger` only for a failure, `success` for a settled or finished state.
- Every `danger` or offline banner has a visible Retry action (`BannerAction`): no gesture-only
  recovery such as "pull down to refresh" alone. A validation message in a form field is the one
  exception (the next step is to pick another value, the field itself is the action), and so is
  a form-level refusal whose retry is the form's own primary button (e.g. the GRP-007 New group
  not-connected banner): it has no `BannerAction`.
- Not for the result of an action the person just took: that is a [toast](toast.md). Not for a
  page that cannot be shown at all: that is a [ResultScreen](result-screen.md).
- Not over dialogs: the offline status above dialogs and sheets stays the compact pill of
  `OfflineStatus` (NET-004); the Banner does not replace it.

## Props

Source: [`basics/banner/Banner.tsx`](../../../apps/app/src/basics/banner/Banner.tsx).

| Prop       | Type                                           | Default                         | Description                                          |
| ---------- | ---------------------------------------------- | ------------------------------- | ---------------------------------------------------- |
| `variant`  | `'info' \| 'warning' \| 'danger' \| 'success'` | required                        | Surface, border and icon colour (status roles)       |
| `children` | `ReactNode`                                    | required                        | The text (a string is a `<p>`), or text and controls |
| `title`    | `string`                                       | —                               | Label-type line above the text                       |
| `icon`     | `LucideIcon`                                   | the variant icon                | Replaces the icon (offline: `WifiOffIcon`); 24 px    |
| `action`   | `ReactNode`                                    | —                               | One `BannerAction`, on the right                     |
| `long`     | `boolean`                                      | `false`                         | 3+ lines: the icon stays on the first line           |
| `role`     | `'status' \| 'alert' \| 'none'`                | `alert` for danger, else status | `none`: a static notice without a live region        |
| `dismiss`  | `{ label: string; onDismiss: () => void }`     | —                               | A close button at the end (#1289); see below         |

`BannerAction` is the DS [`Button`](button.md) (#1035) `variant="tertiary"` `size="sm"`: it takes the
`Button` props except `size`, `variant` and `fullWidth` (`leadingIcon`, `loading`, `disabled`,
`asChild` for a link). 36 px high with the Button's 44 px hit area; the label is
`--cp-text-primary`, underlined, not the accent.

`dismiss` adds an sm ghost [`IconButton`](button.md) with an `XIcon` after the action: a 36 circle
in a 44 hit area, pulled into the banner padding, named by `label` (`common:buttons.close`). The
caller remembers the dismissal and stops rendering the banner (the joined banner on the group page
keeps it per group on this device, #1289). Only for a notice that may go away: never on a
`danger` or offline banner.

## Layout and states

- Padding 12 / 12 / 12 / 16, radius `--cp-radius-card`, 1 px border, gap 12, `body-sm` text,
  `label` title.
- 1-2 lines: the icon and the action are vertically centred on the text block. `long` (3+ lines):
  the icon is on the first line; the action stays centred.
- The action's loading state is the Button `loading` prop (offline Retry while `/health` runs).

## Accessibility and i18n

- `role="status"` (polite) by default; `danger` is `role="alert"` because it appears on a failure;
  `role="none"` for a notice that is part of the content from the start (a dialog warning).
- The icon is decorative (`aria-hidden`). The action has a visible label from i18n
  (`errors:network.retry` for offline).
- All text comes from i18n.

## Example

```tsx
<Banner
    variant="warning"
    icon={WifiOffIcon}
    action={
        <BannerAction loading={isChecking} onClick={onRetry}>
            {t('network.retry')}
        </BannerAction>
    }
>
    {t('network.offlineBanner')}
</Banner>
```

## Platform mapping

| Platform | Component                                        |
| -------- | ------------------------------------------------ |
| Web (M3) | Custom (the M2 banner; not in the M3 set)        |
| iOS      | Custom                                           |
| Flutter  | `MaterialBanner` (M2 widget), inline in the page |

Always inline in the page, never a system alert.
