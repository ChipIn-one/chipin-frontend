# BalanceSummaryCard / BalanceHeader

`import { BalanceSummaryCard } from 'basics/balance-summary-card';` (named export; also types
`BalanceSummaryAmount`, `BalanceSummaryCardProps`, `BalanceSummarySplit`).

## Purpose

The one balance summary (ChipIn-one/chipin-frontend#1012, Comp-Lists board "BalanceSummaryCard /
BalanceHeader", Flow-Group boards): a secondary label, one hero amount (`--cp-type-amount-hero`
28/36, tabular) in the debt colour with its words under it, and the split "You are owed X / You
owe Y" under secondary captions (neutral, or in the debt colours with `splitTone="debt"`). A
[Card](card.md). It replaced `OwedToYouCard`, `YouOweCard`, `TotalBalanceCard`,
`SummaryDebtCards`, the card body of `DashboardSummary` and `BalanceBadges`.

## When to use

| Screen                     | Use                                                                               |
| -------------------------- | --------------------------------------------------------------------------------- |
| Dashboard                  | `DashboardSummary`: "Across all groups", hero, split, per-currency details (#437) |
| Group, side column (`sm`+) | `GroupSummary`: "In Lisbon trip", hero, split                                     |
| Group, phone               | `GroupSummary variant="header"`: hero and caption in one row (`layout="header"`)  |
| Friend                     | `labelLeading` avatar 24 + name, hero, `caption`, per-group lines, Settle up      |

- One hero amount per screen: the screen's other amounts are body or caption size.
- Not for a list of balances: rows with `OwnDebtAmount` or [BalanceText](balance-text.md).

## Props

Source:
[`basics/balance-summary-card/BalanceSummaryCard.tsx`](../../../apps/app/src/basics/balance-summary-card/BalanceSummaryCard.tsx).

| Prop           | Type                                      | Default     | Description                                                                                                     |
| -------------- | ----------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| `layout`       | `'card' \| 'header'`                      | `'card'`    | `header`: the phone group row, hero + caption beside `action`                                                   |
| `label`        | `ReactNode`                               | —           | Secondary caption above the hero ("Across all groups")                                                          |
| `labelLeading` | `ReactNode`                               | —           | Before the label: a friend's 24 avatar                                                                          |
| `balance`      | `{ amount: Money; currency: string }`     | —           | The hero; positive is owed to the viewer. Omit: split only                                                      |
| `caption`      | `ReactNode`                               | by kind     | Replaces "you're owed overall" / "you owe overall" / "settled up"                                               |
| `split`        | `{ owed: Money; owing: Money; currency }` | —           | The split; not shown in `header`                                                                                |
| `splitTone`    | `'neutral' \| 'debt'`                     | `'neutral'` | `debt` (dashboard, #437): a non-zero split amount in `--cp-debt-owed` / `--cp-debt-owing`                       |
| `amountType`   | `'default' \| 'summary'`                  | `'default'` | `Amount` type of the hero and split; `summary` (dashboard, #437): K/M/B like the GroupCard net                  |
| `approx`       | `{ hero?; owed?; owing?: boolean }`       | —           | `~` before each flagged amount: an exchange rate contributed to it (dashboard, #437). Omit: no marker           |
| `hasOwedSign`  | `boolean`                                 | `true`      | `false` (dashboard, #437): no `+` before an owed hero; colour and words carry the direction                     |
| `children`     | `ReactNode`                               | —           | Lines under the split (per-group lines, per-currency `BalanceText`); in `header` under the hero or in its place |
| `action`       | `ReactNode`                               | —           | One secondary sm action (Settle up)                                                                             |
| `isLoading`    | `boolean`                                 | `false`     | Skeletons, `aria-busy`                                                                                          |
| `aria-label`   | `string`                                  | —           | Names the card region ("Your balance in Lisbon trip")                                                           |

Hero: by default `Amount` in the currency minor units (no `precision`); with
`amountType="summary"` the hero and split use compact K/M/B (under 0.01: "< 0.01", no sign). `+`
before an owed hero only (not on the dashboard: `hasOwedSign={false}`), never a minus; the split
never shows a sign, its direction is the caption and the colour. FX marker (#437, the GroupCard
rule of #352): with `approx`, an amount an exchange rate actually contributed to starts with a bare
`~` (`~8.97K USD` on the dashboard; `~+25 USD` where the `+` is kept), in the one non-wrapping
`Amount` prefix. Per amount: the hero if any debt in the net was converted, a split side only if one
of its debts was. Never for same-currency or merely compact amounts; under 0.01 "< 0.01" wins (no
`~`). Group and friend screens pass no `approx`, so they show no marker. Spacing from the board: padding 20 16 16, gap 4; the split
12 above a 1 px `--cp-border-default` line, 12 below, columns split by the same line with 16 inside.

## States

| State    | Shows                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------- |
| Owed     | "+25 USD" in `--cp-debt-owed`, "you're owed overall" (dashboard: "25 USD", or "~25 USD" when converted)             |
| Owe      | "15 USD" in `--cp-debt-owing`, "you owe overall"                                                                    |
| Settled  | "0 USD" in `--cp-debt-settled`, "settled up" (group; the dashboard shows no card without debts, DSH-012)            |
| Net zero | dashboard, opposing debts: "0 USD" in `--cp-debt-settled`, "debts cancel out overall" (`caption`), the split (#437) |
| Loading  | label, hero and split skeletons; the region is `aria-busy`, no amounts                                              |
| No hero  | the per-currency lines of debts without a rate; never "settled up" while a debt exists                              |

## Accessibility and i18n

- A `section` named by `aria-label` when the screen has several regions (the group rail).
- The hero's words are visible text (`common:balances.owedOverall`, `oweOverall`,
  `settledOverall`; the dashboard net zero `netZeroOverall`); the split captions are
  `common:balances.youAreOwed` and `youOwe`.
- Group label and region: `group:page.balanceLabel`, `group:page.balanceRegion`.

## Example

```tsx
import { BalanceSummaryCard } from 'basics/balance-summary-card';

<BalanceSummaryCard
    label={t('summary.totalBalance')}
    balance={{ amount: netTotalInBase, currency: defaultCurrency }}
    split={{ owed: owedTotalInBase, owing: owingTotalInBase, currency: defaultCurrency }}
    splitTone="debt"
    amountType="summary"
    approx={{ hero: isNetConverted, owed: isOwedConverted, owing: isOwingConverted }}
    hasOwedSign={false}
/>;
```

## Platform mapping

| Platform | Component               |
| -------- | ----------------------- |
| Web (M3) | Custom on a filled Card |
| iOS      | Custom                  |
| Flutter  | `Card` + `Column`       |

One hero amount per screen.
