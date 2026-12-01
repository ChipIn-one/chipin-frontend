// Theme constants for Radix Themes, the PWA manifest and the site (spec 05 §1, D23, D31).
// Written by hand; tokens.test.ts keeps them in sync with tokens.css and radix-colors.css.

/** The props of the single `<Theme>` (`AppTheme`); `appearance` comes from the store. */
export const RADIX_THEME = {
    accentColor: 'grass',
    grayColor: 'olive',
    radius: 'large',
    panelBackground: 'solid',
    scaling: '100%',
} as const;

/**
 * Roles for Radix `color` props, which do not accept CSS variables. Each role matches the
 * scale of the `--cp-*` role of the same meaning in tokens.css (`gray` is the olive gray of
 * `RADIX_THEME.grayColor` inside `<Theme>`).
 */
export const PROP_COLOR = {
    accent: RADIX_THEME.accentColor,
    neutral: 'gray',
    debtOwed: 'green',
    debtOwing: 'red',
    debtSettled: 'gray',
    success: 'green',
    danger: 'red',
    warning: 'amber',
    info: 'blue',
    solo: 'violet',
} as const;

/**
 * Type roles for Radix `<Text>`: `size` is the Radix step ('1'..'9'), the same step as
 * `--cp-font-size-N`/`--cp-line-height-N` of `--cp-type-<role>` in tokens.css. Not for
 * `<Heading>`, which has its own line heights and letter spacing: a title is
 * `<Text as="h2" …>`. `display` is for the site/landing only and also needs
 * `letterSpacing: var(--cp-type-display-tracking)`; `amountHero` also takes tabular numbers.
 */
export const TYPE_ROLES = {
    display: { size: '8', weight: 'bold' },
    amountHero: { size: '7', weight: 'bold' },
    title1: { size: '6', weight: 'bold' },
    title2: { size: '5', weight: 'bold' },
    title3: { size: '3', weight: 'bold' },
    body: { size: '3', weight: 'regular' },
    bodySm: { size: '2', weight: 'regular' },
    label: { size: '2', weight: 'medium' },
    caption: { size: '1', weight: 'regular' },
} as const;

/**
 * Type roles off the Radix `<Text>` scale (#1034), used only as `font: var(--cp-type-<role>)` in
 * CSS: each is built from `--cp-font-size-<role>`/`--cp-line-height-<role>`. `amount-input` is
 * 40/48 bold (tabular numbers as amount hero); `display-lg` (44/52, 72/84 from `md`) and
 * `display-md` (32/36, 48/56 from `md`) are for the site/landing and take the display tracking.
 */
export const CSS_TYPE_ROLES = ['amount-input', 'display-lg', 'display-md'] as const;

/** Icon sizes in px for the lucide `size` prop; equal to `--cp-icon-*`. */
export const ICON_SIZE = {
    sm: 16,
    md: 20,
    lg: 24,
    tile: 32,
    hero: 48,
} as const;

/** Radix breakpoints (min-width, px); `--cp-gutter` grows from `sm`, the display sizes from `md`. */
export const BREAKPOINTS = {
    xs: 520,
    sm: 768,
    md: 1024,
    lg: 1280,
    xl: 1640,
} as const;

/** The Radix color scales imported by radix-colors.css, in the same order. */
export const RADIX_PALETTES = [
    'gray',
    'olive',
    'amber',
    'blue',
    'brown',
    'crimson',
    'gold',
    'grass',
    'green',
    'indigo',
    'jade',
    'mint',
    'orange',
    'pink',
    'purple',
    'red',
    'sky',
    'teal',
    'violet',
    'yellow',
] as const;

export type RadixPalette = (typeof RADIX_PALETTES)[number];

/** The scales the `--cp-*` roles of tokens.css reference (the component block excluded). */
export const ROLE_SCALES = [
    'olive',
    'amber',
    'blue',
    'grass',
    'green',
    'red',
    'teal',
    'violet',
] as const;

