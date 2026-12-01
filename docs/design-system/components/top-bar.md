# TopBar

`import { TopBar, BackLink } from 'basics/top-bar';` (named exports; types `TopBarProps`,
`TopBarVariant`, `BackLinkProps`). `BackLink` is the back control alone, for a page header
without a TopBar (the desktop group header).

## Purpose

The one page header of the app (ChipIn-one/chipin-frontend#1015, Comp-Nav board "TopBar
variants"): 56 high (`--cp-bar-height`) plus the top safe area, the title always a heading and
always left, back = chevron-left 24 in a 44 hit with a translated name and no text, icon buttons 44. It replaced the six header bars (`Header` on app pages, `HeaderNav`, `DashboardHeader`,
`FriendsPageHeader`, `SettingsPageHeader`, `PageBreadcrumb`, the group cover back button).

## When to use

- **large:** a top-level section (Home, Friends, Activity, Settings). The actions row, then the
  title-1 heading below it; once the title scrolls under the bar the bar shows the title (title-2)
  and a hairline.
- **compact:** a pushed page (the activity history): back + title-2 heading + actions.
- **on-cover:** a page with a cover photo (the group page). The cover holds the page heading; the
  bar pins the on-media back and actions at safe-area-inset-top + 8 over it and turns into the
  solid compact bar (card surface, hairline, title-3, ghost controls) once the cover has scrolled
  away. It sticks in the page flow (never fixed), so an offline banner above pushes it down. From
  `sm` the group page shows the desktop header instead (`GroupDesktopHeader`).
- One TopBar per page, first in the page. Not for sheets and dialogs (their header is in
  [Overlays](overlays.md)).

## Props

Source: [`basics/top-bar/TopBar.tsx`](../../../apps/app/src/basics/top-bar/TopBar.tsx).

| Prop                | Type                                 | Default     | Description                                                                                     |
| ------------------- | ------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------- |
| `variant`           | `'large' \| 'compact' \| 'on-cover'` | `'compact'` | See When to use                                                                                 |
| `title`             | `ReactNode`                          | required    | The page title (i18n): the heading of large and compact, the collapsed label of on-cover        |
| `headingLevel`      | `1 \| 2`                             | `1`         | The heading level of the title                                                                  |
| `backTo`            | `To`                                 | —           | The parent page: shows back. With an in-app history entry it goes back; opened directly, a link |
| `actions`           | `ReactNode`                          | —           | Right-aligned: `IconButton`s (24 icons in the bar) and at most one `Button`                     |
| `collapseTargetRef` | `RefObject<HTMLElement \| null>`     | —           | on-cover: the cover the bar collapses after                                                     |
| `className`         | `string`                             | —           | Caller layout                                                                                   |

The root is a fragment (the bar, then the large title), so the sticky bar sticks inside the page
column. Collapse uses an `IntersectionObserver` on the large title or the cover, below the bar's measured
height (56 plus the top safe area, plus 2 on a cover; measured again on resize); without one the
bar stays expanded.

Compositions: `HomeTopBar` (`components/home-top-bar`, the Home and Solo pages: the mode switch for
an admin, the developer menu below `lg`, Add expense from `sm`), `FriendsTopBar` (Add friend, Add
expense).

## States

| State              | Look                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| Default            | `--cp-surface-page`, `--cp-text-primary`; title `--cp-type-title-2`; large title `--cp-type-title-1` |
| Collapsed          | The bar title shows (aria-hidden copy), inset hairline `--cp-border-default`                         |
| on-cover           | Transparent, `--cp-media-on`, on-media `IconButton`s (40 scrim circle in the 44 hit)                 |
| on-cover, scrolled | `--cp-surface-card`, hairline, title `--cp-type-title-3`, the controls drawn ghost                   |
| Back, focus        | The `IconButton` focus ring (T9)                                                                     |

Below `sm` the bar bleeds over the page gutter (`--cp-gutter`), with 4 side padding.

## Accessibility and i18n

- The title is a real heading (`h1` by default) in large and compact. The bar copy shown when
  collapsed is `aria-hidden`, so a page has one heading with that name. On the group page the cover
  heading is the page heading.
- Back is a real link (`<a href>` to `backTo`) named `common:buttons.back`; a plain click goes back
  in history when the app has an entry before (React Router's history index `idx` > 0, so a
  replace from the first entry, as after the invite join or the OAuth callback, opens the parent
  instead of leaving the app; the browser and Android back stay in step), a
  modifier click opens the parent in a new tab. It is always shown on a pushed page: an installed
  iOS PWA has no edge-swipe back.
- Icon-only actions need a translated `aria-label` (`IconButton` requires it).

## Example

```tsx
import { TopBar } from 'basics/top-bar';

<TopBar variant="compact" title={t('subeventsTitle')} backTo={ROUTES.ACTIVITY} />;

<TopBar variant="large" title={t('friends:title')} actions={<AddExpenseButton type="desktop" />} />;

<TopBar
    variant="on-cover"
    title={group.name}
    backTo={ROUTES.DASHBOARD}
    actions={<EditGroupAction group={group} />}
    collapseTargetRef={coverRef}
/>;
```

## Platform mapping

Platforms board rows "TopBar", "Back" and "Compact title":

| Platform | Component                                                                     |
| -------- | ----------------------------------------------------------------------------- |
| Web (M3) | Top app bar, small and large (scrolled: on-scroll container colour)           |
| iOS      | Navigation bar, inline and large title                                        |
| Flutter  | `AppBar`, `SliverAppBar.large` (pinned; the cover: `SliverAppBar` with media) |

Back = chevron-left 24 in a 44 hit, no text label, top-left, always shown (iOS shows the previous
title, M3 an arrow: one icon reads on both and long group names do not truncate it); Android
system back works. Titles are left (iOS centres the inline title) so long names and the desktop
layout fit. Flutter: `CupertinoPageRoute` gives the iOS edge swipe.
