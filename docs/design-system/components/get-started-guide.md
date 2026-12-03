# GetStartedGuide

`import { GetStartedGuide, getStartedProgress } from 'components/get-started-guide';` (named
exports).

## Purpose

The one Get started guide of the first run (#1180, boards o1180-Phone b, e, f and o1180-Desktop a,
b of the [#1180 design](https://claude.ai/artifact/63rqTz3JA6hhZxXJJLr79C#artboard-o1180-Main)):
the whole job in three steps (Create a group, Invite people, Add the first expense) and how far
along the user is ("N of 3"). It shows on Home without a group and inside a group until its first
expense; after that it is gone.

## When to use

- Home welcome (`DashboardOnboarding`): progress 0, step 1 opens Create group.
- Group with one member and no history (`GroupNextStep`, the waiting state): progress 1.
- Group with two or more members and no history (`GroupFirstExpense`): progress 2.
- The progress comes only from data the app already has: `getStartedProgress({ hasGroup,
memberCount, hasExpenses })` returns 0, 1, 2 or `null` (hide). No flag and no storage.
- Not a generic stepper for forms or wizards.

## Props

| Prop            | Type                                   | Default  | Description                                                           |
| --------------- | -------------------------------------- | -------- | --------------------------------------------------------------------- |
| `progress`      | `0 \| 1 \| 2`                          | required | Steps done; the next one is the current step                          |
| `onCurrentStep` | `() => void`                           | none     | Makes the current step a button (Create group, share, add)            |
| `statuses`      | `Partial<Record<1 \| 2 \| 3, string>>` | none     | A status line under a step ("Link shared, waiting…", "Sam joined")    |
| `footer`        | `ReactNode`                            | none     | A row inside the card under a divider (desktop Home: Invite a friend) |
| `titleAs`       | `'h2' \| 'h3'`                         | `'h2'`   | The heading level of "Get started"                                    |
| `className`     | `string`                               | none     | Class on the card                                                     |

Source:
[`components/get-started-guide/GetStartedGuide.tsx`](../../../apps/app/src/components/get-started-guide/GetStartedGuide.tsx).
Built on [Card](card.md) (`as="section"`) with its own 1px `--cp-border-default` ring (owner
decision for #1180: only the onboarding surfaces get the ring, not every card).

## States

- Header: "Get started" (title-3) and "N of 3" (caption, secondary).
- Step markers (28, `aria-hidden`): done = `--cp-accent-solid` fill and a check; current = a 2 px
  `--cp-accent-solid` ring and the number in `--cp-accent-text`; upcoming = a 2 px
  `--cp-border-strong` ring and the number in secondary text. A 2 px connector joins them,
  `--cp-accent-solid` after a done step, `--cp-border-default` otherwise.
- Step text: title (body; the current one bold in accent text), the description (caption), an
  optional status line (caption; accent on the current step).
- Interactive: with `onCurrentStep` the current step is a native button with a chevron, at least
  44 high, focus ring outside.

## Accessibility and i18n

- An ordered list inside a named region ("Get started"); the current step has
  `aria-current="step"`; each step reads its state as visually hidden text (Done, Current step,
  Not started yet). The markers are hidden.
- It never moves the focus.
- Keys: `dashboard:getStarted.*` (title, progress, steps, state), EN and RU.

## Native mapping (M3 / iOS HIG)

| Part  | Material 3                                               | iOS HIG                                      |
| ----- | -------------------------------------------------------- | -------------------------------------------- |
| Guide | Vertical stepper (list with leading indicator) in a card | Inset grouped list with leading status icons |
