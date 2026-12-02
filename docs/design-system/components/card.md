# Card

`import { Card } from 'basics/card';` (named export; also type `CardProps`).

## Purpose

The one ChipIn card (ChipIn-one/chipin-frontend#1012, Comp-Lists board "Card: static and
interactive"): the card surface on the grey page, radius-card, a 1px `--cp-border-default` ring
(surface B, #1180; a shadow, so no layout change), padding 16. A static
card holds content; an interactive card is one target as a whole (a router link or a button). It
replaced `InteractiveCard`, whose hover and pressed fills were hidden because Radix paints its
`Card` fill on `::before`.

## When to use

- A block of content on the page that is not a list: a summary
  ([BalanceSummaryCard](balance-summary-card.md)), an activity event, an invitation.
- A whole block that opens something (a group in the group list, an activity event):
  `as="link"` with `to`; a whole block that runs an action: `as="button"`.
- Not for a list of people, settings or debts: that is a [List](list-row.md) (the list is the
  card). Never a card inside a card, and no link or button inside an interactive card; a
  secondary action goes next to the card.
- Radix `Card` stays only in places this Issue did not migrate (dialogs, offline queue, the
  other activity events); new code uses this card.

## Props

Source: [`basics/card/Card.tsx`](../../../apps/app/src/basics/card/Card.tsx).

| Prop        | Type                                                    | Default | Description                                                          |
| ----------- | ------------------------------------------------------- | ------- | -------------------------------------------------------------------- |
| `as`        | `'div' \| 'section' \| 'article' \| 'button' \| 'link'` | `'div'` | Static element, a native `<button>`, or a router `Link` (needs `to`) |
| `children`  | `ReactNode`                                             | —       | The content; lays out with its own Flex                              |
| `className` | `string`                                                | —       | A caller CSS Module (layout, `data-selected` outline)                |

Every other prop goes to the element: `to`, `onClick`, `aria-current`, `aria-label`, `data-*`.

## States

| State    | Static | Interactive                                                               |
| -------- | ------ | ------------------------------------------------------------------------- |
| Default  | yes    | `--cp-surface-card`, min height 48 (`--cp-row-height`)                    |
| Hover    | —      | `--cp-fill-hover` over the surface, only under `@media (hover: hover)`    |
| Pressed  | —      | `--cp-fill-pressed` over the surface on `:active`                         |
| Focus    | —      | `--cp-focus-ring` 2 px, inset (`--cp-focus-ring-offset-inset`)            |
| Selected | —      | the caller's CSS Module (`GroupCard`: `data-selected`, an accent outline) |

The fills are a `background-image` on the element itself, never on a pseudo-element, so they are
always visible. Loading, empty and error belong to the content.

## Accessibility and i18n

- An interactive card is a native `<a href>` or `<button type="button">`: keyboard, role and name
  come from the element and its text. Give an extra `aria-label` only when the visible text does
  not name the target.
- The card has no text of its own; its content goes through i18n.

## Example

```tsx
import { Card } from 'basics/card';

<Card as="link" to={`${ROUTES.GROUP}/${group.id}`} aria-current={isSelected ? 'page' : undefined}>
    {groupContent}
</Card>;
```

## Platform mapping

| Platform | Component                                |
| -------- | ---------------------------------------- |
| Web (M3) | Card (filled)                            |
| iOS      | Custom (grouped container)               |
| Flutter  | `Card` + `InkWell` (the interactive one) |

A 1px `--cp-border-default` ring (surface B, #1180), never a card in a card.
