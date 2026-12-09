# Tokens

The token source of truth is the hand-written
[`packages/tokens/tokens.css`](../../packages/tokens/tokens.css) (package `@chipin/tokens`). There
is no `tokens.json`, no generator and no `tokens:check` (DECISIONS D31). Product code uses tokens
as `var(--cp-*)`.

## Where things live

| File                                                                                       | Role                                                                                                        |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| [`packages/tokens/tokens.css`](../../packages/tokens/tokens.css)                           | Every `--cp-*` token                                                                                        |
| [`packages/tokens/src/radix-colors.css`](../../packages/tokens/src/radix-colors.css)       | The Radix color scales the app ships (equals `RADIX_PALETTES`)                                              |
| [`packages/tokens/src/theme.ts`](../../packages/tokens/src/theme.ts)                       | `RADIX_THEME`, `PROP_COLOR`, `TYPE_ROLES`, `ICON_SIZE`, `BREAKPOINTS`, the palette lists, `BRAND_COLORS`    |
| [`packages/tokens/tokens.test.ts`](../../packages/tokens/tokens.test.ts)                   | Keeps the files above in sync                                                                               |
| [`apps/app/src/design-system/AppTheme.tsx`](../../apps/app/src/design-system/AppTheme.tsx) | The app's Radix `<Theme>` with `RADIX_THEME` (`public-routes/PublicApp.tsx` spreads the same `RADIX_THEME`) |
| [`apps/app/src/styles/index.css`](../../apps/app/src/styles/index.css)                     | The app CSS entry: scales, Radix base/components/utilities, `tokens.css`, overrides                         |

`RADIX_THEME`: accent `grass`, gray `olive`, radius `large`, panel background `solid`, scaling
`100%`.

## How to read tokens.css

Two rule blocks with the same selector list, then the `.dark, .dark-theme` override block, then
three media blocks (DECISIONS D36, D37).

