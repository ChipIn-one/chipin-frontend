# Sidebar

`import { Sidebar, SidebarProfileRow, SidebarRailTooltip } from 'basics/sidebar';` and
`import { BrandLockup } from 'basics/brand-lockup';` (named exports; types `SidebarProps`,
`SidebarItem`, `SidebarCollapse`, `SidebarProfileRowProps`, `BrandLockupProps`). The app's composition is
`AppSidebar` (`components/nav-bars`).

## Purpose

The desktop navigation (ChipIn-one/chipin-frontend#1015, Comp-Nav board "Sidebar, desktop 280"):
the brand lockup, the four sections and the profile row. It replaced `DesktopSidebar` (its own
gradient highlight, the mode switch, the sidebar Add expense and the expanding sign-out).

## When to use

- The app pages from `md` (1024): `AppSidebar` in `InternalPageLayout`, 280 wide.
- Sections in the production order **Home**, **Activity**, **Friends**, **Settings** (the same
  icons as the [TabBar](tab-bar.md)); the developer menu for an admin under them; the profile row
  (avatar 32, name, "Account") at the bottom, a link to Settings, where the account section and
  Sign out live.
- No add-expense button: "Add expense" is the primary in the page header. No solo look.
- With `collapse` (#419, KB DSH-033): the collapse button in the header (variant A) switches it to
  the 68 icon rail (`calc(--cp-touch-target + 2 x --cp-space-3)`) and back. `AppSidebar` keeps the
  choice per device (`useSidebarStore`, localStorage, kept after sign-out), expanded by default.

## Props

Source: [`basics/sidebar/Sidebar.tsx`](../../../apps/app/src/basics/sidebar/Sidebar.tsx).

`Sidebar`:

| Prop         | Type                     | Default  | Description                                                                             |
| ------------ | ------------------------ | -------- | --------------------------------------------------------------------------------------- |
| `aria-label` | `string`                 | required | The navigation name (`common:navigation.main`)                                          |
| `logo`       | `ReactNode`              | required | The logo link to Home (a `Link` around `BrandLockup`)                                   |
| `items`      | `readonly SidebarItem[]` | required | `{ to, label, icon, isActive }`                                                         |
| `children`   | `ReactNode`              | —        | Extra rows under the sections (`DevMenu`)                                               |
| `footer`     | `ReactNode`              | —        | The bottom block over a hairline (the profile row)                                      |
| `collapse`   | `SidebarCollapse`        | —        | `{ isCollapsed, onToggle, collapseLabel, expandLabel }`: the header button and the rail |

`SidebarRailTooltip` (`content`, one focusable child): the child's name as a tooltip right of the
rail, only while collapsed; outside a collapsible sidebar the child alone. The logo link and the
rail `DevMenu` use it.

`SidebarProfileRow`: `to`, `avatar` (a decorative 32 [Avatar](avatar.md)), `name`, `meta` (i18n,
`common:navigation.account`). Its name is "Alex, Account".

`BrandLockup` (`className`; `isMarkOnly` draws the mark alone at 36 for the rail): the wide lockup B of the brand-Lockup board at wordmark 32:
the 3 Leaning mark (1.42 x 32, the `logo.svg` paths inline in `--cp-brand-mark-green` /
`--cp-brand-mark-gold`), "Chip" in `--cp-text-primary` + "In" in `--cp-brand-mark-green`, and the
"win-win" tagline (0.36 x 32, `--cp-text-secondary`) under the middle of the "p". The brand words
are not translated.

## States

| State   | Look                                                                                                                                                            |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Panel   | `--cp-nav-surface` (the card surface), radius card, padding 20 / 12, sticky in the shell, viewport height                                                       |
| Row     | 44 (`--cp-touch-target`), icon 20 and 12 gap, `--cp-type-body`, `--cp-text-primary`, radius control                                                             |
| Hover   | `--cp-fill-hover` (active: `--cp-accent-surface-strong`), only under `(hover: hover)`                                                                           |
| Pressed | `--cp-fill-pressed` (active: `--cp-accent-surface-strong`)                                                                                                      |
| Active  | `--cp-nav-highlight` pill, `--cp-text-primary`, medium (#1146); class `rowActive`, `aria-current="page"`                                                        |
| Focus   | `--cp-focus-ring` 2 px inset on `:focus-visible`                                                                                                                |
| Profile | 56 row: name `--cp-type-label`, "Account" `--cp-type-caption` secondary; inset top hairline                                                                     |
| Toggle  | 44 icon button right of the logo, `PanelLeftClose` / `PanelLeftOpen`, `--cp-text-secondary`, radius control                                                     |
| Rail    | 68: the mark in a 44 square, the toggle under it, 44 squares, avatar; labels visually hidden; width animates over `--cp-duration-base` (0 under reduced motion) |

## Accessibility and i18n

- A `<nav>` named "Main"; rows are real links named by their label, icons `aria-hidden`; the
  current section has `aria-current="page"` (the profile row never does).
- The lockup is one `img` named "Chipin" (`PROJECT_NAME`) inside the logo link.
- The toggle is named `common:navigation.collapse` / `common:navigation.expand`, has
  `aria-expanded` and `aria-controls` the nav, and is the same element in both states, so the focus
  stays on it. The rail keeps the names, `aria-current` and the keyboard order; each control shows
  its name as an `aria-hidden` tooltip on hover and keyboard focus, only while collapsed.

## Example

```tsx
<Sidebar
    aria-label={t('nav.main')}
    logo={<Link to={homeRoute}><BrandLockup /></Link>}
    items={items}
    footer={<SidebarProfileRow to={ROUTES.SETTINGS} avatar={avatar} name={name} meta={t('nav.account')} />}
/>
```

## Platform mapping

Platforms board row "Sidebar":

| Platform | Component                    |
| -------- | ---------------------------- |
| Web (M3) | Navigation drawer (standard) |
| iOS      | Sidebar                      |
| Flutter  | `NavigationDrawer`           |

Desktop only, 280, or the 68 rail (M3 collapsed navigation rail).
