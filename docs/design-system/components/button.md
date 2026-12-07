# Button, IconButton and Fab

`import { Button, IconButton, Fab } from 'basics/buttons';` (named exports; types `ButtonProps`,
`ButtonVariant`, `ButtonSize`, `IconButtonProps`, `IconButtonVariant`, `FabProps`). The back
control is `BackLink` (`basics/top-bar`), an `IconButton` link ([TopBar](top-bar.md), #1015).

The actions of the approved design (Comp-Actions board, ChipIn-one/chipin-frontend#1035): native
`<button>` elements (or, `asChild`, a router link) styled in CSS Modules from the `--cp-*` roles
only. They replace the Radix Themes `Button` and `IconButton` in product UI; `NavButton` is gone:
navigation is a real link ([TopBar](top-bar.md), [TabBar](tab-bar.md), [Sidebar](sidebar.md),
#1015).

## Purpose

- **Button:** a labelled action in five variants (primary, secondary, tertiary, destructive, link)
  and two sizes (md 48, sm 36 in a 44 hit area), with an optional leading icon, full width and a
  loading state.
- **IconButton:** an icon-only action, 44 x 44 with a 20 px icon, in ghost, neutral-soft and
  on-media variants, always named. Size `sm` (ghost, neutral-soft) is a 36 circle with a 16 px
  icon in the same 44 hit area, for a row of 36 controls (the groups list search beside the filter
  chips, #450).
- **Fab:** the phone's floating "Add expense" (56 px, elevation 2, no ring), bottom-right, 16 px
  above the tab bar, hidden while the page scrolls down.

## When to use

- **primary:** the one main action of a screen (L8: one primary per screen). On a form it is
  `disabled` until the form is valid and shows `loading` while it saves (today's rule, KB EXP-064;
  [patterns/forms.md](../patterns/forms.md#buttons)). #1025 later changes it to stay enabled and
  show the errors on submit.
- **secondary:** the other actions beside the primary ("Settle up", "Copy"), the cancel of a
  dialog or form (`StickyActionBar`, `ConfirmSheet`), and the sm Retry of a failed load or the
  "Show more" toggle of a list.
- **tertiary:** low-emphasis actions ("Not now", "Later", the Cancel of an outbox row).
- **destructive:** only the confirm button of a destructive confirmation (ConfirmSheet /
  `AlertDialog`, [patterns/forms.md](../patterns/forms.md)). A delete entry point outside the
  confirm is tertiary or a menu item.
- **link:** an inline navigation in text or under a list ("View all"); usually `asChild` around a
  router `Link`. No loading state.
- **md** (default) on phone screens and forms; **sm** in dense rows, banners and toasts.
- **IconButton ghost:** back (top-left), close (top-left of a screen; top-right in sheets and
  dialogs), toolbar actions. **neutral-soft:** a round filled icon action on a plain surface.
  **on-media:** on a cover photo (a 40 px dark translucent circle inside the 44 hit).
- **Fab:** only through `AddExpenseButton type="mobile"` (the tab bar places it). Desktop has no
  FAB: "Add expense" is the primary Button in the page header.
- Labels are verbs. Do not use a Badge as a button; the outline, surface and soft-grey variants
  are gone.

## Props

Source: [`basics/buttons/Button.tsx`](../../../apps/app/src/basics/buttons/Button.tsx),
[`IconButton.tsx`](../../../apps/app/src/basics/buttons/IconButton.tsx),
[`Fab.tsx`](../../../apps/app/src/basics/buttons/Fab.tsx). Each also takes the native `<button>`
props (`onClick`, `type`, `form`, `ref`, `aria-*`, …); `type` defaults to `button`.

### Button

| Prop          | Type                                                                | Default  | Description                                                            |
| ------------- | ------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------- |
| `variant`     | `'primary' \| 'secondary' \| 'tertiary' \| 'destructive' \| 'link'` | required | The look; see When to use                                              |
| `size`        | `'md' \| 'sm'`                                                      | `'md'`   | md 48 (`--cp-control-height`), sm 36 (`-sm`) with a 44 hit; not link   |
| `leadingIcon` | `ReactNode`                                                         | none     | A lucide icon before the label, sized 20 (md) or 16 (sm)               |
| `fullWidth`   | `boolean`                                                           | `false`  | Takes the container width                                              |
| `loading`     | `boolean`                                                           | `false`  | Spinner in the icon slot, `aria-busy`, clicks ignored; focus kept      |
| `disabled`    | `boolean`                                                           | `false`  | Native `disabled` (`aria-disabled` and out of the tab order `asChild`) |
| `asChild`     | `boolean`                                                           | `false`  | Renders its one child (a router `Link`, an `<a href>`) with the look   |

`loading` wins over `disabled`: a loading button is never natively disabled (it keeps the focus),
it is `aria-disabled` and `aria-busy` and drawn at full strength, not at `--cp-opacity-disabled`.
The icon slot sizes any `svg` inside it, also one a caller wraps (a rotating chevron).

### IconButton

| Prop         | Type                                      | Default   | Description                                           |
| ------------ | ----------------------------------------- | --------- | ----------------------------------------------------- |
| `aria-label` | `string`                                  | required  | The translated name; optional only with `asChild`     |
| `variant`    | `'ghost' \| 'neutral-soft' \| 'on-media'` | `'ghost'` | The look; see When to use                             |
| `children`   | `ReactNode`                               | required  | One lucide icon (sized 20 by the button)              |
| `asChild`    | `boolean`                                 | `false`   | Renders its one child (a router `Link`) with the look |

### Fab

| Prop         | Type        | Default  | Description                                                       |
| ------------ | ----------- | -------- | ----------------------------------------------------------------- |
| `aria-label` | `string`    | required | The translated name (`t('buttons.addExpense')`)                   |
| `icon`       | `ReactNode` | required | One lucide icon (sized 24)                                        |
| `isHidden`   | `boolean`   | `false`  | Fades and slides out, then leaves the tab order and the a11y tree |

`Fab` does not position itself: the [TabBar](tab-bar.md) puts it bottom-right, 16 px above the tab bar (and
the safe-area inset), and `AddExpenseButton` passes `isHidden` from `useHideOnScrollDown`
(`components/useHideOnScrollDown.ts`: one passive window scroll listener; hidden after 8 px of
scrolling down, shown on scrolling up and at the top). A focused FAB stays shown, so the keyboard
focus is never lost to a hidden button. `InternalPageLayout` reserves the FAB
clearance under the page content on a phone while the FAB shows (tab bar + 16 + 56 + 16), so the
FAB never covers the last row.

## States

| State    | Button                                                                                                                                                                                       | IconButton                                                                                                            | Fab                                     |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Default  | primary `--cp-accent-solid` + `-on-solid`; secondary `--cp-fill-secondary` + `--cp-text-primary`; tertiary and link `--cp-accent-text`; destructive `--cp-status-danger-solid` + `-on-solid` | ghost transparent, neutral-soft `--cp-fill-secondary`, on-media a 45 % `--cp-media-scrim` circle with `--cp-media-on` | `--cp-accent-solid`, `--cp-elevation-2` |
| Hover    | pointer only (`@media (hover: hover)`): `-solid-hover`, `--cp-fill-secondary-hover`, `--cp-fill-hover`; link underline thickens                                                              | `--cp-fill-hover`, `--cp-fill-secondary-hover`, a 55 % circle                                                         | pointer only, `-solid-hover`            |
| Pressed  | `:active`: `-solid-pressed`, `--cp-fill-secondary-pressed`, `--cp-fill-pressed`                                                                                                              | `--cp-fill-pressed`, `--cp-fill-secondary-pressed`, a 65 % circle                                                     | `--cp-accent-solid-pressed`             |
| Focus    | `:focus-visible`: `--cp-focus-ring-width` ring of `--cp-focus-ring`, `--cp-focus-ring-offset` (T9)                                                                                           | same                                                                                                                  | same                                    |
| Disabled | the real fill and label at `--cp-opacity-disabled` (40 %, T5), never grey                                                                                                                    | same                                                                                                                  | same                                    |
| Loading  | spinner (static under reduced motion), label kept, `aria-busy`; not link                                                                                                                     | n/a                                                                                                                   | n/a                                     |
| Hidden   | n/a                                                                                                                                                                                          | n/a                                                                                                                   | hidden on scroll down                   |

The label/fill pairs pass 4.5:1 in light and dark, and rest, hover and pressed differ
(`packages/tokens/tokens.test.ts` section 5; [tokens.md](../tokens.md#values-and-contrast-1034)).
Motion uses `--cp-duration-*`, which are 0 under `prefers-reduced-motion`.

## Accessibility and i18n

- Native `<button>` (or the `asChild` link), so keyboard and roles are the platform's.
- Touch targets: md 48; sm and the link keep their visual box and get a 44 px hit area
  (`::after`); IconButton is 44 x 44; the FAB 56.
- `aria-label` is a required prop of IconButton and Fab (a type error without it); pass a
  translated string. With `asChild` an IconButton may take its name from the child instead (the
  cover picker `<label>` around a named file input). Button labels are visible text through i18n.
- Loading keeps the focus (no native `disabled` mid-action, also when `disabled` is set too) and
  sets `aria-busy` and `aria-disabled`; disabled uses native `disabled`, or `aria-disabled` plus
  `tabIndex -1` on an `asChild` link.
- The hidden FAB is `visibility: hidden` after its fade, so it leaves the tab order and the
  accessibility tree.

## Platform mapping

From the Platforms board (rows Button, IconButton, FAB and the FAB topic):

- **Button:** M3 Filled / Filled tonal / Text button; iOS prominent / bordered / plain; Flutter
  `FilledButton`, `FilledButton.tonal`, `TextButton`.
- **IconButton:** M3 icon button; iOS toolbar icon button; Flutter `IconButton` /
  `IconButton.filledTonal`.
- **FAB:** M3 FAB (Extended FAB available); custom on iOS; Flutter `FloatingActionButton`.

## Example

```tsx
import { Link } from 'react-router-dom';

import { Button, IconButton } from 'basics/buttons';

<Button variant="primary" leadingIcon={<PlusIcon />} loading={isSaving} onClick={save}>
    {t('buttons.save')}
</Button>;

<Button variant="link" asChild>
    <Link to={ROUTES.ACTIVITY}>{t('activity:viewAll')}</Link>
</Button>;

<IconButton variant="ghost" aria-label={t('buttons.close')} onClick={onClose}>
    <XIcon />
</IconButton>;
```

No gallery anchor: ds-gallery was removed (D33, ChipIn-one/chipin-frontend#830).
