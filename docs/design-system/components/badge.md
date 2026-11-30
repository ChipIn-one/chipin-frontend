# Badge

`import { Badge } from 'basics/badges';` (named export; also the types `BadgeProps`,
`BadgeVariant`).

## Purpose

The one badge (ChipIn-one/chipin-frontend#1013, Comp-Lists board "Badge, one size 20"): a
short word on its role surface, in one size. The word carries the meaning; the colour only
supports it. It replaced the one-off Radix `Badge` role and scope badges in three sizes
(`GroupRoleBadge`, the "You" badge, the group card and settle-up badges).

## When to use

- A role or status next to a name or an amount: "Owner", "You", "Settled", "Pending sync",
  "Paid", "Solo", a source currency amount on a group card.
- The group of a ledger entry: [LedgerScopeBadge](ledger-scope-badge.md), built on the neutral
  preset.
- Not a filter or a toggle (that is a [FilterChip](filter-chip.md); badges are never chips), not a
  count dot, not a button. A badge never replaces a sentence: "You owe" stays words.

## Props

Source: [`basics/badges/Badge.tsx`](../../../apps/app/src/basics/badges/Badge.tsx).

| Prop        | Type                                                                  | Default     | Description         |
| ----------- | --------------------------------------------------------------------- | ----------- | ------------------- |
| `variant`   | `'neutral' \| 'success' \| 'danger' \| 'warning' \| 'info' \| 'solo'` | `'neutral'` | The preset          |
| `children`  | `ReactNode`                                                           | required    | One word or a value |
| `className` | `string`                                                              | —           | Caller layout only  |

Every other prop goes to the `<span>` (`data-*`, `id`).

## States

One size: 20 high, 8 side padding, pill, caption 12/16 medium, no wrap. The presets:

| Preset    | Surface                       | Text                             | Example      |
| --------- | ----------------------------- | -------------------------------- | ------------ |
| `neutral` | `--cp-fill-secondary`         | `--cp-text-primary`              | Owner, You   |
| `success` | `--cp-status-success-surface` | `--cp-status-success-badge-text` | Paid         |
| `danger`  | `--cp-status-danger-surface`  | `--cp-status-danger-badge-text`  | Failed       |
| `warning` | `--cp-status-warning-surface` | `--cp-status-warning-badge-text` | Pending sync |
| `info`    | `--cp-status-info-surface`    | `--cp-status-info-badge-text`    | New          |
| `solo`    | `--cp-mode-solo-surface`      | `--cp-mode-solo-text`            | Solo         |

Status text is the badge text role (F13: light step 12, dark step 11; 6.54:1 or more on page and
card); neutral is T5b (11.8:1 or more); solo is `--cp-mode-solo-text` (violet-11) on
`--cp-mode-solo-surface` (violet-3): about 5.5:1 light and 7.3:1 dark. Hover, focus, disabled: n/a (not interactive). Loading:
wrap the badge in a Radix `Skeleton`.

## Accessibility and i18n

- Plain text in a `<span>`: a screen reader reads the word in place. No `role`, no
  `aria-label`.
- The text comes from the caller through i18n (`common:roles.owner`,
  `group:page.membersTab.you`, `group:page.balances.settledBadge`, …).

## Example

```tsx
import { Badge } from 'basics/badges';

{isOwner ? <Badge>{t('common:roles.owner')}</Badge> : null}
<Badge>{t('group:page.balances.settledBadge')}</Badge>;
```

## Platform mapping

Platforms board row "Badge":

| Platform | Component                            |
| -------- | ------------------------------------ |
| Web (M3) | Custom (the M3 Badge is a count dot) |
| iOS      | Custom                               |
| Flutter  | `DecoratedBox` + `Text`              |

One size 20; the word carries the meaning.
