# Components registry

**Search here before creating anything.** If a component below does the job, use it; if it almost
does, extend it. Radix Themes primitives (`Button`, `Card`, `Dialog`, `Text`, …) are used directly:
see https://www.radix-ui.com/themes/docs. Paths below are import paths inside `apps/app/src`.

## Cards

One card per ChipIn-specific component in [`components/`](components/): purpose, when to use, props,
states, accessibility and i18n, example.

- [Amount](components/amount.md)
- [AmountInput](components/amount-input.md) (legacy, Settle up only)
- [Field family](components/field.md) (`Field`, `TextField`, `TextArea`, `SearchField`, `AmountField`, `DateField`, `PhotoField`)
- [DebtAmount](components/debt-amount.md)
- [OwedStatusText](components/owed-status-text.md)
- [BalanceBadges](components/balance-badges.md) (with `BalanceBadgesSkeleton`)
- [BalanceSummaryText](components/balance-summary-text.md)
- [UserAvatar](components/user-avatar.md)
- [GroupAvatar](components/group-avatar.md)
- [UsersRow](components/users-row.md)
- [GroupRoleBadge](components/group-role-badge.md)
- [LedgerScopeBadge](components/ledger-scope-badge.md)
- [EmptyState](components/empty-state.md) (with the `No*EmptyState` variants)
- [ChipInLoader](components/chipin-loader.md) (with `PageLoader`)
- [Skeletons](components/skeletons.md) (`BalanceBadgesSkeleton` and `components/skeletons`)
- [SegmentedControl](components/segmented-control.md)
- [Select](components/select.md)
- [ListRow](components/list-row.md) (with `List`, `SectionHeader`, `RowCheckbox`, `RowRadio`, `RowSwitch`)
- [PickerRow](components/picker-row.md)
- [Row recipes](components/list-rows.md) (`GroupRow`, `MemberRow`, `FriendRow`, `ExpenseRow`, `SettlementRow`)
- [Dropdown](components/dropdown.md)
- [ProgressBar](components/progress-bar.md)
- [ModeLogotype](components/mode-logotype.md)
- [SignInPanel](components/sign-in-panel.md) (with `SignInScene` and `AuthButtons`)
- [InAppBrowserNotice](components/in-app-browser-notice.md) (with `InAppBrowserActions`)
- [Button, IconButton and Fab](components/button.md) (with `BackButton`)
- [Banner](components/banner.md) (with `BannerAction`)
- [Toast](components/toast.md) (`toast` from `helpers/toast`, `AppToaster`)
- [ResultScreen](components/result-screen.md)
- [Overlays](components/overlays.md) (`Dialog`, `Sheet`, `FullScreenTask`, `ConfirmSheet`, `StickyActionBar`, `Menu`, `Tooltip`)

## basics and components

- `basics/` holds presentational components: props in, JSX out. A basic may import only other
  basics, `helpers`, `shared` (money, lib) and the base folders (`constants`, `types`, `i18n`,
  `styles`, `assets`), plus packages (React, Radix, lucide, i18n, `@chipin/tokens`). It may not
  import `store`, `api`, `entities`, `hooks`, `components`, `features` or `pages`, and has no side
  effects (service worker, subscriptions, timers other than animation).
- `components/` holds ChipIn compositions: they may read stores, hooks and entities.
- A presentational component without a store used by two or more features lives in `basics`.

The import rules are enforced by `boundaries` from [`config/eslint/layers.js`](../../config/eslint/layers.js)
(`basics: ['basics', 'helpers', 'shared-lib', 'base']`); the side-effect rule is spec 05 §4.

## basics: exported from `basics/index.ts`

