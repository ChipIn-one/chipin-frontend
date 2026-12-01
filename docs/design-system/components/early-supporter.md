# EarlySupporterHero and EarlySupporterTile

`import { EarlySupporterHero, EarlySupporterTile } from 'components/modals/early-supporter-promo-modal';`
(named exports).

## Purpose

#1118 (es1118 boards, approved 2026-12-02): the visual of the early supporter Premium, shared by
the one-time promo sheet (KB USR-037, USR-038) and the Premium row and detail in Settings ›
Account (USR-039).

- **EarlySupporterTile:** the crown on the warning surface: 40 in a list row (`leading`), 64 with
  a 32 crown in a hero.
- **EarlySupporterHero:** centred, the 64 tile, an optional badge, a one-line title-2 heading,
  lines of body-sm secondary text and an optional footer (the "Free until" pill).

## When to use

- Only for the early supporter Premium: the promo (`EarlySupporterPromoModal`) and Settings
  (`PremiumRow`). Not a general hero: a result or a state uses
  [ResultScreen](result-screen.md) or [EmptyState](empty-state.md).

## Props

### EarlySupporterTile

| Prop     | Type      | Default | Description                 |
| -------- | --------- | ------- | --------------------------- |
| `isHero` | `boolean` | `false` | 64 tile and 32 crown (hero) |

### EarlySupporterHero

| Prop             | Type        | Default  | Description                                                                   |
| ---------------- | ----------- | -------- | ----------------------------------------------------------------------------- |
| `title`          | `string`    | required | The heading (one line, truncated)                                             |
| `isOverlayTitle` | `boolean`   | `false`  | The heading is the overlay's `OverlayTitle` (a `titleInBody` Sheet or Dialog) |
| `badge`          | `ReactNode` | none     | Above the title: a `Badge` ("Early supporter")                                |
| `lines`          | `string[]`  | required | Secondary lines under the title, one per line                                 |
| `footer`         | `ReactNode` | none     | Under the text: the "Free until" pill                                         |

## States

One state. Tile `--cp-status-warning-surface` with `--cp-status-warning-text`, radius
`--cp-radius-card` (40) or `--cp-radius-5` (64); title `--cp-type-title-2`; text
`--cp-type-body-sm` in `--cp-text-secondary`; the pill is `--cp-surface-muted`,
`--cp-radius-pill`, `--cp-type-label` (`EarlySupporter.module.css`).

## Accessibility and i18n

- The tile is decorative (`aria-hidden`); the heading is an `h2`, or the overlay's name with
  `isOverlayTitle`.
- Text comes from the caller: `landing:promo.*` (label, cardTitle, intro, position, freeUntil) and
  `settings:premium.*`.

## Example

```tsx
<Sheet open titleInBody onOpenChange={onOpenChange} footer={bar}>
    <EarlySupporterHero
        isOverlayTitle
        title={t('promo.cardTitle')}
        badge={<Badge variant="warning">{t('promo.label')}</Badge>}
        lines={[t('promo.intro')]}
    />
</Sheet>
```