- **Primitives:** space, radius, font sizes, line heights, weights, z-index layers and motion
  (`--cp-space-1..9`, `--cp-radius-1..6` and `--cp-radius-pill`, `--cp-font-size-1..9`,
  `--cp-line-height-1..9`, `--cp-font-weight-*`, `--cp-z-*`, `--cp-duration-*`, `--cp-easing-*`).
  Overlays and Radix Themes popper content (menus, popovers, selects, tooltips) both sit on
  `--cp-z-raised`: a picker opened from an overlay portals later, so DOM order puts it on top (#1072).
  The tab bar sits on `--cp-z-nav` (an alias of `--cp-z-floating`), above every in-page sticky or
  fixed element on raised, so page content never draws over the navigation (#1253).
  Colors have no `--cp-` primitives: the primitives are the Radix scales from `radix-colors.css`
  (`--olive-11`, `--grass-9`).
- **Roles** (first block): what UI code uses. Every color role references one step of a concrete
  scale (`--cp-text-primary: var(--olive-12)`). A step Radix lacks (a hover or pressed fill, a
  light coloured text that must pass on the page) is a step darkened with black:
  `color-mix(in srgb, var(--grass-11), black 15%)` (#1034, D37), or a token darkened the same
  way (`color-mix(in srgb, var(--cp-accent-solid), black 10%)`). A muted colour is a step mixed
  with olive-11, the role's step first: `color-mix(in srgb, var(--green-11) 65%, var(--olive-11))`
  (#1092). Opaque steps only (an alpha step would need premultiplied mixing). `color-mix()` needs Safari 16.2+, Chrome 111+,
  Firefox 113+: the app's floor already, as `GroupCoverSection.module.css` uses it. The Radix
  scales switch themselves on `.dark`/`.dark-theme`, so most roles are right in both modes. The
  `.dark, .dark-theme` override block holds only the tokens whose dark value is another step or
  literal (`DARK_OVERRIDES` in `tokens.test.ts`): `--cp-brand-mark-gold` (#1037) and the #1034
  roles (surfaces, fills and their states, coloured text, focus, control border, elevation,
  scrim), plus the four `--cp-illus-*` art tokens (#1059: the mascot cast keeps its daylight look
  in dark).
- **Component tokens** (second block): one component each (`--cp-nav-surface`, the tab bar and
  sidebar ground; `--cp-nav-highlight`, the selected nav pill of the tab bar and sidebar (#1146); `-solo` reserved;
  `--cp-invite-glow`, `--cp-subevents-divider`, `--cp-avatar-placeholder-*`; `--cp-illus-*`, the
  art-only colours of the #763 mascot SVGs, [illustrations](illustrations.md#color-roles)). A value equal to a role references the role
  (`--cp-subevents-divider: var(--cp-fill-secondary)`; the palette-indexed `--cp-avatar-*` roles
  are not reference targets). New ones are added by the design-phase PR that migrates their file.
- `@media (min-width: 768px)` (`BREAKPOINTS.sm`) widens `--cp-gutter`; `@media (min-width: 1024px)` (`BREAKPOINTS.md`, the landing's desktop breakpoint) sets the desktop display sizes;
  the `prefers-reduced-motion: reduce` block sets `--cp-duration-*` to `0ms`.
- Raw color literals exist only for `--cp-brand-loader`, `--cp-brand-mark-green`,
  `--cp-brand-mark-gold`, `--cp-media-on` and `--cp-media-scrim` (D23 exceptions, hex; the mark
  colours are `BRAND_MARK_COLORS` in `theme.ts`, #1037), and as `rgba()` for the shadows and the
  scrim of #1034: the light `--cp-elevation-2` (olive-black) and the dark `--cp-elevation-1..3`
  and `--cp-fill-scrim` (black; D37). The banner grounds and tagline colours of the
  exported banners are `BRAND_BANNER_COLORS` in `theme.ts` (#1043), not tokens: the app draws no
  banners ([Tagline lockup](components/mode-logotype.md#tagline-lockup)).
- The 3 Leaning mark (`packages/tokens/assets/`) fills through `--logo-primary-color` and
  `--logo-secondary-color`, set from `--cp-brand-mark-green` and `--cp-brand-mark-gold`. Size rule
  (#1040): the small master `logo-small.svg` (and `favicon.svg`) only at 24 px and below; above
  24 px always the main master `logo.svg`, except the favicon files, which keep the small master
  at every size ([ModeLogotype](components/mode-logotype.md#the-mark)).

## Foundation roles

| Group     | Tokens                                                                                                             | Purpose                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Type      | `--cp-type-display`, `-amount-hero`, `-title-1`, `-title-2`, `-title-3`, `-body`, `-body-sm`, `-label`, `-caption` | `font: var(--cp-type-body)`; size/line/weight in the table below                                            |
| Type      | `--cp-type-display-tracking` (`-0.02em`), `--cp-font-numeric-tabular` (`tabular-nums`)                             | Letter spacing of display; `font-variant-numeric` of amount-hero, after the `font` shorthand (it resets it) |
| Type      | `--cp-type-amount-input`, `--cp-type-display-lg`, `--cp-type-display-md` (`CSS_TYPE_ROLES`)                        | Off the Radix scale, CSS `font:` only; sizes in the table below (#1034)                                     |
| Layout    | `--cp-control-height` 48, `-control-height-sm` 36, `--cp-row-height` 48, `-row-height-2` 64, `--cp-bar-height` 56  | Buttons and fields; small controls; one- and two-line rows; app bars (T4)                                   |
| States    | `--cp-opacity-disabled` (0.4), `--cp-focus-ring-offset-inset` (-2px)                                               | A disabled control = its real fill and label at 40 % (T5); the focus ring inside a list                     |
| Layout    | `--cp-gutter` (16px, 24px from sm), `--cp-width-narrow` 360, `-form` 480, `-content` 560, `-shell`                 | Page side padding; max widths; `-shell` = desktop shell                                                     |
| Layout    | `--cp-touch-target` (44px)                                                                                         | Minimum hit area                                                                                            |
| Layout    | `--cp-fab-size` (56px)                                                                                             | The FAB (#1035)                                                                                             |
| Layout    | `--cp-width-confirm` 400, `--cp-width-menu` 240, `--cp-grabber-width` 36, `--cp-grabber-height` 4                  | Confirm Dialog, desktop Menu popover, Sheet grabber (#1010)                                                 |
| Radius    | `--cp-radius-control` (3), `--cp-radius-card` (4), `--cp-radius-sheet` (5)                                         | Inputs and buttons; cards; sheets and dialogs                                                               |
| Elevation | `--cp-elevation-0` (none), `-1`, `-2`, `-3`                                                                        | Flat (cards use a border); raised; popover; modal                                                           |
| Icons     | `--cp-icon-sm` 16, `-md` 20, `-lg` 24, `-tile` 32, `-hero` 48                                                      | Icon sizes; `ICON_SIZE` for the lucide `size` prop                                                          |
| Motion    | `--cp-duration-fast` 120, `-base` 160, `-slow` 240; `--cp-easing-standard`, `-out`, `-enter`, `-exit`              | Transitions                                                                                                 |
| States    | `--cp-focus-ring`, `--cp-focus-ring-width` 2px, `--cp-focus-ring-offset` 2px, `--cp-field-invalid-border`          | Focus ring; an invalid field                                                                                |

| Role         | Size/line, weight                  | `TYPE_ROLES` (Radix `<Text>` `size`, `weight`) |
| ------------ | ---------------------------------- | ---------------------------------------------- |
| display      | 35/40 bold, -0.02em                | `display`: 8, bold (site/landing only)         |
| display-lg   | 44/52 bold, 72/84 from md, -0.02em | CSS only (site/landing H1)                     |
| display-md   | 32/36 bold, 48/56 from md, -0.02em | CSS only (landing section headings)            |
| amount-hero  | 28/36 bold, tabular                | `amountHero`: 7, bold                          |
| amount-input | 40/48 bold, tabular                | CSS only (the amount field, T6)                |
| title-1      | 24/30 bold                         | `title1`: 6, bold                              |
| title-2      | 20/28 bold                         | `title2`: 5, bold                              |
| title-3      | 16/24 bold                         | `title3`: 3, bold                              |
| body         | 16/24 regular                      | `body`: 3, regular                             |
| body-sm      | 14/20 regular                      | `bodySm`: 2, regular                           |
| label        | 14/20 medium                       | `label`: 2, medium                             |
| caption      | 12/16 regular                      | `caption`: 1, regular                          |

`TYPE_ROLES` is for Radix `<Text>`: `<Heading>` has its own line heights and letter spacing, so a
title is `<Text as="h2" …>`. Display also needs `letterSpacing: var(--cp-type-display-tracking)`.

The off-scale sizes are primitives `--cp-font-size-<role>`/`--cp-line-height-<role>`; their line
height is the size x 8/7 (the display 35/40) on the 4 px grid. `--cp-shadow-popover` equals
`--cp-elevation-2`. `--cp-shadow-card` was removed in #1034 (T7; its one user, the backend
unavailable dialog, takes `--cp-elevation-3`). `BREAKPOINTS` in `theme.ts` are the Radix ones
(xs 520, sm 768, md 1024, lg 1280, xl 1640).

## Color roles

| Group    | Tokens                                                                                                                                                                              | Purpose                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Brand    | `--cp-brand-primary`, `--cp-brand-loader`, `--cp-brand-mark-green`, `--cp-brand-mark-gold`                                                                                          | Brand green; the loader stroke; the 3 Leaning mark (#1037)        |
| Text     | `--cp-text-primary`, `-secondary`, `-muted`, `-placeholder`, `-inverse`                                                                                                             | Text by emphasis; field placeholder; text on a solid fill         |
| Surfaces | `--cp-surface-page`, `-card`, `-inverse`; `--cp-surface-base`, `-subtle`, `-muted`                                                                                                  | Grey page, white grouped lists (T3); toast; panel backgrounds     |
| Borders  | `--cp-border-default`, `-strong`, `-translucent`, `-translucent-strong`, `-brand`, `-control`, `-field`                                                                             | Dividers and outlines; checkbox/radio/switch and field (T10)      |
| Fills    | `--cp-fill-hover`, `-pressed`, `-secondary`, `-secondary-hover`, `-secondary-pressed`, `-scrim`                                                                                     | Hover/press (also tertiary); secondary fill (T5b); scrim          |
| Accent   | `--cp-accent-solid`, `-solid-hover`, `-solid-pressed`, `-on-solid`, `-text`, `-surface`, `-surface-strong`, `-surface-subtle`, `-surface-subtle-hover`, `-border`, `-border-subtle` | Primary fill and its label (T1); grass text; selected items (D36) |
| Success  | `--cp-status-success-text`, `-success-surface`, `-success-border`, `-success-badge-text`                                                                                            | Green feedback                                                    |
| Danger   | `--cp-status-danger-solid`, `-danger-solid-hover`, `-danger-solid-pressed`, `-danger-on-solid`, `-danger-text`, `-danger-surface`, `-danger-border`, `-danger-badge-text`           | Red feedback; the destructive fill and its label (T2)             |
| Warning  | `--cp-status-warning-text`, `-warning-surface`, `-warning-border`, `-warning-badge-text`                                                                                            | Amber feedback                                                    |
| Info     | `--cp-status-info-text`, `-info-surface`, `-info-border`, `-info-badge-text`                                                                                                        | Blue feedback                                                     |
| Debts    | `--cp-debt-owed`, `--cp-debt-owing`, `--cp-debt-settled`                                                                                                                            | You are owed (green), you owe (red), settled (gray)               |
| Mode     | `--cp-mode-solo-solid`, `-text`, `-surface`                                                                                                                                         | Solo mode (violet)                                                |
| Media    | `--cp-media-on`, `--cp-media-scrim`                                                                                                                                                 | Cover text and its scrim; also the dark primary and danger label  |
| Avatar   | `--cp-avatar-<color>-surface`, `--cp-avatar-<color>-text` for `AVATAR_COLORS` (blue, amber, violet, teal, red, olive)                                                               | Initials: text step 12 light / 11 dark on step 4                  |

## Values and contrast (#1034)

Values by theme (light / dark). The dark value comes from the override block where it differs.

| Role                                                        | Light                                                                                                                           | Dark                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `--cp-surface-page` / `--cp-surface-card`                   | olive-3 / olive-1                                                                                                               | olive-1 / olive-2                                        |
| `--cp-accent-solid`, `-hover`, `-pressed` (#1092, #1151)    | grass-11 80 % + olive-11, +10 % black, +20 % black                                                                              | grass-9 80 % + olive-11, +24 / +29 / +34 % black (#1151) |
| `--cp-accent-text` (#1092)                                  | `--cp-accent-solid` + 15 % black (#2d6738)                                                                                      | grass-11 70 % + olive-11 (#84c890)                       |
| `--cp-debt-owed`, `--cp-debt-owing` (#1092)                 | owed: `--cp-debt-owed-muted` (green-11 65 % + olive-11, #37785a) + 8 % black (#336f53); owing: red-11 65 % + olive-11 (#a84041) | step 11 60 % + olive-11 (#6bc999, #dfa29d)               |
| `--cp-nav-surface`, `--cp-nav-highlight` (nav pill) (#1146) | `--cp-surface-card`, `--cp-accent-surface` (grass-3)                                                                            | `--cp-surface-card`, `--cp-accent-surface` (grass-3)     |
| `--cp-accent-on-solid` (#1151)                              | `--cp-text-inverse` (olive-1)                                                                                                   | `--cp-media-on` (#ffffff)                                |
| `--cp-status-danger-on-solid` (#1156)                       | `--cp-text-inverse` (olive-1)                                                                                                   | `--cp-media-on` (#ffffff)                                |
| `--cp-status-danger-solid`, `-hover`, `-pressed` (#1156)    | red-11, +10 % black, +20 % black                                                                                                | red-9, +9 / +15 / +21 % black                            |
| `--cp-fill-secondary`, `-hover`, `-pressed`                 | olive-a4, olive-a5, olive-a6                                                                                                    | olive-a4, olive-a5, olive-a6                             |
| `--cp-fill-hover`, `-pressed` (tertiary hover/pressed)      | olive-a2, olive-a3                                                                                                              | olive-a2, olive-a3                                       |
| `--cp-focus-ring` (2 px, offset 2 px, inset -2 px)          | grass-11                                                                                                                        | grass-a8                                                 |
| `--cp-border-control`, `--cp-border-field`                  | olive-10                                                                                                                        | olive-9                                                  |
| Coloured text: success, danger, warning, info               | step 11 + 15 % black                                                                                                            | step 11                                                  |
| Badge text (`--cp-status-*-badge-text`)                     | step 12                                                                                                                         | step 11                                                  |
| `--cp-text-muted`, `--cp-text-placeholder`                  | olive-11                                                                                                                        | olive-11                                                 |
| `--cp-surface-inverse` (toast) with `--cp-text-inverse`     | olive-12, olive-1                                                                                                               | olive-12, olive-1                                        |
| `--cp-fill-scrim`                                           | olive-a9 (rgba(5, 15, 0, 0.47))                                                                                                 | rgba(0, 0, 0, 0.6)                                       |
| `--cp-elevation-1`                                          | olive-a3/a4 (unchanged)                                                                                                         | `0 1px 2px rgba(0,0,0,.5)`                               |
| `--cp-elevation-2` (menus, FAB)                             | `0 6px 16px -4px rgba(0,20,0,.18), 0 2px 6px rgba(0,20,0,.1)`                                                                   | `0 8px 24px rgba(0,0,0,.55), 0 2px 6px rgba(0,0,0,.4)`   |
| `--cp-elevation-3`                                          | olive-a9/a10 (unchanged)                                                                                                        | `0 24px 64px rgba(0,0,0,.6), 0 8px 20px rgba(0,0,0,.45)` |

`--cp-brand-primary` stays grass-9. Measured WCAG ratios (`tokens.test.ts` section 5 asserts each
pair: text 4.5:1, focus and boundaries 3:1; light page olive-3, card olive-1; dark page olive-1,
card olive-2; alpha steps composited over the surface):

| Id     | Pair                                                                    | Light page | Light card | Dark page | Dark card |
| ------ | ----------------------------------------------------------------------- | ---------- | ---------- | --------- | --------- |
| T1     | `--cp-accent-on-solid` on `--cp-accent-solid`                           | 5.19       | 5.19       | 4.65      | 4.65      |
| T1     | on `--cp-accent-solid-hover`                                            | 6.11       | 6.11       | 5.20      | 5.20      |
| T1     | on `--cp-accent-solid-pressed`                                          | 7.22       | 7.22       | 5.83      | 5.83      |
| T1     | `--cp-accent-solid` fill on the surface (3:1, #1151)                    | 4.67       | 5.19       | 4.04      | 3.79      |
| T1     | `--cp-accent-solid-hover` fill                                          | 5.48       | 6.10       | 3.61      | 3.39      |
| T1     | `--cp-accent-solid-pressed` fill                                        | 6.47       | 7.20       | 3.22      | 3.02      |
| T2     | `--cp-status-danger-on-solid` on `--cp-status-danger-solid`             | 5.11       | 5.11       | 4.62      | 4.62      |
| T2     | on `-solid-hover`                                                       | 6.04       | 6.04       | 5.17      | 5.17      |
| T2     | on `-solid-pressed`                                                     | 7.18       | 7.18       | 5.81      | 5.81      |
| T2     | `--cp-status-danger-solid` fill on the surface (3:1, #1156)             | 4.59       | 5.11       | 4.07      | 3.82      |
| T2     | `--cp-status-danger-solid-hover` fill                                   | 5.43       | 6.04       | 3.63      | 3.41      |
| T2     | `--cp-status-danger-solid-pressed` fill                                 | 6.45       | 7.18       | 3.23      | 3.04      |
| T3     | `--cp-surface-card` vs `--cp-surface-page`                              | 1.11       |            | 1.06      |           |
| T5b    | `--cp-text-primary` on `--cp-fill-secondary`                            | 11.82      | 13.13      | 12.40     | 11.36     |
| T5b    | on `--cp-fill-secondary-hover`                                          | 11.06      | 12.27      | 11.25     | 10.29     |
| T5b    | on `--cp-fill-secondary-pressed` (#1035)                                | 10.27      | 11.38      | 9.85      | 9.01      |
| T9     | `--cp-focus-ring` (3:1)                                                 | 4.46       | 4.97       | 3.62      | 3.59      |
| T10    | `--cp-border-control` / `-field` (3:1)                                  | 3.36       | 3.75       | 3.67      | 3.44      |
| F12    | `--cp-accent-text` (tertiary, link)                                     | 5.96       | 6.64       | 9.51      | 8.93      |
| F20    | `--cp-accent-text` on `--cp-fill-hover` (tertiary hover)                | 5.69       | 6.33       | 8.93      | 8.30      |
| F20    | `--cp-accent-text` on `--cp-fill-pressed` (tertiary pressed)            | 5.26       | 5.85       | 8.08      | 7.44      |
| F12    | `--cp-status-success-text`                                              | 5.38       | 5.99       | 10.02     | 9.41      |
| F12    | `--cp-status-danger-text`                                               | 5.91       | 6.58       | 8.92      | 8.37      |
| F12    | `--cp-debt-owed` (#1092)                                                | 5.24       | 5.83       | 9.32      | 8.75      |
| F20    | `--cp-debt-owed` on `--cp-fill-hover` / `-pressed` (#1092, see below)   | 5.00/4.62  | 5.56/5.14  | 8.75/7.92 | 8.13/7.30 |
| F12    | `--cp-debt-owing` (#1092)                                               | 5.34       | 5.95       | 8.75      | 8.21      |
| F20    | `--cp-debt-owing` on `--cp-fill-hover` / `-pressed` (#1092)             | 5.10/4.72  | 5.67/5.24  | 8.21/7.44 | 7.63/6.85 |
| F12    | `--cp-status-warning-text`                                              | 5.27       | 5.87       | 12.27     | 11.52     |
| F12    | `--cp-status-info-text`                                                 | 5.43       | 6.05       | 8.94      | 8.39      |
| F12    | `--cp-mode-solo-text`                                                   | 5.44       | 6.05       | 9.00      | 8.45      |
| F12    | `--cp-text-secondary`, `--cp-debt-settled`                              | 5.25       | 5.84       | 8.98      | 8.43      |
| F12    | SegmentedControl inactive: `--cp-text-primary` on `--cp-fill-secondary` | 11.82      | 13.13      | 12.40     | 11.36     |
| F20    | `--cp-text-muted`, `--cp-text-placeholder`                              | 5.25       | 5.84       | 8.98      | 8.43      |
| F13    | `--cp-status-success-badge-text` on `-success-surface`                  | 9.77       | 10.80      | 7.79      | 7.17      |
| F13    | `--cp-status-danger-badge-text` on `-danger-surface`                    | 10.39      | 11.56      | 8.51      | 7.97      |
| F13    | `--cp-status-warning-badge-text` on `-warning-surface`                  | 9.49       | 10.32      | 10.16     | 9.41      |
| F13    | `--cp-status-info-badge-text` on `-info-surface`                        | 10.00      | 11.06      | 7.02      | 6.54      |
| Avatar | `--cp-avatar-blue-text` on `-surface`                                   | 10.59      | 10.59      | 6.05      | 6.05      |
| Avatar | `--cp-avatar-amber-text` on `-surface`                                  | 9.73       | 9.73       | 9.13      | 9.13      |
| Avatar | `--cp-avatar-violet-text` on `-surface`                                 | 10.92      | 10.92      | 6.46      | 6.46      |
| Avatar | `--cp-avatar-teal-text` on `-surface`                                   | 10.09      | 10.09      | 6.84      | 6.84      |
| Avatar | `--cp-avatar-red-text` on `-surface`                                    | 9.72       | 9.72       | 6.99      | 6.99      |
| Avatar | `--cp-avatar-olive-text` on `-surface`                                  | 13.37      | 13.37      | 6.92      | 6.92      |
| Toast  | `--cp-text-inverse` on `--cp-surface-inverse`                           | 16.01      | 16.01      | 16.11     | 16.11     |
| F25    | FilterChip border `--cp-border-default` (no minimum, see below)         | 1.24       | 1.38       | 1.63      | 1.53      |

Rest, hover and pressed are visibly different (R3, asserted: every adjacent pair of states at
1.1:1 or more for the solid fills, 1.045:1 or more for the tertiary states). Measured state
deltas (rest-hover / hover-pressed / rest-pressed):

| Button                                            | Light              | Dark               |
| ------------------------------------------------- | ------------------ | ------------------ |
| Primary (`--cp-accent-solid*`)                    | 1.18 / 1.18 / 1.39 | 1.12 / 1.12 / 1.25 |
| Destructive (`--cp-status-danger-solid*`)         | 1.18 / 1.19 / 1.40 | 1.12 / 1.12 / 1.26 |
| Tertiary, on page (surface, +olive-a2, +olive-a3) | 1.05 / 1.08 / 1.13 | 1.07 / 1.10 / 1.18 |
| Tertiary, on card                                 | 1.05 / 1.08 / 1.13 | 1.08 / 1.11 / 1.20 |

Dark elevation and scrim are
`rgba(0, 0, 0, …)` only (asserted, T8).

The light owed green is the approved #1092 value #37785a (`--cp-debt-owed-muted`, not for
components) darkened 8 % with black, #336f53: the approved value passed at rest but measured
4.39:1 / 4.06:1 over the row hover / pressed fills on the light page; darkened, every pair passes
4.5:1 (5.00 / 4.62). Dark owed keeps the approved value.

### PWA colours (#1092)

`BRAND_COLORS` in `theme.ts` holds the installed app's colours, kept equal to tokens.css by
`tokens.test.ts`: `pwaThemeColor` `#eff1ef` (the light `--cp-surface-page`, olive-3) is the
`<meta name="theme-color" media="(prefers-color-scheme: light)">` (status bar and browser UI);
`pwaThemeColorDark` `#111210` (the dark `--cp-surface-page`, olive-1) is the
`<meta name="theme-color" media="(prefers-color-scheme: dark)">`; `pwaBackgroundColor` `#eff1ef`
is the splash (the manifest has one value, so the splash is light in dark mode on Android). The
meta tags are injected by `apps/app/scripts/brand-plugin.ts`. iOS uses
`apple-mobile-web-app-status-bar-style` `default` (dark status text on the light page).
`themeColor` and `backgroundColor` (the brand green and the base surface) are unchanged.

The manifest has no `theme_color` since #1132 (owner 2026-12-02), so the Android nav bar of the
installed app follows the system theme: Chrome reuses the manifest theme colour for the nav bar
and has no dark variant to use in night mode (`dark_theme_color` is not parsed, w3c/manifest#1045;
see
[`WebappIntentDataProvider.java`](https://chromium.googlesource.com/chromium/src/+/main/chrome/android/java/src/org/chromium/chrome/browser/webapps/WebappIntentDataProvider.java)),
so any value would paint the bar light in dark theme. `apps/app/pwa.config.ts` sets it to
`undefined` to override the vite-plugin-pwa default `#42b883`.

## Colour hierarchy (#1092)

Colour marks what matters most; everything else stays calm.

1. **Strong, at most two per screen.** The one primary action (the FAB, or the bottom button of a
   task: Save, the Settle up confirm) uses `--cp-accent-solid`. The key balance (the overall
   amount on Home, `BalanceHeader` on a group or friend) uses `--cp-debt-owed` / `--cp-debt-owing`
   at hero size. Nothing else gets a solid brand fill.
2. **Muted: meaning, not attention.** Row amounts and their words take the muted debt colour. A
   selected nav item, chip or row takes a tinted surface, never a solid fill: the selected tab bar
   item and sidebar row take the `--cp-nav-highlight` pill with a `--cp-text-primary` label (#1146),
   a selected chip `--cp-accent-surface`. Links and tertiary buttons take
   `--cp-accent-text`; status badges their soft surface.
3. **Neutral: everything else.** System bars, the top bar, the tab bar (`--cp-nav-surface`), the
   page and cards, icons, section headers. Secondary buttons have the grey fill; avatars and
   category tints keep their soft step 3-4 tints.

Squint test: one green fill per screen. Owe and owed also differ by sign and word, never by colour
alone.

Cross-platform mapping: `--cp-accent-solid` = M3 `primary` / iOS `tint`; `--cp-nav-surface` = M3
`surfaceContainer` / iOS bar background; `--cp-nav-highlight` is the nav
indicator (M3 `secondaryContainer`); the debt colours are custom semantic roles like success and error.

### Decisions of the open questions (#1034, D37)

- **Primary and destructive labels (T1, T2):** `--cp-accent-on-solid` and
  `--cp-status-danger-on-solid` are `--cp-text-inverse` (olive-1), one role that is #fcfdfc in
  light and flips to #111210 in dark: 4.97:1 on light grass-11 (white would be 5.07:1). Dark
  destructive pressed is red-9: red-9 with olive-1 measures 4.80:1 (the Issue's 4.0:1 for red-9
  with dark text was mis-measured), so it passes and differs from the red-11 hover (R3).
  Superseded in dark by #1151 (primary) and #1156 (destructive).
- **Dark primary label (#1151, supersedes T1 in dark):** the dark primary fill is grass-9 80 % +
  olive-11 darkened with 24 / 29 / 34 % black (#458150 / #41794b / #3c7045) and its label is
  white (`--cp-media-on`; dark has no white step), like iOS prominent buttons and the M3
  `primaryContainer` pair. Hover and pressed get darker, as in light: a lighter hover would drop
  the white label below 4.5:1. The label passes 4.65 / 5.20 / 5.83:1 and the fill 3:1 on the page
  and the card in every state. The approved option A drew 26 / 30 / 34 %; that fails R3 (rest-hover 1.094:1, hover-pressed 1.096:1,
  both under 1.1:1), so rest and hover are 2 and 1 points lighter.
- **Dark destructive label (#1156, supersedes T2 in dark):** the dark destructive fill is red-9
  darkened with 9 / 15 / 21 % black (#d04246 / #c33d41 / #b5393d) and its label is white
  (`--cp-media-on`), matching the #1151 primary: M3 filled `error` / `onError` and the iOS
  destructive prominent button. Hover and pressed get darker, as in light. The label passes
  4.62 / 5.17 / 5.81:1, the fill 3:1 on the page and the card in every state, and the states
  differ by 1.12 / 1.12 / 1.26:1 (R3). The old olive-1 label would measure 4.07:1 on the new
  rest fill.
- **Field and control boundaries (F11, T10):** `--cp-border-control` (and `--cp-border-field`)
  light olive-10, dark olive-9, as drawn: 3.36-3.75:1. olive-9 fails the light page (2.94:1).
- **Coloured text on the grey page (F12):** a passing value, no usage rule. Light coloured text
  whose step 11 fails on the page (accent/tertiary/link, success, debt owed, warning, info; also
  danger and debt owing, which fail over the tertiary hover/pressed fills) is step 11 with 15 %
  black: 5.06:1 or more on page and card, hover and pressed included. Dark keeps step 11. The
  inactive SegmentedControl label is `--cp-text-primary` on the `--cp-fill-secondary` track
  (11.8:1; olive-11 there is 4.32:1), a change from the board for the SegmentedControl work in
  #1008-#1017.
- **Badge text (F13, T11):** `--cp-status-*-badge-text` on the status surface, light step 12
  (9.49:1 or more), dark step 11 (6.54:1 or more).
- **Transient states (F20):** the tertiary button hovers with `--cp-fill-hover` (olive-a2) and
  presses with `--cp-fill-pressed` (olive-a3), not a4; with the darker accent text both pass
  (5.06:1 or more). Placeholder `--cp-text-placeholder` olive-11; `--cp-text-muted` moves from
  olive-10 (3.36-4.43:1, fails as text) to olive-11 too (5.25:1 or more), so muted text equals
  secondary text.
- **Unselected FilterChip border (F25):** not a 1.4.11 failure (the label identifies the chip);
  no stronger border. The chip is `--cp-fill-secondary` with its label at 11.8:1 or more; a
  border, if drawn, is `--cp-border-default`.
- **Avatar initials:** the `--cp-avatar-*` roles, light step 12 on step 4 (9.72-13.37:1), dark
  step 11 on step 4 (6.05-9.13:1).
- **T5:** no disabled colour roles: a disabled control is its real fill and label at
  `--cp-opacity-disabled` (0.4), the boards' rule (WCAG exempts inactive controls).
- **T6:** 40 is added off the Radix scale (`--cp-font-size-amount-input`, 40/48), as drawn;
  Radix 8 (35/40) is not used. Display large/medium are added the same way.
- **T7:** `--cp-shadow-card` and `--cp-fab-border*` are removed (the FAB has no ring; the
  backend unavailable dialog takes `--cp-elevation-3`).

## Radix `color` props: PROP_COLOR

Radix `color` props do not accept CSS variables. `PROP_COLOR` in `theme.ts` gives the Radix color
of each role, matching the scale of the `--cp-*` role of the same meaning: `accent`, `neutral`,
`debtOwed`, `debtOwing`, `debtSettled`, `success`, `danger`, `warning`, `info`, `solo` (violet).
Spec 05 §3 says `color` goes only through `PROP_COLOR`: in `apps/app/src` the ESLint entry
`[prop-color-roles]` bans a Radix palette name as a color value: a `color`/`<x>Color` JSX
attribute (`color="red"`, `color={on ? 'green' : 'gray'}`), an object field (`color: 'red'`), a
default (`color = 'mint'`), a `<x>Color` variable or assignment, a TS type (`color: 'green' |
'red'`, `type ShareColor = 'jade'`), as a string or a one-part template literal. Only the category
palette, `constants/category-ui.ts`, may hold palette names (its ignore glob); its consumers pass
`color={item.color}`. Not linted (review): a palette name passed through a helper argument, returned by a `function`
declaration, held in a map not named `*Color` or under a string key, passed to `useState` or a
generic type argument, or in a type alias not named `*Color`.

## Shipped scales

`RADIX_PALETTES` (= `radix-colors.css`) is `ROLE_SCALES` ∪ `CATEGORY_PALETTE` ∪ `COMPONENT_SCALES`
(`theme.ts`; `tokens.test.ts` checks it):

- `ROLE_SCALES`: olive, amber, blue, grass, green, red, teal, violet (the roles block; teal
  for the avatar initials, #1034).
- `CATEGORY_PALETTE`: the expense category colors of `constants/category-ui.ts` (gray, amber,
  blue, brown, crimson, gold, green, indigo, mint, orange, pink, purple, red, sky, teal, violet,
  yellow). `gray` also backs Radix `color="gray"`.
- `COMPONENT_SCALES`: jade, referenced only by the component block (`--cp-avatar-placeholder-from`).
  The legacy site palettes are gone: cyan went in #217 (the site uses `--cp-*` roles only), tomato
  in #1007 (its "you owe" usages are `PROP_COLOR.debtOwing`).

No scale was pruned in #1005: every candidate (brown, crimson, gold, purple, sky, yellow) is a
category color.

## How to add a token

1. Add it to `tokens.css` in the same PR that uses it, in the right group.
2. A color references a concrete scale step (`var(--olive-11)`), never `--accent-*` or
   `--gray-*`: those exist only inside `.radix-themes`, and on `:root` they are invalid.
3. Use a scale listed in `radix-colors.css` and `RADIX_PALETTES`; a new scale goes into both and
   into `ROLE_SCALES`, `CATEGORY_PALETTE` or `COMPONENT_SCALES`.
4. Run `tokens.test.ts`. It checks: `RADIX_PALETTES` equals the imports of `radix-colors.css`, is
   the union of the three palette lists and covers every palette name used in `apps/app/src` and
   `apps/site/src`; every color token in both blocks is one step of an imported scale (not
   `gray`), a step or token darkened with black, or a step muted with olive-11 (1-99 %, #1092), literals only for the D23 and #1034 exceptions, no
   `var(--cp-*)` that tokens.css does not declare, no duplicates; the same selector list on every block and the gutter block after the
   main blocks; component tokens only in their block, none repeating a role value; no
   `--cp-selection-*` and no jade in the roles; `BRAND_COLORS` equals the light values of
   `--cp-brand-primary` and `--cp-surface-base`, its PWA colours the light and dark
   `--cp-surface-page` (#1092); `--cp-accent-*` and `--cp-focus-ring` use the
   theme accent scale; each `PROP_COLOR` role is the scale of its `--cp-*` tokens (dark overrides
   included; `-on-solid` labels excepted); the dark block overrides only `DARK_OVERRIDES`; the
   #1034 contrast pairs and states (section 5); `TYPE_ROLES`, `CSS_TYPE_ROLES`,
   `ICON_SIZE` and the `BREAKPOINTS.sm` gutter match tokens.css; `--cp-width-shell` equals
   `DESKTOP_SHELL_MAX_WIDTH`; the `--cp-z-*` order.

## What is forbidden

Each rule names its check. Existing ESLint violations sit in `eslint-suppressions.json` and only
shrink.

| Rule                                                                                          | Check                                                                                       |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Raw hex, `rgb()`/`hsl()` and friends, named colors in CSS                                     | stylelint `color-no-hex`, `color-named`, `function-disallowed-list` (`stylelint.config.js`) |
| Raw hex, `rgb(a)()`, `hsl(a)()` or `var(--<palette>-N)` in TS/TSX and Astro frontmatter       | ESLint `no-raw-colors` (`config/eslint/project.js`)                                         |
| A Radix palette name as a color value (JSX, field, default, variable, type) in `apps/app/src` | ESLint `prop-color-roles` (`config/eslint/project.js`)                                      |
| Any `var(--x)` in CSS other than `--cp-*` or local `--_*`                                     | stylelint `declaration-property-value-disallowed-list`                                      |
| A `--cp-*` name that is not in `tokens.css` (typos)                                           | stylelint `csstools/value-no-unknown-custom-properties`                                     |
| `.rt-*` selectors outside `apps/app/src/styles/radixStylesOverwrite.css`                      | stylelint `selector-disallowed-list`                                                        |
| `style={{}}` with ordinary properties; only custom properties (`{ '--x': v }`)                | ESLint `inline-style` (`config/eslint/project.js`)                                          |
| `styled-components` imports (removed in #901)                                                 | ESLint `no-restricted-imports` `[styled-components]` (`config/eslint/project.js`)           |
| `@radix-ui/colors` imports                                                                    | ESLint `no-restricted-imports` `[radix-colors]` (`config/eslint/project.js`)                |

Exceptions, exactly as configured:

- `packages/tokens/**` is ignored by stylelint and by `no-raw-colors`.
- `apps/app/src/components/global-error-boundary/styles.css` may use hex, named colors, color
  functions and any variable: it renders without the app CSS.
- The site files in `SITE_PALETTE_VAR_FILES` (`stylelint.config.js`) may still use Radix palette
  variables; hex, `rgb()`, named colors and `.rt-*` stay banned there. The list only shrinks.
- A string that looks like hex but is not a color (`'#add'`):
  `eslint-disable-next-line no-restricted-syntax -- not a color: <reason>`. Anchors such as
  `'#add-expense'` are not matched at all.

## styled-components: frozen, then gone

styled-components was removed in #901: the dependency is gone and importing it is a lint error
(`no-restricted-imports` `[styled-components]`). The allowlist, the touch rule (D34) and its
exempt list were deleted with it. Style with Radix props, then a CSS Module
(`Component.module.css`, `var(--cp-*)`).

## Removed: `themeColor()`

`themeColor()` (`helpers/colors.ts`), `constants/styled-themes.ts` and the styled `ThemeProvider`
were removed in #899. Colors come only from `@chipin/tokens` (`var(--cp-*)`, `PROP_COLOR`).
