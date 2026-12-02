# TabBar

`import { TabBar } from 'basics/tab-bar';` (named export; types `TabBarProps`, `TabBarItem`).
The app's composition is `AppTabBar` (`components/nav-bars`).

## Purpose

The bottom navigation (ChipIn-one/chipin-frontend#1015, Comp-Nav board "TabBar + FAB" and "TabBar:
states"): four labelled sections, the FAB beside it. It replaced `MobileNavBar` (the solid
full-height active tile with a white label failed contrast).

## When to use

- The app pages below `md` (1024; phone and tablet): `AppTabBar` in `InternalPageLayout`. From
  `md` the [Sidebar](sidebar.md) is the navigation.
- Sections in order **Home** (RU «Главная», the production chart-pie icon), **Friends**,
  **Activity** (chart-bar), **Settings** (gear). One look in group and solo mode: solo changes
  only the Home route (`/solo`).
- Not for the pages without the shell (sign-in, join, not found).

## Props

Source: [`basics/tab-bar/TabBar.tsx`](../../../apps/app/src/basics/tab-bar/TabBar.tsx).

| Prop         | Type                    | Default  | Description                                                           |
| ------------ | ----------------------- | -------- | --------------------------------------------------------------------- |
| `aria-label` | `string`                | required | The navigation name (`common:navigation.main`, "Main")                |
| `items`      | `readonly TabBarItem[]` | required | `{ to, label, icon, isActive }`; labels from i18n                     |
| `fab`        | `ReactNode`             | —        | The [Fab](button.md) slot: bottom-right, 16 above the bar, phone only |

Other `<nav>` attributes go to the root: `AppTabBar` passes `data-toast-anchor` (toasts sit 16
above the bar, #1011).

## States

| State    | Look                                                                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bar      | Fixed bottom, 56 (`--cp-bar-height`) plus `safe-area-inset-bottom`, `--cp-nav-surface` (the card surface), inset top hairline `--cp-border-default` |
| Inactive | Icon 24 and label `--cp-type-caption` medium in `--cp-text-secondary`                                                                               |
| Active   | A 56 x 30 `--cp-nav-highlight` pill behind the icon, icon and label `--cp-text-primary` (#1146); class `itemActive`, `aria-current="page"`          |
| Focus    | `--cp-focus-ring` 2 px inset on `:focus-visible`                                                                                                    |

Items fill the 56 bar (each at least 48, `--cp-row-height`). `InternalPageLayout` reserves the bar
under the content below `md`, and on a phone also the FAB (bar + 16 + 56) while it shows, so no
row hides behind them.

## Accessibility and i18n

- A `<nav>` named "Main"; every item is a real link (`<a href>`) named by its always-visible label;
  the icon is `aria-hidden`. The current section has `aria-current="page"`, so it is not marked by
  colour alone.
- e2e selects the links by name (`Activity`, `Settings`, exact).

## Example

```tsx
<TabBar
    aria-label={t('nav.main')}
    items={[{ to: ROUTES.DASHBOARD, label: t('nav.home'), icon: <ChartPieIcon />, isActive }]}
    fab={<AddExpenseButton type="mobile" />}
/>
```

## Platform mapping

Platforms board rows "TabBar" and "Tab bar":

| Platform | Component                    |
| -------- | ---------------------------- |
| Web (M3) | Navigation bar, indicator on |
| iOS      | Tab bar                      |
| Flutter  | `NavigationBar`              |

4 labelled tabs, the selected one with a pill indicator behind a dark icon and label (M3 navigation
bar with its indicator, `secondaryContainer` = `--cp-nav-highlight`); labels always shown. The FAB is kept on both (M3 FAB, custom on iOS).
