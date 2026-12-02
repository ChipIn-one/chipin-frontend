# Skeletons

Primitives: `import { SkeletonBlock, SkeletonGroup, RowSkeleton, CardSkeleton, BalanceHeaderSkeleton } from 'basics/skeleton';`
Screen skeletons: `import { ActivityFeedSkeleton, ActivityDateDividerSkeleton, FriendsPageSkeleton, GroupsCardsSkeleton } from 'components/skeletons';`
and `import { ActivityEventSkeleton } from 'components/skeletons/activity-event-skeleton';`
(all named exports).

## Purpose

Loading placeholders in the shape of the real screen part, so nothing jumps when the data arrives
(KB DSH-023, ChipIn-one/chipin-frontend#1016; design: board e1016-Skeletons). The screen
skeletons are assembled from a few primitives; no placeholder text.

## When to use

- A list or data screen part while its first data loads.
- `BalanceSummaryCard` has built-in loading (`isLoading`); use that instead of a separate
  skeleton. A list row placeholder is `ListRowSkeleton` (`basics/list`, built on `SkeletonBlock`).
- Whole route loading with no known layout: [ChipInLoader / PageLoader](chipin-loader.md).
- A new screen gets its own skeleton in `components/skeletons`, assembled from the primitives in
  a `SkeletonGroup`. No spinner over a skeleton.

## Props

Sources: [`basics/skeleton/Skeleton.tsx`](../../../apps/app/src/basics/skeleton/Skeleton.tsx),
[`Skeleton.module.css`](../../../apps/app/src/basics/skeleton/Skeleton.module.css) and the files of
[`components/skeletons`](../../../apps/app/src/components/skeletons/).

| Component                     | Prop                                       | Type                                                                    | Default             | Description                                                                      |
| ----------------------------- | ------------------------------------------ | ----------------------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------- |
| `SkeletonBlock`               | `shape`                                    | `'line' \| 'title' \| 'hero' \| 'avatar' \| 'tile' \| 'chip' \| 'icon'` | `'line'`            | 12 / 14 / 32 tall bars (radius 6, hero 9), 40 circle or tile, 36 pill, 44 circle |
| `SkeletonBlock`               | `width`                                    | `` `${number}%` ``                                                      | 100 %               | Bar width as a share of its row                                                  |
| `SkeletonGroup`               | `label`                                    | `string`                                                                | required            | What loads, translated; the container is `aria-busy`                             |
| `RowSkeleton`                 | `leading`, `hasTrailing`, `hasDescription` | `'avatar' \| 'tile' \| 'none'`, `boolean`, `boolean`                    | avatar, false, true | 64 row: 60 % title 14, 40 % meta 12, a 56 amount block                           |
| `CardSkeleton`                | `children`                                 | `ReactNode`                                                             | —                   | Card surface; without children a 50 % title and lines of 85 / 70 %               |
| `BalanceHeaderSkeleton`       | —                                          | —                                                                       | —                   | Label 35 %, hero 60 % x 32, split row of two 70 % lines                          |
| `ActivityFeedSkeleton`        | `isShowSummary`                            | `boolean`                                                               | `false`             | Date divider (with the day's sum) and eight event rows                           |
| `ActivityDateDividerSkeleton` | `isShowSummary`                            | `boolean`                                                               | required            | Date block, the rule, the sum block                                              |
| `ActivityEventSkeleton`       | —                                          | —                                                                       | —                   | One event: a card with a tile row and the amount                                 |
| `FriendsPageSkeleton`         | —                                          | —                                                                       | —                   | Three currency cards with two friend rows each                                   |
| `GroupsCardsSkeleton`         | —                                          | —                                                                       | —                   | Section header (title, two 44 icons), three chips, three group rows              |

## States

- Loading: these are the loading states. The fill is `--cp-fill-pressed` (olive-a3) pulsing to
  `--cp-fill-secondary` (olive-a4); under `prefers-reduced-motion: reduce` the blocks are static.
- Default, empty, error, disabled: n/a.

Screen-level rules: [patterns/states.md](../patterns/states.md).

## Accessibility and i18n

- The container (`SkeletonGroup`) has `role="status"`, `aria-busy="true"` and an `aria-label`
  ("Loading activity"); every block, row and card is `aria-hidden` (DSH-023).
- Keys (namespace `skeletons`): `loading.activity`, `loading.groups`, `loading.friends`.
- Data attributes for tests: `data-skeleton-group`, `data-skeleton-block`,
  `data-activity-date-divider-skeleton`, `data-activity-date-divider-summary-skeleton`,
  `data-activity-event-skeleton`.

## Platform mapping

| Part     | Web (Material 3)         | iOS HIG                          | Flutter                                          |
| -------- | ------------------------ | -------------------------------- | ------------------------------------------------ |
| Skeleton | custom (no M3 component) | `redacted(reason: .placeholder)` | `Container` blocks (static under reduced motion) |

Reduced motion: web `prefers-reduced-motion`, iOS `UIAccessibility.isReduceMotionEnabled`,
Android `ANIMATOR_DURATION_SCALE` 0: all three show static blocks.

## Example

```tsx
import { GroupsCardsSkeleton } from 'components/skeletons';

if (isLoading) {
    return <GroupsCardsSkeleton />;
}
```
