# Money: amounts, debt direction and amount input

Applies [principles.md](../principles.md) 2, 3 and 7 to every place that shows or takes money.
Paths are inside `apps/app/src`. Component cards: [Amount](../components/amount.md), [BalanceText](../components/balance-text.md), [BalanceSummaryCard](../components/balance-summary-card.md), [AmountInput](../components/amount-input.md).

## Output goes through `Amount`

- Every amount on screen is rendered by `Amount` (`basics/numbers`) or by a basic built on it:
  `BalanceText` (`basics/balance-text`), `BalanceSummaryCard` (`basics/balance-summary-card`),
  `OwnDebtAmount` (`components/list-rows`). Feature and page code never formats money itself.
- The currency is always next to the number: pass `tokenCode` to `Amount` (`currency` to
  `BalanceSummaryCard` and `OwnDebtAmount`, entries with `currency` to `BalanceText`). A balance
  without its currency is a bug.
- Approximate amounts after a currency conversion carry the `~` prefix through `customPrefix`, as
  in [`GroupCard`](../../../apps/app/src/components/group-card/GroupCard.tsx). Tiny amounts render
  as `< 0.01 USD` inside `Amount`; do not round them away yourself.

## Debt colors

The three debt roles exist once, in [`tokens.css`](../../../packages/tokens/tokens.css) and in
`PROP_COLOR` ([tokens.md](../tokens.md#radix-color-props-prop_color)):

| Direction    | CSS (CSS Modules)        | Radix `color` prop       |
| ------------ | ------------------------ | ------------------------ |
| You are owed | `var(--cp-debt-owed)`    | `PROP_COLOR.debtOwed`    |
| You owe      | `var(--cp-debt-owing)`   | `PROP_COLOR.debtOwing`   |
| Settled      | `var(--cp-debt-settled)` | `PROP_COLOR.debtSettled` |

- New and touched money code takes its color only from this table. No `color="green"`,
  `"red"`, `"grass"`, `"tomato"` or `"gray"` literal on a money element, and no per-screen
  shade.
- The direction comes from `getBalanceDirection` (`helpers/currencies`), not from a local
  `> 0` check.

Every money color in `apps/app/src` comes from `PROP_COLOR` since ChipIn-one/chipin-frontend#1007
(a palette literal in a JSX `color` attribute is the lint error `[prop-color-roles]`).
`BalanceSummaryCard` and `OwnDebtAmount` take their direction from `getBalanceDirection`;
`BalanceText` gets it from the caller's `entities/balance` partition. The rest still decides the
direction locally:

- Local sign checks: `GroupCard`, `EventExpense`.

They move to `getBalanceDirection` when a design-system task touches them.

## Direction in words and color together

- A debt is never told by sign or color alone. Visible words stand next to the amount: "You are
  owed", "You owe" or "Settled up" (`common:balances.*`) for balances; activity events use their
  own verbs ("You lent", "You borrowed").
- Reference for the layout: [`BalanceText`](../components/balance-text.md) shows the words and
  the absolute amount in one coloured line; [`BalanceSummaryCard`](../components/balance-summary-card.md)
  puts the words under the hero.
- `VisuallyHidden` words (as in `GroupCard`) serve screen readers only; on their own they do not
  meet this rule. They are enough only when the same words are visible nearby (a column or card
  titled "You owe").

- Show the absolute value next to the words (`Math.abs`, or `Amount`'s default `isAbsolute`);
  `+` is used only for an "owed" hero (`BalanceSummaryCard`). Never show a minus sign to mean "you
  owe".

Today `GroupCard` shows direction to sighted users by colour only, with hidden words
(`FriendListItem` shows the words since #1008, `DashboardSummary` since #1012). Fix it when a
task touches it.

## One large amount per screen

- A screen has at most one key amount shown: the hero of
  [`BalanceSummaryCard`](../components/balance-summary-card.md) (`--cp-type-amount-hero` 28/36
  bold, tabular numbers), the total balance on the dashboard, the group balance on the group page.
  It is level 3 of the [visibility scale](hierarchy.md#visibility-scale).
- Other shown amounts on the same screen are body or caption size (list rows, the summary split).
- Sizes of shown amounts come from a `--cp-type-*` role in a CSS Module or a Radix `size` prop,
  never a raw `font-size`.

The two large amount inputs set `font-size` and `font-weight` in their CSS Modules
(`ExpenseAmountFields.module.css`, `SettlementAmountField.module.css`) with
`var(--cp-font-size-*)` and `var(--cp-font-weight-*)`.

## Input goes through `AmountInput`

- Every money field is `AmountInput` (`basics`): it sets `inputMode="decimal"`, parses through
  `parseAmountInput` (`helpers/numbers`) and limits fraction digits (`maxFractionDigits`, default
  `2`, `null` for none). Do not use a raw `TextField` or `type="number"` for money. If its
  contract does not fit, extend `AmountInput`; do not fork it in a feature.
- The label sits above the field (see [forms.md](forms.md)); the currency is visible next to the
  field: a currency `Select` or the static code beside it, as in `SettlementAmountField`
  (settle-up). The amount and its currency are one pair and may sit side by side on phones. (In
  the expense modal the currency select is a separate cell, below the amount on phones.)
- Split rows keep a fixed money column (112 for an amount, 88 for a percent or a share count) so
  the values line up down the list ([SplitEditor](../components/split-editor.md)).

The split rows of [SplitEditor](../components/split-editor.md) take amounts, percents and shares
in an inline `TextField` with the unit inside (the currency code, "%", the shares unit); the
expense modal store parses and limits what is typed (#1012 kept its input rules). The amount field
moves to `AmountField` (`variant="inline"`) in a later task that aligns the two input rules.

## Forbidden

- Formatting money outside `Amount`: `toFixed`, `Intl.NumberFormat`, `toLocaleString` or a string
  template in feature or page code.
- A balance or amount without its currency code.
- A debt direction told only by color, or only by sign.
- Changing the color of an amount per screen, or any debt color outside the table above.
- Two hero amounts on one screen.
- A money field that is not `AmountInput`.
