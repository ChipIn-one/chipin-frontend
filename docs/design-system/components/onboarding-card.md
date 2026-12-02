# OnboardingCard

`import { OnboardingCard } from 'components/onboarding-card';` (named export).

## Purpose

One layout for the three first-run empties (ChipIn-one/chipin-frontend#1016; design: board
e1016-Onboarding-Phone): the empty dashboard ([DashboardOnboarding](dashboard-onboarding.md),
DSH-008, DSH-018), the one-member group ([GroupNextStep](group-next-step.md), DSH-017) and the
friendless Friends page (`InviteOnboarding`, DSH-014, DSH-015). Art, an optional eyebrow, the
title, the body, an optional tagline and note, then the primary action at full width and an
optional tertiary under it.

## When to use

- Only for a first run that explains the product and offers its first step.
- Not for a section without data: that is an [EmptyState](empty-state.md) preset.

## Props

Source: [`components/onboarding-card/OnboardingCard.tsx`](../../../apps/app/src/components/onboarding-card/OnboardingCard.tsx)
and `OnboardingCard.module.css`.

| Prop              | Type                                  | Default  | Description                                                                   |
| ----------------- | ------------------------------------- | -------- | ----------------------------------------------------------------------------- |
| `surface`         | `'dashboard' \| 'group' \| 'friends'` | required | Full-screen first run (`dashboard`, `group`) or a card above the share rows   |
| `art`             | `ReactNode`                           | required | The decorative scene (inline SVG or the invite image), rendered `aria-hidden` |
| `eyebrow`         | `string`                              | —        | Caption above the title (label, accent text, caps)                            |
| `title`           | `string`                              | required | The heading; names the section                                                |
| `titleAs`         | `'h1' \| 'h2' \| 'h3'`                | `'h2'`   | Heading level                                                                 |
| `body`            | `string`                              | required | Body, secondary text                                                          |
| `tagline`         | `string`                              | —        | "Chip in, win-win", `lang="en"` in every language (AUTH-079, decision 7A)     |
| `note`            | `string`                              | —        | Caption with an info icon                                                     |
| `primaryAction`   | `ReactElement`                        | required | One DS `Button` `variant="primary"` `fullWidth`                               |
| `secondaryAction` | `ReactElement`                        | —        | One DS `Button` `variant="tertiary"` `fullWidth`                              |

## States

- `dashboard` and `group`: hero 280 x 210 (up to 360 x 270 from `md`), title-2 (title-1 from `md`).
  Below `md` the actions stay pinned 16 above the tab bar, over the bottom safe area, while the card
  is taller than the screen; from `md` they sit in one row under the text.
- `friends`: a card surface, art 240 x 180, title-3, body-sm; nothing pinned (the share rows
  follow under it).
- Disabled actions are the caller's (for example Invite a friend without an invite token).
- Loading, empty, error: n/a (the screen decides when the card shows).

## Accessibility and i18n

- A `section` named by its title. The art is decorative (`aria-hidden`); reading order is
  eyebrow, title, body, tagline, note, actions.
- It never moves the focus on mount (no `autoFocus`, no `.focus()`): the keyboard opens only on a
  tap ([AGENTS.md](../../../AGENTS.md) rule 22).
- No keys of its own: the callers pass translated texts.

## Platform mapping

| Part           | Web (Material 3)                         | iOS HIG                                                   | Flutter                                                    |
| -------------- | ---------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------- |
| OnboardingCard | custom empty state, filled + text button | `ContentUnavailableView` style, borderedProminent + plain | `Column`, `FilledButton` + `TextButton`, `SafeArea` bottom |

## Example

```tsx
<OnboardingCard
    surface="group"
    art={<EmptyGroupScene />}
    eyebrow={t('solo.eyebrow')}
    title={t('solo.title')}
    body={t('solo.description')}
    note={t('solo.note')}
    primaryAction={
        <Button variant="primary" fullWidth leadingIcon={<Share2Icon />} onClick={onInvite}>
            {t('solo.invite')}
        </Button>
    }
/>
```
