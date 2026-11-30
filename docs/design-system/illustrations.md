# Illustration style

Status: approved in [#763](https://github.com/ChipIn-one/chipin-frontend/issues/763). The visual
spec is the Mascot page of the
[ChipIn screens canvas](https://claude.ai/artifact/63rqTz3JA6hhZxXJJLr79C#page-mascot), and its
[Usage rules board](https://claude.ai/artifact/63rqTz3JA6hhZxXJJLr79C#artboard-mascot-UsageRules)
holds the same rules. The canvas shows how it looks; this page is the rules. Colors are named by
role only, see [tokens.md](tokens.md).

## The cast

- Three outlined beans in flat token colors. Chip is in every picture.
- Chip: the green lead, short and round, big laugh.
- Kit: a short white friend with a playful ":3". Stands left of Chip and leans in.
- Bo: a tall, thin white friend with an open smile and a calm look. Stands right and upright.
- The silhouettes (round, short and leaning, tall and thin) tell them apart, even at 40 px. Keep
  them. Kit's ":3" is checked down to 40 px.
- Signature faces stay unless the moment needs another one: Chip is calm on Empty and worried on
  Error. Nobody is ever sad or angry.

## Two or three

- 2-cast (Chip + Kit): friend-to-friend and 1:1 moments. A debt with one person, settle-up between
  two, a friend's profile, Couple groups, error and offline.
- 3-cast (Chip, Kit, Bo): groups. Dashboard, group screens, welcome, success, invite (Bo's spot
  is a dashed empty place), group covers.
- The second character in a 2-cast is always Kit. Bo never appears in a 2-cast.

## Names

- Chip, Kit and Bo are used in file names and docs.
- They may appear in in-app help later. They are not used in UI copy for now.

## Where art appears

- Welcome and onboarding: empty dashboard, sign-in, first group.
- Empty states: one picture per screen, through the EmptyState presets
  ([#1016](https://github.com/ChipIn-one/chipin-frontend/issues/1016)), with one action.
- Invite and join: invite sheet, `JoinScreen`, invalid invite.
- Moments: settled up, all settled, full-screen error and offline.
- Default group covers, one per group type
  ([#1057](https://github.com/ChipIn-one/chipin-frontend/issues/1057)).
- Landing, store and social banners.

## Where art never appears

- Next to money: amounts, balances, debt rows, the settle-up form.
- In lists, rows, tables, cards in a feed, toasts or menus.
- In confirm dialogs, above all destructive ones.
- Inside buttons, tabs or the app bar. Never as an avatar or as the logo.
- Over a user's photo or cover.
- Art never carries status or meaning alone. The title and the text next to it do.

## Sizes

Sizes are for a 390 px phone unless noted.

- Hero (full-screen empty, welcome, sign-in): 280 x 210, at most 40 % of the free height, so the
  primary action stays in the bottom third. `viewBox` 240 x 180.
- Spot (inline empty state in a section): 120 x 90.
- Heads (one character, 40 to 64 px): only for small spots such as a tip or an empty avatar slot.
- Below 40 px there is no mascot. Use the logo or a lucide icon tile.
- Desktop (1440 px): hero up to 360 x 270, centred in the content column.
- Cover: 4:1, 390 x 98 on a phone, `viewBox` 480 x 120. Cast and props stay inside the middle 60 %.
  The band role fills the rest.

## Backgrounds

- Default: drifting bars. The three pills of the ChipIn mark, scattered off the edges, one of them
  pale gold.
- Scenes use `--cp-accent-surface` and `--cp-avatar-amber-surface`. Covers use `--cp-surface-card`
  at 50 % fill opacity over the band role.
- Plain (nothing behind the cast) below 160 px wide: spots, heads and avatar slots.
- No leaves, clouds, gradients, shadows or logo stamps.

## Color roles

- Only `--cp-*` roles, named in the SVG, for example `fill="var(--cp-brand-primary)"`. No hex in
  art files. Token names and meanings are in [tokens.md](tokens.md).
- One file serves light and dark, because the roles switch with the theme.
- Roles by part:
  - Line: `--cp-accent-text`.
  - Chip: `--cp-brand-primary`.
  - Friends: `--cp-surface-card`.
  - Chip's face: `--cp-media-scrim` at 72 % fill opacity.
  - Shine: `--cp-media-on`.
  - Gold props: `--cp-brand-mark-gold`.
  - Tongue: `--cp-avatar-red-surface`.
  - Empty place (Bo's dashed spot): `--cp-border-control`.
- Cover bands: Trip `--cp-avatar-blue-surface`, Flatmates `--cp-avatar-amber-surface`, Couple
  `--cp-avatar-violet-surface`, Event `--cp-avatar-teal-surface`, Teams
  `--cp-accent-surface-strong`, Other `--cp-fill-secondary`.
- At most four roles plus the face. A cover adds its band. Flat fills only.
- Never debt, danger or status colors. Red and green keep their money meaning.

## Files and export

- UI art is SVG, rendered inline as a React component so the CSS variables apply. An `<img>` of an
  SVG cannot read them.
- Names: `illus-cast-<moment>.svg` (3-cast), `illus-duo-<moment>.svg` (2-cast),
  `illus-<chip|kit|bo>-head.svg`, `cover-<type>.svg` (trip, flatmates, couple, event, teams,
  other; the list follows the final types in #1057).
- Home: `packages/tokens/assets/illustrations/`, shared by the app, the site and future native
  apps.
- Keep shapes simple: no masks, filters, text or embedded images. Then the same SVG converts
  cleanly to an Android VectorDrawable and an iOS vector asset, where each role becomes a named
  color set (light and dark) and the token names stay.
- Budgets: at most 6 KB per SVG, 4 KB per cover, 60 KB for a landing hero. Coordinate with
  [#672](https://github.com/ChipIn-one/chipin-frontend/issues/672).
- A landing photo or large scene is WebP at 1x and 2x. Use PNG only for stores and OG images.

## Accessibility and motion

- Art is decorative: `aria-hidden` or an empty `alt`. The title and lead carry the meaning.
- No motion by default. An optional entrance may last at most `--cp-duration-slow`, and it is off
  under reduced motion.
- A user cover upload replaces the default cover. Text over a photo uses `--cp-media-on` on
  `--cp-media-scrim`. Default covers need no scrim.
