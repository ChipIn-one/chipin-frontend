# InAppBrowserNotice

`import { InAppBrowserNotice } from 'components/in-app-browser-notice/InAppBrowserNotice';` and
`import { InAppBrowserActions } from 'components/in-app-browser-notice/InAppBrowserActions';`
(named exports).

## Purpose

AUTH-078 (#1068, board 1 c): Google sign-in fails inside in-app browsers (Instagram, Facebook,
Messenger, Telegram, Threads, LINE, TikTok, LinkedIn, other Android WebViews) with
`403 disallowed_useragent`. There the sign-in offers no Google button: a one-line warning
[`Banner`](banner.md) says so, and the way out to a normal browser is the main action.

## When to use

- Only inside [`SignInPanel`](sign-in-panel.md): `InAppBrowserNotice` under the value line,
  `InAppBrowserActions` through `AuthButtons` in the bottom bar. `readInAppBrowser` (in
  `components/AuthButtons`) does the detection (`detectInAppBrowser` from `helpers/inAppBrowser`
  with `navigator.userAgent` and the `window.TelegramWebviewProxy` hint) and returns `null` in an
  installed PWA (`checkIsPwaInstalled`).
- Not for other "open elsewhere" messages: use a [`Banner`](banner.md) directly.

## InAppBrowserNotice

| Prop                 | Type               | Default  | Description                                                  |
| -------------------- | ------------------ | -------- | ------------------------------------------------------------ |
| `kind`               | `InAppBrowserKind` | required | Names the app in the title; other apps get the generic title |
| `emailSignInEnabled` | `boolean`          | required | #710: the body offers email first ("Use email, or open …")   |

A warning `Banner` (`role="none"`: part of the screen from the start). Title "Google sign-in is off
in {app}" (Telegram, Instagram) or "… in this app" / «Google-вход здесь недоступен»
(`inApp.titleGeneric`, its own key so RU grammar works; also for Facebook, whose kind covers
Messenger too); body "Open this page in your browser." until #710, then "Use email, or open in
your browser.". For a named app the title and the body fit one line each at 390 px in EN and RU;
a longer title or a narrower screen wraps them (`text-wrap: balance`), never cuts them
(`InAppBrowserNotice.module.css`, no colours).

## InAppBrowserActions

| Prop                 | Type           | Default  | Description                                               |
| -------------------- | -------------- | -------- | --------------------------------------------------------- |
| `inAppBrowser`       | `InAppBrowser` | required | `{ kind, platform }`; picks Open in browser or the steps  |
| `emailSignInEnabled` | `boolean`      | required | #710: "Continue with email" primary, the way out tertiary |
| `onEmailSignIn`      | `() => void`   | required | #710 email step                                           |

States (until #710):

- Android, Instagram, Facebook or Telegram (`canOpenInChrome`): primary "Open in browser" (an
  `asChild` link to the `intent://` URL of the current page, `buildAndroidChromeIntentUrl`) and a
  secondary "Copy link". The host app resolves the intent; without Chrome it reopens the page here.
- Elsewhere (a generic Android WebView, another app, iOS, other): the app-menu steps (Android
  wording with ⋮ on Android, "Tap the menu at the top, then Open in browser." elsewhere) and a
  primary "Copy link".
- With #710: "Continue with email" primary, then the same way out as tertiary ("Open in browser",
  or the steps and "Copy link").
- Copied: "Link copied" under the buttons. Copy failed (clipboard unsupported or denied): the
  failure text and the whole URL as wrapping text a long-press selects as a whole
  (`user-select: all`, `InAppBrowserActions.module.css`), so it can be copied by hand in iOS
  WKWebView. Each copy attempt first clears the result, so a repeated result is announced again.

## Accessibility and i18n

- The copy result sits in a `role="status"` live region (`aria-live="polite"`).
- Icons are decorative (`aria-hidden="true"`); the buttons have visible text.
- The manual-copy address is a `role="group"` labelled by the visible "Link to this page" text.
- The URL carries the invite token: it goes only to the clipboard, the intent and the screen,
  never to logs.
- i18n: namespace `auth`, keys `inApp.title`, `inApp.titleGeneric`, `inApp.body`,
  `inApp.bodyInterim`, `inApp.stepsIos`, `inApp.stepsAndroid`, `inApp.open`, `inApp.copy`,
  `inApp.copied`, `inApp.copyFailed`, `inApp.linkLabel`, `email`.

## Native mapping

M3: inline card alert; iOS HIG: notice row. The actions: one filled button and a text button, as
the sign-in provider buttons ([SignInPanel](sign-in-panel.md#native-mapping-m3--ios-hig)).

## Example

```tsx
// Inside SignInPanel (`inAppBrowser` from readInAppBrowser, null in a normal browser or a PWA).
{inAppBrowser ? (
    <InAppBrowserNotice kind={inAppBrowser.kind} emailSignInEnabled={emailSignInEnabled} />
) : null}

// Inside AuthButtons, in place of the Google button.
<InAppBrowserActions
    inAppBrowser={inAppBrowser}
    emailSignInEnabled={emailSignInEnabled}
    onEmailSignIn={onEmailSignIn}
/>;
```

No gallery anchor: ds-gallery was removed (D33, ChipIn-one/chipin-frontend#830).
