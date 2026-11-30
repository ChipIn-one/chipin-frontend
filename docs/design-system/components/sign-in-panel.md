# SignInPanel

`import { SignInPanel } from 'components/sign-in-panel';` (named export).

## Purpose

AUTH-079 and AUTH-078 (#1068, boards 1 b and 1 c of the
[first-run canvas](https://claude.ai/artifact/63rqTz3JA6hhZxXJJLr79C#page-signin)): the one sign-in
content of the sign-in prompt (`AuthModal`) and the `/login` screen, so the two cannot drift. Top:
the #763 sign-in scene, the logo, the title, the value line and the tagline. Bottom bar: the
actions (`AuthButtons`), the trust line and the new-account line (normal browser only; see States).

## When to use

- Only in `AuthModal` (`components/modals/auth-modal`) and `LoginPage` (`pages/login-page`).
- Not for the email-code steps of #710: those are their own screens (boards 1 d, 1 e).

## Props

Source: [`components/sign-in-panel/SignInPanel.tsx`](../../../apps/app/src/components/sign-in-panel/SignInPanel.tsx).

| Prop                 | Type                | Default                 | Description                                                                      |
| -------------------- | ------------------- | ----------------------- | -------------------------------------------------------------------------------- |
| `authOptions`        | `SocialAuthOptions` | `undefined`             | `returnTo` and `locale` of the Google sign-in; `/login` passes them              |
| `titleAs`            | `'h1' \| 'h2'`      | `'h1'`                  | Level of the "Sign in to ChipIn" heading under the logo; the modal passes `'h2'` |
| `emailSignInEnabled` | `boolean`           | `EMAIL_SIGN_IN_ENABLED` | #710 flag (`constants/auth.ts`, false); a prop so tests cover both states        |
| `onEmailSignIn`      | `() => void`        | no-op                   | #710 opens the email step; the button is absent while the flag is off            |

Parts in the folder: `SignInScene.tsx` (the #763 "Huddle cast, sign-in" 3-cast on drifting bars,
inline SVG, 280 x 210 on `viewBox` 240 x 180, `aria-hidden`; colours are roles only, see
[illustrations.md](../illustrations.md#color-roles)) and `SignInPanel.module.css`. The logo is
[`ModeLogotype`](mode-logotype.md) without the mode badge (20 px wordmark; the board's 22 px has no
token). The actions are `AuthButtons` (`components/AuthButtons`).

## States

- Normal browser and installed PWA (board 1 b): scene, logo, title (h1 on `/login`), value line
  "Split costs with friends." (body, secondary text), tagline "Chip in, win-win." (label type,
  accent text, `lang="en"` in every language), "Continue with Google" (secondary `Button`, full
  width), trust line with a shield icon and the new-account line (caption, secondary). No email row
  while `EMAIL_SIGN_IN_ENABLED` is false (absent, not disabled); with it, "Continue with email"
  (secondary) under Google.
- In-app browser (board 1 c, AUTH-078, detected by `readInAppBrowser` in `AuthButtons`): only the
  logo, the title, the value line, the warning [`InAppBrowserNotice`](in-app-browser-notice.md)
  and the actions. No scene, tagline, Google button, trust line or new-account line; the bottom bar
  leads with the way out ([`InAppBrowserActions`](in-app-browser-notice.md#inappbrowseractions)).
- Loading: the Google button is busy while the page leaves for Google. Empty, error, disabled: n/a.

## Native mapping (M3 / iOS HIG)

| Part                  | Material 3                                       | iOS HIG                                       |
| --------------------- | ------------------------------------------------ | --------------------------------------------- |
| Sign-in content       | Sign-in screen: hero art, title, supporting text | Sign-in screen (Sign in with … pattern)       |
| Provider actions      | Provider buttons stacked, full width, one filled | Provider buttons stacked, full width          |
| In-app-browser notice | Inline card alert (warning)                      | Notice row above the actions                  |
| In-app way out        | One filled button, a text button under it        | One prominent button, a plain button under it |
| Landing hero (site)   | Hero + one filled button                         | Hero + one prominent button                   |

The screen has one primary action: Google (secondary-styled provider button, the only action) in a
normal browser, the way out (or email, with #710) in an in-app browser.

## Accessibility and i18n

- The scene and the logo mark are decorative (`aria-hidden`); the title and the value line carry
  the meaning. In the modal the visible title is the panel's h2; `BaseModal` gets
  `isTitleVisuallyHidden`, so the dialog title "Sign in to ChipIn" names the dialog without a second
  visible title in the header (only the close button). Its description is the value line.
- The tagline is English in every language (decision 7A) and marked `lang="en"`.
- i18n: namespace `auth`, keys `title`, `subtitle`, `tagline`, `google`, `email`, `trust`,
  `newAccount`, and `inApp.*` for the in-app state.

## Example

```tsx
import { SignInPanel } from 'components/sign-in-panel';

// /login: the h1 and the validated return address.
<SignInPanel authOptions={{ returnTo, locale: searchParams.get('locale') }} />;

// AuthModal: an h2; the dialog title is visually hidden (BaseModal isTitleVisuallyHidden).
<OverlayBody fillHeight>
    <SignInPanel titleAs="h2" />
</OverlayBody>;
```