| Name                                                                                                                         | Purpose                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `Amount`                                                                                                                     | A money amount with currency, sign and precision; all money output goes through it ([card](components/amount.md))         |
| `AmountInput`                                                                                                                | Legacy bare money input (Settle up); new money input is `AmountField` ([card](components/amount-input.md))                |
| `BackButton`                                                                                                                 | Ghost `IconButton` that goes back in history; `on-media` over a cover ([card](components/button.md))                      |
| `BackgroundBox`                                                                                                              | Full-height (`100vh`) page box                                                                                            |
| `BalanceBadges`                                                                                                              | Per-currency balance badges with a show-more toggle and a loading skeleton ([card](components/balance-badges.md))         |
| `BalanceSummaryText`                                                                                                         | "You are owed … / you owe … / settled up" sentence for per-currency balances ([card](components/balance-summary-text.md)) |
| `ChipInLoader`                                                                                                               | Animated brand loader (SVG) ([card](components/chipin-loader.md))                                                         |
| `EmptyState`                                                                                                                 | Icon, title, description and one action for a screen without data ([card](components/empty-state.md))                     |
| `NoActivityEmptyState`, `NoFriendsEmptyState`, `NoGroupExpensesEmptyState`, `NoGroupMembersEmptyState`, `NoGroupsEmptyState` | Ready `EmptyState` texts; each takes an optional `action` ([card](components/empty-state.md))                             |
| `GroupRoleBadge`                                                                                                             | "Owner" badge; nothing for other members ([card](components/group-role-badge.md))                                         |
| `Image`                                                                                                                      | Image with loading/error states and a letters fallback; the only allowed `<img>` (ESLint)                                 |
| `LedgerScopeBadge`                                                                                                           | Badge naming the group of a ledger entry; hidden on that group's own page ([card](components/ledger-scope-badge.md))      |
| `OwedStatusText`                                                                                                             | "You are owed / You owe" with the amount, for one signed value ([card](components/owed-status-text.md))                   |
| `PageLoader`                                                                                                                 | Full-screen centered `ChipInLoader` ([card](components/chipin-loader.md))                                                 |
| `RadioCards` (type `RadioCardsItem`)                                                                                         | Radix `RadioCards` built from an `items` list                                                                             |
| `RelativeTime`                                                                                                               | Relative time text in the user's locale and 12/24h format                                                                 |
| `UserAvatar`                                                                                                                 | User avatar: picture or initials, with a loading state ([card](components/user-avatar.md))                                |

## basics: imported by path

