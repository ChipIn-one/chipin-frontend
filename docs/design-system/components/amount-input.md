# AmountInput

`import { AmountInput } from 'basics';` (named export).

## Purpose

The legacy bare money input: a Field family box (`FieldBox`, #1009) with a decimal input that
accepts only valid decimal input and limits fraction digits. It has no label, hint or error of
its own.

## When to use

- Only Settle up (`SettlementAmountField`) until #1010 moves it to
  [AmountField](field.md). Every new money input (expense amount, split rows) is `AmountField`.
- Not for non-money numbers: use [`TextInput`](../components.md) from `basics`.
- Not for display: use [Amount](amount.md).

## Props

Source: [`basics/AmountInput.tsx`](../../../apps/app/src/basics/AmountInput.tsx). Plus native
`input` props except `onChange`, `type` and `inputMode` (the component sets `type="text"` and
`inputMode="decimal"`). The old Radix props `size`, `variant`, `color` and `radius` are still
accepted and ignored (deprecated) so Settle up keeps compiling; `children` go after the input
inside the box.

| Prop                | Type                      | Default  | Description                                                             |
| ------------------- | ------------------------- | -------- | ----------------------------------------------------------------------- |
| `onChange`          | `(value: string) => void` | required | Called with the parsed string; invalid keystrokes are dropped (no call) |
| `value`             | `string`                  | —        | Current string                                                          |
| `maxFractionDigits` | `number \| null`          | `2`      | Fraction digits allowed, passed to `parseAmountInput`                   |
| `placeholder`       | `string`                  | `'0.00'` | Placeholder text                                                        |
| `className`         | `string`                  | —        | Class on the box                                                        |

## States

- Default: mandatory.
- Disabled: through Radix `disabled`; optional. Offline blocking goes on the submit button
  (`OnlineOnly`), not on the field.
- Error: the composite passes `aria-invalid` and `aria-describedby` and shows the message below
  (`SettlementAmountField`); `aria-invalid="true"` draws the invalid box
  (`--cp-field-invalid-border`).
- Loading, empty: n/a. An empty value shows the placeholder.

## Accessibility and i18n

- Renders a native `<input type="text" inputmode="decimal">`; mobile keyboards show digits.
- No label of its own: give it a visible `<Text as="label" htmlFor={id}>` and pass the same `id`
  (as `SettlementAmountField` does), or pass `aria-label`.
- i18n: none in the component. The default placeholder `0.00` is a literal; pass a translated
  `placeholder` where the format differs.

Money rules: input only through `AmountField` (or this legacy `AmountInput`); show the currency code next to the field; split
rows keep a fixed control width. Screen rules: patterns/money.md (ChipIn-one/chipin-frontend#490).

## Example

```tsx
import { Text } from '@radix-ui/themes';
import { useId } from 'react';

import { AmountInput } from 'basics';

const id = useId(); // inside the component body

<>
    <Text as="label" htmlFor={id} size="2" weight="bold">
        {t('common:fields.amount')}
    </Text>
    <AmountInput id={id} value={amount} onChange={setAmount} maxFractionDigits={2} />
</>;
```

No gallery anchor: ds-gallery was removed (D33, ChipIn-one/chipin-frontend#830).
