# EmptyState

`import { EmptyState } from 'basics/empty-states';` (the base component) and
`import { EmptyStatePreset } from 'components/empty-state-preset';` (the named presets; screens use
these). Named exports.

## Purpose

What a screen, a section or a list shows when it loaded and there is nothing (KB DSH-022,
ChipIn-one/chipin-frontend#1016; design: page `es1016`, boards e1016-Main and e1016-Presets-Phone).
Two variants:

- `page`: a full screen or a screen section. An optional decorative #763 scene (a hero on a full
  screen, a 120 x 90 spot in a section), a title, one line and at most one action.
- `inline`: a line inside a list or a filter result. A 40 tile with an icon, one line (or a title
  and a line), at most one tertiary sm action (its hit area is 44).

## When to use

- A list or data screen or section with no items: the matching preset.
- A filter or a search that leaves nothing: the inline preset, one line that says whether the
  search or the filter left nothing, plus `Show all` (DSH-006, EXP-066).
- Not for a first run: [OnboardingCard](onboarding-card.md) (`DashboardOnboarding`,
  `GroupNextStep`, `InviteOnboarding`).
- Not for errors or offline as "no data": a failed first load is the `loadError` preset, offline
  with nothing cached is the `offline` preset; a whole page that cannot load is a
  [ResultScreen](result-screen.md) (`OfflineLoadError`).
- Never a picture next to money and never more than one picture on a screen: the summary
  `All settled` and the direct-expense state are inline tiles.

## Props

Source: [`basics/empty-states/EmptyState.tsx`](../../../apps/app/src/basics/empty-states/EmptyState.tsx)
and [`EmptyState.module.css`](../../../apps/app/src/basics/empty-states/EmptyState.module.css).

| Prop          | Variant | Type                         | Default     | Description                                                                                                                       |
| ------------- | ------- | ---------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `variant`     | both    | `'page' \| 'inline'`         | required    | Section or screen, or a line in a list                                                                                            |
| `title`       | both    | `string`                     | required    | Translated; a `p`, not a heading (the screen keeps its title), unless `titleAs`                                                   |
| `description` | both    | `string`                     | —           | One line of explanation                                                                                                           |
| `action`      | both    | `ReactElement`               | —           | The one action at most: a single DS `Button`                                                                                      |
| `art`         | page    | `ReactElement`               | —           | A scene from `components/illustrations`; rendered `aria-hidden`                                                                   |
| `artSize`     | page    | `'hero' \| 'card' \| 'spot'` | `'spot'`    | Hero 280 x 210 (up to 360 x 270 from `md`, title-2 / title-1); card 300 x 225, never wider than the card (DSH-032); spot 120 x 90 |
| `contained`   | page    | `boolean`                    | `false`     | On a card surface: a section among other sections (Home, Solo)                                                                    |
| `titleAs`     | page    | `'h2' \| 'h3'`               | —           | A `section` labelled by the title, rendered as this heading (DSH-032)                                                             |
| `icon`        | inline  | `ReactElement`               | required    | A lucide icon in the 40 tile (`aria-hidden`)                                                                                      |
| `tone`        | inline  | `'neutral' \| 'accent'`      | `'neutral'` | `accent` for a positive line (`All settled`)                                                                                      |

A spot scene is plain (no drifting bars under 160 px wide, [illustrations.md](../illustrations.md)).
The scenes are `EmptyScene` and `ErrorScene` (`components/illustrations`, a `plain` prop drops
the bars).

### Presets

Source: [`components/empty-state-preset/EmptyStatePreset.tsx`](../../../apps/app/src/components/empty-state-preset/EmptyStatePreset.tsx).
`<EmptyStatePreset name="…" />`; each fixes the variant, the scene or icon and the keys. Every
preset takes at most one action.

