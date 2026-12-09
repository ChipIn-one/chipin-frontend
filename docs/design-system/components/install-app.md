# InstallAppCard

`import { InstallAppCard, InstallAppRow } from 'components/install-app';` (named exports).

## Purpose

ChipIn-one/chipin-frontend#1133 (KB `USR-098`…`USR-104`): an unobtrusive suggestion to install
ChipIn as an app, shown only in a browser tab where it can be installed. Android Chrome and desktop
Chrome / Edge open the browser's own install dialog from the stored `beforeinstallprompt`
(`usePwaStore.callPWAInstall`); Safari on iPhone and iPad, which has no install event, opens the
Add to Home Screen steps (`IosInstallSheet`). Desktop Safari, Firefox, iOS browsers other than
Safari and in-app browsers show nothing (`getInstallMethod` in `helpers/pwaInstall`).

## When to use

- `InstallAppCard`: only on Home (`DashboardPage`), at the top of the side column above the
  balance card, below `lg`. The page passes `isHomeCalm` (the dashboard view, no refresh error,
  no `next=create-group` first task) and `hasGroups`.
- `InstallAppRow`: only as the first row of Settings › App Settings (`AppSettingsSection`).
- Not for other tips or promos: one suggestion at a time; the card waits while the early supporter
  promo takes the visit.

## Props

| Component        | Prop         | Type      | Description                                              |
| ---------------- | ------------ | --------- | -------------------------------------------------------- |
| `InstallAppCard` | `isHomeCalm` | `boolean` | Home shows its data and no first task is opening         |
| `InstallAppCard` | `hasGroups`  | `boolean` | Enables the "later day with a group" reason (`USR-100`)  |
| `InstallAppRow`  | —            | —         | Reads the install method itself; renders nothing without |

## States

- Card (`USR-100`): an outlined card (`--cp-border-default`, `--cp-radius-card`) holding a
  two-line `ListRow` button (download icon in `--cp-accent-text`, title, one-line description,
  chevron) and a 44 × 44 close `IconButton` ("Not now"). Shown after an expense was saved in this
  browser, or on a later day than the first Home visit with a group; online; never with the early
  supporter promo of this visit; never from `lg`.
- Dismissal (`USR-103`, per device, `chipin_pwaInstall` in localStorage): ×, Cancel in the
  browser's dialog, or closing the iOS steps opened from the card hide the card for 30 days; the
  second one hides it for good. A sign-out keeps it (a device setting).
- Row (`USR-099`): shown whenever an install method exists, ignoring the card's dismissals.
  Below `lg` (and on iOS) the whole row is the action with a chevron, "Add it to your home
  screen"; from `lg` with an install event a static row with a trailing secondary sm Install
  button, "Open ChipIn in its own window".
- Installed (`USR-101`): an accepted dialog or `appinstalled` sets `isPwaInstalled`; the card
  and the row disappear and the existing "Installing ChipIn…" toast shows.

## Accessibility and i18n

- The card is a `section` named by its title; the row is one button, × has a translated name.
- Nothing takes the focus on show (`USR-104`); the steps sheet has no field, so no keyboard.
- The step numbers are decorative (`aria-hidden`); the `ol` numbers the steps.
- i18n: namespace `pwa` (`install.title`, `install.body`, `install.button`, `install.notNow`,
  `ios.*`), `settings` (`app.installTitle`, `app.installDescription`,
  `app.installDescriptionDesktop`), `toasts:pwa.installing`. Card title, descriptions and step 3
  fit one line at 390 px in EN and RU.

## Native mapping

M3: outlined card holding a two-line list item plus a close icon button; the steps are a modal
bottom sheet. iOS HIG: TipKit inline tip with close; the steps a sheet with a grabber. Settings:
M3 two-line list item with a trailing chevron (desktop: trailing button); iOS grouped cell with a
disclosure chevron.

## Example

```tsx
<InstallAppCard isHomeCalm={isHomeCalm} hasGroups={hasGroups} />

<List>
    <InstallAppRow />
    {/* … the other App Settings rows */}
</List>
```

No gallery anchor: ds-gallery was removed (D33, ChipIn-one/chipin-frontend#830).
