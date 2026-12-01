# PullToRefresh

`import { PullToRefresh } from 'basics/pull-to-refresh';` (named export; type
`PullToRefreshProps`, constant `PULL_THRESHOLD_PX`).

## Purpose

Pull to refresh (ChipIn-one/chipin-frontend#1015, Platforms board "Pull to refresh"): a touch pull
down at the top of the page refetches the page's TanStack queries, with one circular spinner under
the top bar.

## When to use

- Home (the dashboard queries), group Expenses (the group detail and its activity), Friends (the
  known users) and Activity (the feed). Not on forms, settings or sheets.
- The page passes `onRefresh`: the queries' `refetch` (`Promise.all`), never a local patch of
  balances (the server is the source of truth), through `usePullToRefresh` (`hooks/`), which also
  gives `disabled`: no refresh while the network is not usable (the queries are `offlineFirst`, a
  refetch would pause and never settle), and the spinner ends when the refetch settles, the
  network goes away or after 15 s (`PULL_TO_REFRESH_CAP_MS`).
- A failed refresh while the page shows data is a visible `RefreshErrorRow`
  (`components/refresh-error-row`: one line, secondary sm Retry, `role="alert"`) on Friends,
  Activity and group Expenses; the Dashboard keeps its own row. This component shows no error.

## Props

Source: [`basics/pull-to-refresh/PullToRefresh.tsx`](../../../apps/app/src/basics/pull-to-refresh/PullToRefresh.tsx).

| Prop        | Type                     | Default  | Description                                            |
| ----------- | ------------------------ | -------- | ------------------------------------------------------ |
| `onRefresh` | `() => Promise<unknown>` | required | Refetches; the spinner stays until the promise settles |
| `disabled`  | `boolean`                | `false`  | No pull starts (offline)                               |
| `children`  | `ReactNode`              | required | The page content under the top bar                     |

## Behaviour and states

- Touch only (`touchstart` / `touchmove` / `touchend`): a mouse or the keyboard never triggers it.
- It starts only with the page at the top (`scrollY` 0) and a downward pull; the pull has a 0.5
  resistance, starts a refresh past 64 (`PULL_THRESHOLD_PX`) and stops at 96. The listeners are
  passive and it never calls `preventDefault`, so it never fights the native scroll; once the page
  scrolls the gesture is the scroll's.
- One refresh at a time: a pull while refreshing starts nothing.
- The signed-in shell sets `overscroll-behavior-y: contain` on the root, so the browser's own
  pull to refresh (Chrome Android reloads the page) does not run with it.

| State      | Look                                                                                                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Idle       | Nothing                                                                                                                                                                                  |
| Pulling    | A 32 circle (`--cp-surface-card`, `--cp-elevation-1`), a 3 px ring in `--cp-border-default` with an `--cp-accent-text` arc, turning with the pull; 60 % opacity until past the threshold |
| Refreshing | The circle holds at 64 and spins; under `prefers-reduced-motion` it does not spin                                                                                                        |

## Accessibility and i18n

- The spinner is decorative; while refreshing a polite live region says
  `common:pullToRefresh.refreshing` ("Refreshing" / «Обновление»).
- Pull to refresh is an extra: every page keeps its visible Retry for a failed load, and the data
  refreshes on focus and reconnect anyway.

## Example

```tsx
const refetchPage = () => Promise.all([balancesQuery.refetch(), groupsList.refetch()]);
const pullToRefresh = usePullToRefresh(refetchPage);

<PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
    <InternalPageColumnsFromSm sidePanel={sidePanel}>{content}</InternalPageColumnsFromSm>
</PullToRefresh>;
```

## Platform mapping

Platforms board rows "PullToRefresh" and "Pull to refresh":

| Platform | Component                     |
| -------- | ----------------------------- |
| Web (M3) | Pull to refresh indicator     |
| iOS      | Refresh control (custom look) |
| Flutter  | `RefreshIndicator`            |

One circular spinner under the top bar (the M3 RefreshIndicator look on both); Home, group
Expenses, Friends, Activity.
