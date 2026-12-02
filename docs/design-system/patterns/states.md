# States: loading, empty, error, offline and toasts

Every screen or block that shows loaded data handles four states besides "data". Paths are inside
`apps/app/src`. Component cards: [EmptyState](../components/empty-state.md), [skeletons](../components/skeletons.md),
[Banner](../components/banner.md), [Toast](../components/toast.md),
[ResultScreen](../components/result-screen.md).

## The four states

| State   | Show                                                 | Never                              |
| ------- | ---------------------------------------------------- | ---------------------------------- |
| Loading | A skeleton of the same layout                        | A centered spinner for the content |
| Empty   | An `EmptyStatePreset` with at most one action        | Blank space, or ad-hoc markup      |
| Error   | Inline, where the data would be, with a Retry button | A toast, or a "no data" variant    |
| Offline | The offline Banner (pill over dialogs); data stays   | A blocking modal                   |

Reference: [`ActivityList`](../../../apps/app/src/features/activity/ActivityList.tsx) checks them
in order: loading -> skeleton, first load failed -> error with Retry, offline with nothing cached
-> offline notice, then the list (`ActivityEventsList`, which falls back to the `noActivity`
preset when it is empty).

## Loading: skeletons

- Use the skeleton of the screen: `ActivityFeedSkeleton`, `FriendsPageSkeleton`,
  `GroupsCardsSkeleton` (`components/skeletons`); a balance summary has its own
  (`BalanceSummaryCard isLoading`). For a single value, Radix `Skeleton` around the real element
  (as `Avatar` does with `isLoading`).
- A new data screen adds its skeleton to `components/skeletons`, assembled from the primitives of
  `basics/skeleton` (`SkeletonBlock`, `RowSkeleton`, `CardSkeleton`, `BalanceHeaderSkeleton`) in
  the same layout as the loaded screen, inside a `SkeletonGroup` (`aria-busy`, a label; KB
  DSH-023). The blocks are static under reduced motion.
- A small `Spinner` is fine only for "loading more" under a list that is already on screen
  (infinite scroll), inside a button (`loading` prop), and next to a control that saves on change
  (with status text, as the `Switch` in `GroupSettingsTab`). `PageLoader` is for route-level waits
  (lazy routes, route guards, sign-in callbacks), not for a block's data.

## Empty: `EmptyState`

- `EmptyState` (`basics/empty-states`) is the only empty screen, in two variants (KB DSH-022):
  `page` (a full screen or a section: an optional decorative #763 scene, hero 280 x 210 or spot
  120 x 90, a title, one line and at most one action) and `inline` (a line in a list or a filter
  result: a 40 tile, one line, at most one tertiary sm action).
- A screen uses a named preset, `EmptyStatePreset` (`components/empty-state-preset`): `noGroups`,
  `noMatchingGroups`, `noActivity`, `noFilteredActivity`, `noGroupExpenses`, `noGroupMembers`,
  `noDebts`, `noDirectFriend`, `noUpdates`, `soloInDevelopment`, and for errors and offline
  `loadError` and `offline`. A new empty case is a new preset there, never new markup in a page.
- One action at most, and it is the screen's next step ("Create group", "Invite a friend"),
  following [principles.md](../principles.md) 5.
- A filter or search that leaves nothing is one inline line that says which (search or filter)
  plus a tertiary sm `Show all` (DSH-006, EXP-066).
- One picture per screen, never next to money: `noDebts` and `noDirectFriend` are inline tiles.
  In the expense editor (EXP-067) the editor's own primary invite and the tertiary switch to an
  eligible group sit under the `noDirectFriend` tile. Without an invite token its action is Retry.
- Empty is only for "loaded, and there is nothing". It never stands in for an error or for
  offline with nothing cached.
- First-run screens use [OnboardingCard](../components/onboarding-card.md) (`DashboardOnboarding`,
  `GroupNextStep`, `InviteOnboarding`), which follows the same rules.

## Error: inline with Retry

- A failed first load renders in place of the content: the `loadError` preset, a spot with the
  #763 Error scene, the block's error title and description from i18n, and a DS `Button`
  `secondary` Retry with a `RefreshCwIcon` (`activity:retryAction`) that calls `onRetry` to
  refetch (Activity, Home, group page, Friends, activity details).
- A failed next page keeps the loaded list and shows a `secondary` `sm` Retry button below it
  (`ActivityList`, `GroupTabsContent`).
- Whole-app failures are not screen states: a route render or loader error goes to
  `RouteErrorView` (every route's `errorElement`), a crash outside the router to
  `GlobalErrorBoundary`. The only full-screen blocks are `BackendUnavailableGate` (backend down)
  and `UpdateRequiredScreen` (app version too old).

## Banners and result screens

- A notice about the page or section is a `Banner` (`basics/banner`) in the page flow: `info`
  (neutral, never the accent), `warning`, `danger` (a failure) or `success`. Never a raw Radix
  `Callout`. Every `danger` or offline banner has a visible Retry action (`BannerAction`); no
  gesture-only recovery.
- A page that cannot show its content is a `ResultScreen` (`basics/result-screen`): 404, group not
  found (GRP-017), an invalid or expired invite, backend down, a crash, an update. One primary
  action; the danger tile only when something failed or expired.

## Offline

- Offline is shown by status, not a modal. `OfflineBanner` (`components/offline-banner`) is the
  inline warning `Banner` with Retry; it is already mounted by `InternalPageLayout` (every signed-in
  page) and the route guard (`GuardLoader`), so screens never add their own. `OfflineStatus`
  (`components/offline-status`) is the compact pill (warning status role) on top of dialogs and
  sheets (NET-004); it has no controls and the Banner does not replace it (mounted once in `app/router/TopLayer.tsx`).
- Cached data stays on screen while offline. A block with nothing cached shows the `offline`
  preset (the Error scene spot, `errors:network.offline`, `inline` under a summary card) with no
  Retry. The page banner has Retry, and the load resumes by itself on reconnect. A whole page with
  nothing cached on a cold start shows `OfflineLoadError` (`features/routing/internal`), a
  `ResultScreen` with the one primary Retry.
- Buttons of online-only actions are wrapped in `OnlineOnly` / `OnlineOnlyGroup`
  (`components/online-only`) with the action from `constants/onlineOnlyActions.ts`: they stay
  visible, are disabled offline and say why. Do not hide them.
- A balance that excludes unsent operations carries `OutboxBalanceCaption`.

## Toasts

- Toasts (`toast` from `helpers/toast`, the one wrapper over sonner, rendered by `AppToaster` in
  `app/router/TopLayer.tsx`; [card](../components/toast.md)) report the result of an action the
  user just took: saved, created, copied, failed to save (including "you are offline" when the
  action could not run). One at a time; success 4 s, error until dismissed, Undo 6 s.
- Allowed system events, the only exceptions: the result of a queued offline operation
  (`ConflictNotices`, a toast and never a dialog), session and token problems (`useAuthToasts`), the PWA
  update and install messages, and the public site's language suggestion.
- Never a toast for a load error, for an empty screen or for the offline status itself: those are
  the inline states above.
- The text comes from i18n (`toasts:*`, `errors:*`, or the API error mapping
  `resolveApiErrorMessageFromError`). A failed mutation keeps the user's input on screen (the modal
  or form stays open), and the toast says what failed.

## Forbidden

- A data screen without one of the four states.
- A full-screen spinner or `PageLoader` for one block's data.
- Empty-screen markup outside `basics/empty-states`, or an empty state with two actions.
- An error shown only as a toast, or shown as "no data".
- A modal or a hidden screen for offline.
