# ResultScreen

`import { ResultScreen } from 'basics/result-screen';` (named export).

## Purpose

The one full-page result (#1011, Comp-Feedback board): a page that cannot show its content, centred
on the screen. Tile 96 with a 40 px icon, 12 from the tile to the title, a `title-2` heading, one
line of `body-sm` secondary text and one full-width primary action.

## When to use

| Case                      | Where                                                   | Tile    | Title / line keys                                                       | Action          |
| ------------------------- | ------------------------------------------------------- | ------- | ----------------------------------------------------------------------- | --------------- |
| 404 (unknown address)     | `pages/404-page/Page404`                                | neutral | `errors:page404.title` / `.subtitle`                                    | Go to Home      |
| Group not found (GRP-017) | `pages/group-page/components/GroupNotFound`             | neutral | `group:page.notFoundTitle` / `.notFoundDescription`                     | Go to dashboard |
| Invite invalid or expired | `components/invite/InviteJoinConfirmation`              | danger  | `group:join.invalidTitle` / `friends:join.invalidTitle` and description | Go to home      |
| Backend down (NET-002)    | `components/backend-unavailable-page`                   | neutral | `errors:backendUnavailable.title` / `.description`                      | Try again       |
| Crash                     | `app/router/RouteErrorView`, `GlobalErrorFallback`      | danger  | `errorBoundary.title` / `.description`                                  | Reload          |
| Update available          | `RouteErrorView` (failed chunk), `UpdateRequiredScreen` | neutral | `errorBoundary.newVersionTitle` / `pwa:updateRequired.*`                | Reload / Update |

- The danger tile only when something failed or expired.
- Not for a block of a page that failed to load: that is an inline error with Retry
  ([patterns/states.md](../patterns/states.md)).

## Props

Source: [`basics/result-screen/ResultScreen.tsx`](../../../apps/app/src/basics/result-screen/ResultScreen.tsx).

| Prop                               | Type                       | Default     | Description                                                    |
| ---------------------------------- | -------------------------- | ----------- | -------------------------------------------------------------- |
| `icon`                             | `LucideIcon`               | required    | 40 px icon in the decorative tile                              |
| `tone`                             | `'neutral' \| 'danger'`    | `'neutral'` | Neutral fill tile, or the danger status surface                |
| `title`                            | `string`                   | required    | The `h1` (`title-2`)                                           |
| `description`                      | `string`                   | required    | One line, `body-sm` secondary                                  |
| `action`                           | `ReactNode`                | required    | The one primary: the DS `Button` `primary` `fullWidth` (md 48) |
| `footer`                           | `ReactNode`                | —           | A live line under the action (a failed retry)                  |
| `as`                               | `'main' \| 'div'`          | `'div'`     | `main` when it is the whole page                               |
| `role`                             | `'alert' \| 'alertdialog'` | —           | With a role it is labelled by its title and line               |
| `fullHeight`                       | `boolean`                  | `false`     | Fill the viewport (blocking screens) instead of the layout     |
| `renderTitle`, `renderDescription` | `(props) => ReactNode`     | —           | A dialog renders `Dialog.Title` / `Dialog.Description`         |

Plain elements and a CSS Module only (no Radix primitives inside), so the global crash fallback can
render it outside the Radix theme with a native button.

## Accessibility and i18n

- The tile is decorative (`aria-hidden`); the title is the page's `h1`.
- Blocking screens keep their semantics: the backend-down screen is a Radix dialog (focus stays in
  it, Try again is focusable, NET-005), update-required is an `alertdialog`, the crash is an
  `alert`.
- All text comes from i18n.

## Example

```tsx
<ResultScreen
    icon={SearchIcon}
    title={t('page404.title')}
    description={t('page404.subtitle')}
    action={
        <Button variant="primary" fullWidth asChild>
            <Link to={ROUTES.DASHBOARD}>{t('page404.goHome')}</Link>
        </Button>
    }
/>
```

## Platform mapping

| Platform | Component               |
| -------- | ----------------------- |
| Web (M3) | Custom full-screen page |
| iOS      | Custom full-screen view |
| Flutter  | `Scaffold` page         |