| Name                                                                                                                                                  | Import path                              | Purpose                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AmountField`, `DateField`, `Field`, `FieldBox`, `PhotoField`, `SearchField`, `TextArea`, `TextField`, `useFieldError`                                | `basics/field`                           | Field family: label above, 48 box, hint / error below (#1025 timing), search pill, money hero, day picker in a Sheet, photo picker ([card](components/field.md)) |
| `Button`                                                                                                                                              | `basics/buttons`                         | DS button: primary, secondary, tertiary, destructive, link; md 48, sm 36 ([card](components/button.md))                                                          |
| `CopyButton`                                                                                                                                          | `basics/buttons`                         | Button that copies a value and confirms with a tooltip                                                                                                           |
| `DebtAmount`                                                                                                                                          | `basics/DebtAmount`                      | `Amount` colored by debt direction (owed/owe/settled) ([card](components/debt-amount.md))                                                                        |
| `Dropdown`                                                                                                                                            | `basics/Dropdown`                        | Radix dropdown menu from items or sections (icon, hint, disabled) ([card](components/dropdown.md))                                                               |
| `Fab`                                                                                                                                                 | `basics/buttons`                         | Phone floating action button (56), hidden on scroll down ([card](components/button.md))                                                                          |
| `IconButton`                                                                                                                                          | `basics/buttons`                         | 44 x 44 icon action: ghost, neutral-soft, on-media; `aria-label` required (optional with `asChild`) ([card](components/button.md))                               |
| `List`, `ListRow`, `ListSection`, `ListSections`, `SectionHeader`, `ListRowSkeleton`, `RowAmount`, `RowValue`, `RowCheckbox`, `RowRadio`, `RowSwitch` | `basics/list`                            | Grouped inset list, its 48 / 64 rows, section header and trailing controls ([card](components/list-row.md))                                                      |
| `LoadErrorEmptyState`                                                                                                                                 | `basics/empty-states`                    | `EmptyState` for a failed first load, with one secondary sm Retry ([card](components/empty-state.md))                                                            |
| `NoDebtsEmptyState`                                                                                                                                   | `basics/empty-states`                    | `EmptyState` for "no debts" ([card](components/empty-state.md))                                                                                                  |
| `NoDirectFriendEmptyState`                                                                                                                            | `basics/empty-states`                    | `EmptyState` for a direct expense with no mutual known user (EXP-067) ([card](components/empty-state.md))                                                        |
| `OfflineEmptyState`                                                                                                                                   | `basics/empty-states`                    | `EmptyState` for offline with nothing cached, no action ([card](components/empty-state.md))                                                                      |
| `PickerRow`                                                                                                                                           | `basics/list`                            | Row that opens a picker: label, value, chevron; a Radix trigger ([card](components/picker-row.md))                                                               |
| `ProgressBar`                                                                                                                                         | `basics/progress-bar/ProgressBar`        | Radix `Progress` with the value clamped to `0..max` ([card](components/progress-bar.md))                                                                         |
| `SegmentedControl`                                                                                                                                    | `basics/SegmentedControl`                | Radix segmented control of items: 40, 2-3 options, the Field family look ([card](components/segmented-control.md))                                               |
| `Select`                                                                                                                                              | `basics/Select`                          | Radix select from items, with a custom item render; a `PickerRow` trigger ([card](components/select.md))                                                         |
| `BalanceBadgesSkeleton`                                                                                                                               | `basics/skeletons/BalanceBadgesSkeleton` | Loading placeholder of `BalanceBadges` ([card](components/skeletons.md))                                                                                         |
| `Banner`, `BannerAction`                                                                                                                              | `basics/banner`                          | Inline notice: info, warning, danger, success; optional action ([card](components/banner.md))                                                                    |
| `ResultScreen`                                                                                                                                        | `basics/result-screen`                   | Full-page result: tile, title, one line, one primary ([card](components/result-screen.md))                                                                       |
| `AppToaster`                                                                                                                                          | `basics/toast`                           | The one toaster (in `TopLayer`); `toast` is `helpers/toast` ([card](components/toast.md))                                                                        |
| `ConfirmSheet`                                                                                                                                        | `basics/overlays`                        | Question before an action: action sheet on phone (tile, destructive first, Cancel), 400 Dialog from sm ([card](components/overlays.md))                          |
| `Dialog`                                                                                                                                              | `basics/overlays`                        | Centred dialog: title, close X, 560 / 480 / 400 ([card](components/overlays.md))                                                                                 |
| `FullScreenTask`                                                                                                                                      | `basics/overlays`                        | Phone form: full screen, close left, title-2; 560 Dialog from sm ([card](components/overlays.md))                                                                |
| `Menu`                                                                                                                                                | `basics/overlays`                        | Actions from a visible button: action sheet on phone, 240 popover from sm ([card](components/overlays.md))                                                       |
| `Sheet`                                                                                                                                               | `basics/overlays`                        | Phone bottom sheet (grabber, swipe, unsaved-input guard); Dialog from sm ([card](components/overlays.md))                                                        |
| `StickyActionBar`                                                                                                                                     | `basics/overlays`                        | One full-width primary above the keyboard and safe area; dialog footer from sm ([card](components/overlays.md))                                                  |
| `Tooltip`                                                                                                                                             | `basics/overlays`                        | Pointer hover and keyboard focus tooltip for an icon button, never the only label ([card](components/overlays.md))                                               |

## components: top-level files

| Name                          | Import path                   | Purpose                                                                                      |
| ----------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------- |
| `AddExpenseButton`            | `components/AddExpenseButton` | Add expense: phone FAB; header, sidebar primary ([card](components/button.md))               |
| `AuthButtons`                 | `components/AuthButtons`      | Sign-in actions: Google, or the in-app-browser way out ([card](components/sign-in-panel.md)) |
| `CurrencySelect`              | `components/CurrencySelect`   | Searchable currency picker                                                                   |
| `Footer`                      | `components/Footer`           | Public pages footer with logo and media links                                                |
| `GroupAvatar`                 | `components/GroupAvatar`      | Group avatar from its cover, icon fallback ([card](components/group-avatar.md))              |
| `GroupsCards`                 | `components/GroupsCards`      | Group card list with debt filter, search and settled toggle                                  |
| `Header`                      | `components/Header`           | Sticky top header                                                                            |
| `LanguageSelector`            | `components/LanguageSelector` | Language picker (compact or full)                                                            |
| `NavButton`, `UnstyledButton` | `components/NavButton`        | Router link (`<a href>`) styled as a button; unstyled base with a focus ring                 |
| `OfflineQRCode`               | `components/OfflineQRCode`    | QR code drawn locally on a canvas (works offline)                                            |
| `UsersRow`                    | `components/UsersRow`         | Overlapping member avatars, up to `max` ([card](components/users-row.md))                    |
| `ViewModeSwitch`              | `components/ViewModeSwitch`   | Switch between group and solo mode                                                           |

## components: folders

| Name                                                                                                | Import path                                                                      | Purpose                                                                                                                |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `BackendUnavailableGate`, `BackendUnavailablePage`                                                  | `components/backend-unavailable-page`                                            | Blocks the app with a full-screen notice while the backend is down                                                     |
| `DashboardOnboarding`                                                                               | `components/dashboard-onboarding`                                                | Dashboard empty state: what ChipIn is, one first action                                                                |
| `DashboardHeader`, `DashboardSummary`                                                               | `components/dashboard-summary`                                                   | Dashboard greeting; total balance with expandable details                                                              |
| `GlobalErrorBoundary`                                                                               | `components/global-error-boundary`                                               | Top-level crash fallback (renders without the app CSS)                                                                 |
| `GroupCard`                                                                                         | `components/group-card`                                                          | One group as an interactive card with its balance                                                                      |
| `InAppBrowserNotice`, `InAppBrowserActions`                                                         | `components/in-app-browser-notice/InAppBrowserNotice`, `.../InAppBrowserActions` | One-line in-app-browser notice and its way-out actions instead of Google ([card](components/in-app-browser-notice.md)) |
| `InteractiveCard`                                                                                   | `components/interactive-card/InteractiveCard`                                    | A whole card as a link; rules in [patterns/groups.md](patterns/groups.md#interactive-cards)                            |
| `LandingNav`, `LandingMobileMenu`                                                                   | `components/header/LandingNav`, `components/header/LandingMobileMenu`            | Public header navigation, desktop and mobile                                                                           |
| `GroupRow`, `MemberRow`, `FriendRow`, `ExpenseRow`, `SettlementRow`, `OwnDebtAmount`                | `components/list-rows`                                                           | Row recipes on `ListRow`; debt colours only for the viewer's own debts ([card](components/list-rows.md))               |
| `InternalPageLayout`, `InternalPageColumns`, `InternalPageColumnsFromSm`                            | `components/internal-page-layout`                                                | Signed-in page shell (sidebar, mobile nav); main + side columns                                                        |
| `InviteActionRows`, `InviteQRModal`                                                                 | `components/invite`                                                              | Invite actions (share/copy link, QR); modal with the invite QR                                                         |
| `InviteJoinConfirmation`                                                                            | `components/invite/InviteJoinConfirmation`                                       | Confirm or cancel joining a group or friend from an invite                                                             |
| `InviteOnboarding`                                                                                  | `components/invite-onboarding`                                                   | Empty state that invites the first friend                                                                              |
| `ModeLogotype`                                                                                      | `components/mode-logotype`                                                       | Logo lockup with the group/solo mode badge ([card](components/mode-logotype.md))                                       |
| `DesktopSidebar`, `HeaderNav`, `MobileNavBar`                                                       | `components/nav-bars`                                                            | App navigation: desktop sidebar, header nav, mobile bottom bar                                                         |
| `OfflineBanner`                                                                                     | `components/offline-banner`                                                      | Inline offline warning `Banner` with Retry                                                                             |
| `OfflineStatus`                                                                                     | `components/offline-status`                                                      | Compact offline status (warning role) above dialogs; no controls                                                       |
| `OnlineOnly`, `OnlineOnlyGroup`                                                                     | `components/online-only`                                                         | Disable an online-only button / group of controls offline, saying why                                                  |
| `OutboxBalanceCaption`                                                                              | `components/outbox-balance-caption`                                              | Caption that a balance excludes unsent operations                                                                      |
| `PageBreadcrumb`                                                                                    | `components/page-breadcrumb`                                                     | Back link to the parent page with the page title                                                                       |
| `SearchSelect`, `CategorySearchSelect`                                                              | `components/search-select`                                                       | Searchable select in a popover; the expense category picker                                                            |
| `SignInPanel`                                                                                       | `components/sign-in-panel`                                                       | Sign-in content of the prompt and `/login`: scene, logo, value line, actions ([card](components/sign-in-panel.md))     |
| `ActivityFeedSkeleton`, `ActivityDateDividerSkeleton`, `FriendsPageSkeleton`, `GroupsCardsSkeleton` | `components/skeletons`                                                           | Loading placeholders of those screens ([card](components/skeletons.md))                                                |
| `ActivityEventSkeleton`                                                                             | `components/skeletons/activity-event-skeleton`                                   | Loading placeholder of one activity event ([card](components/skeletons.md))                                            |
| `SummaryDebtCards`, `OwedToYouCard`, `YouOweCard`, `TotalBalanceCard`                               | `components/summary-debt-cards`                                                  | Balance summary cards: owed to you, you owe, total                                                                     |
| `UserProfileSummary`                                                                                | `components/user-profile-summary`                                                | Avatar, name and email of a user                                                                                       |

## components/modals

Import from `components/modals`. The overlays themselves are `basics/overlays`
([card](components/overlays.md)). Adapters: `BaseAlertDialog` (a `ConfirmSheet` with the older
props), `BaseModal` with `OverlayBody` and `OverlayFooter` (a `Dialog`, only for `InviteQRModal`
until #1036); `ModalRouter` (a multi-step `Sheet`). Ready modals:
`AuthModal`, `CreateUpdateGroupModal`, `EarlySupporterPromoModal`, `SettleUpModal`,
`UserAvatarModal`. `SignInEntry` (sign-in button that opens `AuthModal`) is imported from
`components/modals/auth-modal`. Ready confirmations: `KickGroupMemberAlertDialog`, `LeaveGroupAlertDialog`,
`RemoveFriendAlertDialog`, `RemoveGroupAlertDialog`, `RemoveLedgerEntryAlertDialog`.

## Not components, but reuse them

- `useSignOutConfirm` (`components/sign-out-confirm`): sign-out with a confirm dialog when unsent
  operations would be lost.

Developer tools, not for product UI: `DevMenu` (shown to admins), `ThemeSwitcherDev` (`components/`).