/**
 * The avatar initials colours: each has `--cp-avatar-<color>-surface` (step 4) and
 * `--cp-avatar-<color>-text` (step 12 light, 11 dark) in tokens.css (#1034).
 */
export const AVATAR_COLORS = ['blue', 'amber', 'violet', 'teal', 'red', 'olive'] as const;

/** The palette of the expense categories (`constants/category-ui.ts` in the app). */
export const CATEGORY_PALETTE = [
    'gray',
    'amber',
    'blue',
    'brown',
    'crimson',
    'gold',
    'green',
    'indigo',
    'mint',
    'orange',
    'pink',
    'purple',
    'red',
    'sky',
    'teal',
    'violet',
    'yellow',
] as const;

/**
 * Scales only the component block of tokens.css references, by no role or category:
 * `jade` for `--cp-avatar-placeholder-from`. The legacy site palettes went with #217 (cyan
 * removed; the site uses `--cp-*` roles only).
 */
export const COMPONENT_SCALES = ['jade'] as const;

/**
 * The only brand hex outside tokens.css (D23): the PWA manifest, `<meta name="theme-color">`
 * and the site read it. `themeColor` is the light value of `--cp-brand-primary` (grass-9),
 * `backgroundColor` the light value of `--cp-surface-base` (olive-1).
 *
 * The PWA colours are the page (#1092, owner 2026-12-01; they replace the interim values of
 * 2026-11-20, grass-10 `#3e9b4f` and `#ffffff`): `pwaThemeColor` is the light
 * `--cp-surface-page` (olive-3), only for the light `<meta name="theme-color">` (status bar and
 * browser UI); the manifest has no `theme_color` since #1132, so the Android nav bar of the
 * installed app follows the system theme. `pwaThemeColorDark` the dark `--cp-surface-page`
 * (olive-1 dark), for the `<meta name="theme-color" media="(prefers-color-scheme: dark)">`.
 * The manifest has one `background_color` (the splash), `pwaBackgroundColor`, the light page too
 * (the owner accepted a light splash in dark mode on Android). `tokens.test.ts` keeps them equal
 * to tokens.css.
 */
export const BRAND_COLORS = {
    themeColor: '#46a758',
    backgroundColor: '#fcfdfc',
    pwaThemeColor: '#eff1ef',
    pwaThemeColorDark: '#111210',
    pwaBackgroundColor: '#eff1ef',
} as const;

/**
 * The 3 Leaning mark colours (#1037), the same hex as `--cp-brand-mark-*` in tokens.css: the
 * SVG sources in `assets/` (logo, favicon, app icons) and the site OG image hold these literals.
 * `gold` is for white and light grounds (3.34:1 on white), `goldOnDark` for the green tile and
 * dark grounds; on the green tile (`green`) the green pills are `onTile`. `ink` is the wordmark
 * "Chip" on a light banner.
 */
export const BRAND_MARK_COLORS = {
    green: '#009C4F',
    gold: '#B88300',
    goldOnDark: '#F5B700',
    onTile: '#FFFFFF',
    ink: '#111210',
} as const;

/**
 * The banner colours of the tagline lockup (#1043), used with BRAND_MARK_COLORS only by the SVG
 * sources in `assets/banners/` and the site OG image. None is a `--cp-*` token (the app draws no
 * banners); `#FFFFFF` is also `--cp-media-on`. Light banner: ground `groundLight`, tagline
 * `tagline` (7.01:1). Dark banner: ground `groundDark` (ink), "Chip" `chipOnDark` (onTile),
 * tagline `taglineOnDark` (9.48:1).
 */
export const BRAND_BANNER_COLORS = {
    groundLight: '#F2F6EF',
    groundDark: BRAND_MARK_COLORS.ink,
    tagline: '#4F554D',
    taglineOnDark: '#B4BAB1',
    chipOnDark: BRAND_MARK_COLORS.onTile,
} as const;
