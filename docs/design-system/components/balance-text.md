# BalanceText

`import { BalanceText } from 'basics/balance-text';` (named export; also types
`BalanceTextEntry`, `BalanceTextKind`, `BalanceTextProps`).

## Purpose

The viewer's own balance in words (ChipIn-one/chipin-frontend#1012, Comp-Lists board
"BalanceText and Amount"): "You are owed 45 USD", "You owe 20 USD" or "Settled up". Three kinds,
`owed`, `owe` and `settled`, in the debt colours, always with the currency code and never a minus
sign. The amounts go through [Amount](amount.md). It replaced `DebtAmount`, `OwedStatusText` and
`BalanceSummaryText`.

## When to use

- The viewer's balance with a member as a row's secondary line (Group Balances tab).
- The viewer's net of a day in the activity feed (the date divider).
- The per-currency balances behind "Show balance details" on the dashboard.
- Not for a debt between other people or a payment: those are neutral text (the row recipes'
  `RowAmount tone="neutral"`). Not for a row's trailing amount with its words under it: that is
  `OwnDebtAmount` ([list-rows.md](list-rows.md)). Not for the hero of a screen:
  [BalanceSummaryCard](balance-summary-card.md).

## Props

Source: [`basics/balance-text/BalanceText.tsx`](../../../apps/app/src/basics/balance-text/BalanceText.tsx).

| Prop        | Type                               | Default     | Description                                                  |
| ----------- | ---------------------------------- | ----------- | ------------------------------------------------------------ |
| `owed`      | `readonly Money[]`                 | `[]`        | Nets owed to the viewer, one per currency                    |
| `owe`       | `readonly Money[]`                 | `[]`        | Nets the viewer owes, one per currency; shown without a sign |
| `size`      | `'caption' \| 'body-sm' \| 'body'` | `'caption'` | `--cp-type-caption`, `--cp-type-body-sm` or `--cp-type-body` |
| `align`     | `'start' \| 'end'`                 | `'start'`   | `end` in a right-hand slot (the date divider)                |
| `id`        | `string`                           | —           | Target of an `aria-controls` (the dashboard details)         |
| `className` | `string`                           | —           | Layout from the caller                                       |

Pass a partition from `partitionBalances` (`entities/balance`) or, for a group member,
`selectMemberBalancePartition` (`store/groupsSelectors`); the component does no sign arithmetic. Amounts: `Amount
type="summary"` in the currency minor units (no `precision`), tabular numbers, the code after the number.

## States

| Kind      | Text                            | Colour              |
| --------- | ------------------------------- | ------------------- |
| `owed`    | "You are owed 10 USD, 5 EUR"    | `--cp-debt-owed`    |
| `owe`     | "You owe 20 USD"                | `--cp-debt-owing`   |
| `settled` | "Settled up" (both lists empty) | `--cp-debt-settled` |

`owed` and `owe` may show together, one line each. Each line carries `data-kind`. Loading,
error, disabled: n/a (the screen handles them).

## Accessibility and i18n

- The words are visible text, never only colour or a sign (`common:balances.youAreOwed`,
  `youOwe`, `settledUp`); the line reads as one sentence.
- Russian lines start with a capital letter (#727).

## Example

```tsx
import { BalanceText } from 'basics/balance-text';

<BalanceText {...selectMemberBalancePartition(member)} />;
```

## Platform mapping

| Platform | Component                               |
| -------- | --------------------------------------- |
| Web (M3) | Custom                                  |
| iOS      | Custom                                  |
| Flutter  | `Text` + `FontFeature.tabularFigures()` |

Currency code always; debt words, never a minus.
