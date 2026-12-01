# Tabs

`import { Tabs, TabsList, TabsTrigger, TabsContent } from 'basics/tabs';` (named exports; type
`TabsListProps`).

## Purpose

The one tab style (ChipIn-one/chipin-frontend#1015, Comp-Nav board "Tabs: underline"): sections of
one page under an underline, over the Radix Tabs primitive (`radix-ui`). It replaced the Radix
Themes `Tabs` of the group page.

## When to use

- Sections of the same object on one page: the group page Expenses / Balances / Settings.
- At most 3 tabs on a phone. Not navigation between pages (the [TabBar](tab-bar.md) or the
  [Sidebar](sidebar.md)), not a view toggle inside a form ([SegmentedControl](segmented-control.md)),
  not a filter ([FilterChip](filter-chip.md)).

## Props

Source: [`basics/tabs/Tabs.tsx`](../../../apps/app/src/basics/tabs/Tabs.tsx). Every part takes the
Radix Tabs props of its primitive.

| Part          | Own props                                   | Description                                                   |
| ------------- | ------------------------------------------- | ------------------------------------------------------------- |
| `Tabs`        | `value`, `defaultValue`, `onValueChange`    | The root                                                      |
| `TabsList`    | `aria-label` (required), `sticky` (`false`) | The row; `sticky` sticks it under the top bar while scrolling |
| `TabsTrigger` | `value`                                     | One tab; the label from i18n                                  |
| `TabsContent` | `value`                                     | The panel, named by its tab                                   |

## States

| State    | Look                                                                               |
| -------- | ---------------------------------------------------------------------------------- |
| Inactive | `--cp-text-secondary`, `--cp-type-label`, 44 high (`--cp-touch-target`), 24 apart  |
| Hover    | `--cp-text-primary`, only under `(hover: hover)`                                   |
| Active   | `--cp-text-primary` and a 2 px `--cp-text-primary` underline over the row hairline |
| Focus    | `--cp-focus-ring` 2 px inset on `:focus-visible`                                   |
| Sticky   | `--cp-surface-page` under the bar (56 + the top safe area)                         |

No fill and no pill. The row has an inset hairline `--cp-border-default` and scrolls sideways if it
does not fit.

## Accessibility and i18n

- `role="tablist"` named by `aria-label` (`group:page.tabs.label`, "Group sections"), `tab` with
  `aria-selected`, `tabpanel` named by its tab (e2e selects `getByRole('tab', { name })` and
  `getByRole('tabpanel', { name })`).
- Keyboard: Tab into the selected tab, Left / Right move and select (Radix roving focus), Tab
  again into the panel.

## Example

```tsx
<Tabs value={activeTab} onValueChange={setActiveTab}>
    <TabsList aria-label={t('page.tabs.label')} sticky>
        <TabsTrigger value="expenses">{t('page.tabs.expenses')}</TabsTrigger>
        <TabsTrigger value="balances">{t('page.tabs.balances')}</TabsTrigger>
    </TabsList>
    <TabsContent value="expenses">…</TabsContent>
    <TabsContent value="balances">…</TabsContent>
</Tabs>
```

## Platform mapping

Platforms board row "Tabs":

| Platform | Component               |
| -------- | ----------------------- |
| Web (M3) | Secondary tabs          |
| iOS      | Custom (underline tabs) |
| Flutter  | `TabBar` + `TabBarView` |

Max 3 on a phone, underline; Flutter: `SliverPersistentHeader` for the sticky row.