| `name`               | Where                                                                                                                           | Variant, art                                           | Keys (title / line)                                                                                     | Action                                        | KB        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------- |
| `noGroups`           | Home › Groups, no group                                                                                                         | page, Empty spot, contained                            | `dashboard:groups.emptyTitle` / `groups.emptyDescription`                                               | secondary Create group                        | DSH-011   |
| `noMatchingGroups`   | Home › Groups, filter or search finds nothing                                                                                   | inline, search icon                                    | `dashboard:groups.searchEmptyDescription`, `groups.filterEmptyDescription` or `groups.filterEmptyTitle` | tertiary sm Show all (filter or search on)    | DSH-006   |
| `noActivity`         | Activity page (`size="hero"`), Home feed (`size="spot"`, or `size="textOnly"` when the groups section shows the No groups spot) | page, Empty hero / spot (contained) / none (contained) | `activity:emptyTitle` / `emptyDescription`                                                              | secondary Add expense (absent with the shell) | EXP-065   |
| `noFilteredActivity` | Activity with a type filter                                                                                                     | inline, search icon                                    | `activity:filteredEmptyTitle`                                                                           | tertiary sm Show all                          | EXP-066   |
| `noGroupExpenses`    | Group › Expenses, 2+ members                                                                                                    | page, Empty spot                                       | `group:page.expenses.emptyTitle` / `emptyDescription`                                                   | secondary Add expense (absent with the shell) | EXP-065   |
| `noGroupMembers`     | Group › Balances of a one-member group with a history                                                                           | inline, users icon                                     | `group:page.balances.empty`                                                                             | tertiary sm Invite people                     | DSH-019   |
| `noDebts`            | Home summary, nothing owed                                                                                                      | inline, accent check tile                              | `common:noDebtsTitle`                                                                                   | none                                          | DSH-012   |
| `noDirectFriend`     | Add expense › Friends, no mutual friend                                                                                         | inline, users icon, no art                             | `group:expenses.modal.directNoFriend.title` / `.description`                                            | the editor's own, under the tile              | EXP-067   |
| `noUpdates`          | Activity details, no later event                                                                                                | inline, list icon                                      | `activity:subeventsEmptyTitle` / `subeventsEmptyDescription`                                            | none                                          | —         |
| `offline`            | A block with nothing cached and no network                                                                                      | page, Error spot (or `inline`)                         | `errors:network.offline`                                                                                | none (the offline banner has Retry)           | states.md |
| `loadError`          | A failed first load (Activity, Home, group, Friends, details)                                                                   | page, Error spot                                       | the caller's `title` / `description`                                                                    | secondary Retry (`activity:retryAction`)      | states.md |
| `soloInDevelopment`  | Solo page: `section="activity"` spot, `"summary"` inline                                                                        | page, Empty spot, contained / inline                   | `dashboard:solo.activityTitle` or `solo.summaryTitle` / `solo.inDevelopment`                            | Go to dashboard (secondary / tertiary sm)     | DSH-016   |

`noActivity` also takes `next` (DSH-032, #471): `group`, `friend` or `waiting` (with the one
waiting group's name, or none when several wait) switches to the `activity:emptyNext.*` texts; on
Home (`size="card"`, 300 x 225 art, or `textOnly`) it is a section labelled by its title (h2 below `lg`, h3 under the feed h2), and
`waiting` shows the Invite scene. Screens use `EmptyFeedNextStep` (`components/EmptyFeedNextStep`),
which picks the step from the groups list and the known users: Home shows it above the feed before
the first expense or settlement (the DSH-012 condition), the Activity page as its unfiltered empty
state. `group` and `friend` carry the secondary Add expense below; `waiting` has no Add expense
target, so its one action is the primary `Invite people`, which opens the InviteSheet of the most
recently created waiting group.

The Add expense action is `useEmptyStateAddExpenseAction()` (`components/EmptyStateAddExpenseButton`):
the secondary `Add expense` (the header action and the phone FAB stay the one primary entry, #1159), `undefined` where the shell action is absent (EXP-065). The activity
details header that cannot show its parent uses `EmptyState variant="inline"` directly.

## States

- Empty: this component is the empty state.
- With or without its one action; a preset never shows two.
- Loading, disabled: n/a. Show a skeleton while loading ([skeletons.md](skeletons.md)).
- Error and offline: the `loadError` and `offline` presets.

## Accessibility and i18n

- `data-empty-state="page" | "inline"`; the action box has `data-empty-state-action`.
- The art box and the inline tile are `aria-hidden`; the scenes are `focusable="false"`.
- The title is a `p`, not a heading; the screen keeps its own title. Nothing is focused on mount.
- i18n: `EmptyState` has none (pass translated texts); the preset keys are in the table above.

## Platform mapping

| Variant | Web (Material 3)                                          | iOS HIG                                                       | Flutter                                         |
| ------- | --------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------- |
| page    | custom (no M3 component): art, headline, body, one button | `ContentUnavailableView` (image, title, description, actions) | `Column` (`SvgPicture`, `Text`, `FilledButton`) |
| inline  | `ListItem` with a leading icon and a text button          | list row with a trailing plain button                         | `ListTile` + `TextButton`                       |

## Example

```tsx
import { Button } from 'basics/buttons';
import { EmptyStatePreset } from 'components/empty-state-preset';

<EmptyStatePreset
    name="noMatchingGroups"
    match={match} // 'search' | 'filter' | 'none'
    action={
        <Button variant="tertiary" size="sm" onClick={onShowAll}>
            {showAllLabel}
        </Button>
    }
/>;
```
