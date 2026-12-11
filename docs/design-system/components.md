# Components registry

**Search here before creating anything.** If a component below does the job, use it; if it almost
does, extend it. Radix Themes primitives (`Dialog`, `Text`, …) are used directly (the card is the ChipIn
[Card](components/card.md)):
see https://www.radix-ui.com/themes/docs. Paths below are import paths inside `apps/app/src`.

## Cards

One card per ChipIn-specific component in [`components/`](components/): purpose, when to use, props,
states, accessibility and i18n, example.

- [Amount](components/amount.md)
- [AmountInput](components/amount-input.md) (legacy, Settle up only)
- [Field family](components/field.md) (`Field`, `TextField`, `TextArea`, `SearchField`, `AmountField`, `DateField`, `PhotoField`)
- [Card](components/card.md) (static and interactive)
- [BalanceText](components/balance-text.md)
- [BalanceSummaryCard / BalanceHeader](components/balance-summary-card.md)
- [Avatar and AvatarStack](components/avatar.md)
- [Badge](components/badge.md)
- [LedgerScopeBadge](components/ledger-scope-badge.md)
- [EmptyState](components/empty-state.md) (with `EmptyStatePreset`)
- [ChipInLoader](components/chipin-loader.md) (with `PageLoader`)
- [Skeletons](components/skeletons.md) (`basics/skeleton` primitives, `components/skeletons`)
- [FilterChip](components/filter-chip.md) (with `FilterChipGroup`)
- [GroupTypePicker](components/group-type-picker.md) (with `DefaultGroupCover`)
- [FriendPicker](components/friend-picker.md) (Add friends in New group, Add people)
- [SegmentedControl](components/segmented-control.md)
- [Select](components/select.md)
- [ListRow](components/list-row.md) (with `List`, `SectionHeader`, `RowCheckbox`, `RowRadio`, `RowSwitch`)
- [PickerRow](components/picker-row.md)
- [Combobox](components/combobox.md) (with `CurrencyCombobox`, `CategoryCombobox`)
- [SplitEditor](components/split-editor.md) (with `SplitEditorRow`, `SplitProgress`)
- [Row recipes](components/list-rows.md) (`GroupRow`, `MemberRow`, `FriendRow`, `ExpenseRow`, `SettlementRow`)
- [Dropdown](components/dropdown.md)
- [ProgressBar](components/progress-bar.md)
- [ModeLogotype](components/mode-logotype.md)
- [SignInPanel](components/sign-in-panel.md) (with `SignInScene` and `AuthButtons`)
- [OnboardingCard](components/onboarding-card.md) (dashboard, group, friends)
- [DashboardOnboarding](components/dashboard-onboarding.md) (with `EmptyDashboardScene`)
- [GetStartedGuide](components/get-started-guide.md) (with `getStartedProgress`)
- [GroupNextStep](components/group-next-step.md) (page-local, the waiting state with `GroupInviteRail`)
- [InviteSheet](components/invite-sheet.md) (with the page-local `GroupInviteSheet`)
- [InAppBrowserNotice](components/in-app-browser-notice.md) (with `InAppBrowserActions`)
- [EarlySupporterHero](components/early-supporter.md) (with `EarlySupporterTile`)
- [InstallAppCard](components/install-app.md) (with `InstallAppRow` and the iOS steps sheet)
- [Button, IconButton and Fab](components/button.md)
- [Banner](components/banner.md) (with `BannerAction`)
- [Toast](components/toast.md) (`toast` from `helpers/toast`, `AppToaster`)
- [ResultScreen](components/result-screen.md)
- [Overlays](components/overlays.md) (`Dialog`, `Sheet`, `FullScreenTask`, `ConfirmSheet`, `StickyActionBar`, `Menu`, `Tooltip`)
- [TopBar](components/top-bar.md) (large, compact, on-cover)
- [Tabs](components/tabs.md) (underline)
- [TabBar](components/tab-bar.md) (with `AppTabBar`)
- [Sidebar](components/sidebar.md) (with `SidebarProfileRow`, `BrandLockup`, `AppSidebar`)
- [PullToRefresh](components/pull-to-refresh.md)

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

| Name               | Purpose                                                                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Amount`           | A money amount with currency, sign and precision; all money output goes through it ([card](components/amount.md))                                                      |
| `AmountInput`      | Legacy bare money input (Settle up); new money input is `AmountField` ([card](components/amount-input.md))                                                             |
| `ChipInLoader`     | Animated brand loader (SVG) ([card](components/chipin-loader.md))                                                                                                      |
| `EmptyState`       | Page (art, title, one line, one action) or inline (tile, one line, tertiary sm action) empty state; screens use `EmptyStatePreset` ([card](components/empty-state.md)) |
| `Image`            | Image with loading/error states and a letters fallback; the only allowed `<img>` (ESLint)                                                                              |
| `LedgerScopeBadge` | Neutral `Badge` naming the group of a ledger entry; hidden on that group's own page ([card](components/ledger-scope-badge.md))                                         |
| `PageLoader`       | Full-screen centered `ChipInLoader` ([card](components/chipin-loader.md))                                                                                              |
| `RelativeTime`     | Relative time text in the user's locale and 12/24h format                                                                                                              |

## basics: imported by path

| Name                                                                                                                                                  | Import path                       | Purpose                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AmountField`, `DateField`, `Field`, `FieldBox`, `PhotoField`, `SearchField`, `TextArea`, `TextField`, `useFieldError`                                | `basics/field`                    | Field family: label above, 48 box, hint / error below (#1025 timing), search pill, money hero, day picker in a Sheet, photo picker ([card](components/field.md))         |
| `Avatar`, `AvatarStack`                                                                                                                               | `basics/avatar`                   | Person (circle) or group (rounded square) at 24 / 32 / 40 / 64: photo, initials on a seeded colour, skeleton; overlapping stack with "+N" ([card](components/avatar.md)) |
| `Badge`                                                                                                                                               | `basics/badges`                   | One size 20 pill with one word: neutral, success, danger, warning, info, solo ([card](components/badge.md))                                                              |
| `BalanceSummaryCard`                                                                                                                                  | `basics/balance-summary-card`     | One hero balance with its words and the neutral split: dashboard, group (card, phone header), friend; loading, settled ([card](components/balance-summary-card.md))      |
| `BalanceText`                                                                                                                                         | `basics/balance-text`             | The viewer's balance in words: owed, owe, settled; currency code, never a minus ([card](components/balance-text.md))                                                     |
| `Card`                                                                                                                                                | `basics/card`                     | Card surface, no border, padding 16; static, or the whole card as a link or button (hover, pressed, focus inset) ([card](components/card.md))                            |
| `Button`                                                                                                                                              | `basics/buttons`                  | DS button: primary, secondary, tertiary, destructive, link; md 48, sm 36 ([card](components/button.md))                                                                  |
| `CopyButton`                                                                                                                                          | `basics/buttons`                  | Button that copies a value and confirms with a tooltip                                                                                                                   |
| `Dropdown`                                                                                                                                            | `basics/Dropdown`                 | Radix dropdown menu from items or sections (icon, hint, disabled) ([card](components/dropdown.md))                                                                       |
| `Fab`                                                                                                                                                 | `basics/buttons`                  | Phone floating action button (56), hidden on scroll down ([card](components/button.md))                                                                                  |
| `IconButton`                                                                                                                                          | `basics/buttons`                  | 44 x 44 icon action (sm: 36 in a 44 hit): ghost, neutral-soft, on-media; `aria-label` required (optional with `asChild`) ([card](components/button.md))                  |
| `List`, `ListRow`, `ListSection`, `ListSections`, `SectionHeader`, `ListRowSkeleton`, `RowAmount`, `RowValue`, `RowCheckbox`, `RowRadio`, `RowSwitch` | `basics/list`                     | Grouped inset list, its 48 / 64 rows, section header and trailing controls ([card](components/list-row.md))                                                              |
| `FilterChip`, `FilterChipGroup`                                                                                                                       | `basics/filter-chip`              | Filter toggle: 36 pill in a 44 hit, `aria-pressed`, optional count; a named row of them ([card](components/filter-chip.md))                                              |
| `SkeletonBlock`, `SkeletonGroup`, `RowSkeleton`, `CardSkeleton`, `BalanceHeaderSkeleton`                                                              | `basics/skeleton`                 | Skeleton primitives: olive pulse, static under reduced motion; busy labelled container ([card](components/skeletons.md))                                                 |
| `PickerRow`                                                                                                                                           | `basics/list`                     | Row that opens a picker: label, value, chevron; a Radix trigger ([card](components/picker-row.md))                                                                       |
| `Combobox`                                                                                                                                            | `basics/combobox`                 | Searchable single-select picker: SearchField and list in a Sheet (Dialog from sm), Recent, results, no results ([card](components/combobox.md))                          |
| `ProgressBar`                                                                                                                                         | `basics/progress-bar/ProgressBar` | Radix `Progress` with the value clamped to `0..max` ([card](components/progress-bar.md))                                                                                 |
| `SegmentedControl`                                                                                                                                    | `basics/SegmentedControl`         | Radix segmented control of items: 40, 2-3 options, the Field family look ([card](components/segmented-control.md))                                                       |
| `SplitEditor`, `SplitEditorRow`, `SplitProgress`                                                                                                      | `basics/split-editor`             | Split money editor: segmented method + help, one people list (tick · person · money), progress line pinned above Done ([card](components/split-editor.md))               |
| `Select`                                                                                                                                              | `basics/Select`                   | Radix select from items, with a custom item render; a `PickerRow` trigger ([card](components/select.md))                                                                 |
| `Banner`, `BannerAction`                                                                                                                              | `basics/banner`                   | Inline notice: info, warning, danger, success; optional action ([card](components/banner.md))                                                                            |
| `ResultScreen`                                                                                                                                        | `basics/result-screen`            | Full-page result: tile, title, one line, one primary ([card](components/result-screen.md))                                                                               |
| `AppToaster`                                                                                                                                          | `basics/toast`                    | The one toaster (in `TopLayer`); `toast` is `helpers/toast` ([card](components/toast.md))                                                                                |
| `ConfirmSheet`                                                                                                                                        | `basics/overlays`                 | Question before an action: action sheet on phone (tile, destructive first, Cancel), 400 Dialog from sm ([card](components/overlays.md))                                  |
| `Dialog`                                                                                                                                              | `basics/overlays`                 | Centred dialog: title, close X, 560 / 480 / 400 ([card](components/overlays.md))                                                                                         |
| `FullScreenTask`                                                                                                                                      | `basics/overlays`                 | Phone form: full screen, close left, title-2; 560 Dialog from sm ([card](components/overlays.md))                                                                        |
| `Menu`                                                                                                                                                | `basics/overlays`                 | Actions from a visible button: action sheet on phone, 240 popover from sm ([card](components/overlays.md))                                                               |
| `Sheet`                                                                                                                                               | `basics/overlays`                 | Phone bottom sheet (grabber, swipe, unsaved-input guard); Dialog from sm ([card](components/overlays.md))                                                                |
| `StickyActionBar`                                                                                                                                     | `basics/overlays`                 | One full-width primary above the keyboard and safe area; dialog footer from sm ([card](components/overlays.md))                                                          |
| `Tooltip`                                                                                                                                             | `basics/overlays`                 | Pointer hover and keyboard focus tooltip for an icon button, never the only label ([card](components/overlays.md))                                                       |
| `TopBar`, `BackLink`                                                                                                                                  | `basics/top-bar`                  | Page heading bar 56: large title collapsing on scroll, compact with back, on-cover pinned over a cover; back = chevron link ([card](components/top-bar.md))              |
| `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`                                                                                                      | `basics/tabs`                     | Underline tabs over Radix Tabs: 44 high, 24 apart, active = primary text + 2 px underline ([card](components/tabs.md))                                                   |
| `TabBar`                                                                                                                                              | `basics/tab-bar`                  | Bottom navigation 56 + safe area: labelled links, active = `--cp-nav-highlight` pill, `aria-current`, FAB slot ([card](components/tab-bar.md))                           |
| `Sidebar`, `SidebarProfileRow`, `SidebarRailTooltip`                                                                                                  | `basics/sidebar`                  | Desktop navigation 280 or the 68 icon rail: logo, 44 rows (active, hover, focus), profile row ([card](components/sidebar.md))                                            |
| `BrandLockup`                                                                                                                                         | `basics/brand-lockup`             | Wide brand lockup B: mark, two-colour ChipIn, "win-win" tagline; `isMarkOnly`: the mark alone at 36 (the Sidebar rail) ([card](components/sidebar.md))                   |
| `PullToRefresh`                                                                                                                                       | `basics/pull-to-refresh`          | Touch pull at the top refetches the page; one circular spinner under the top bar ([card](components/pull-to-refresh.md))                                                 |

## components: top-level files

| Name                | Import path                    | Purpose                                                                                                                 |
| ------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `AddExpenseButton`  | `components/AddExpenseButton`  | Add expense: phone FAB; the page-header primary from `sm` ([card](components/button.md))                                |
| `AuthButtons`       | `components/AuthButtons`       | Sign-in actions: Google, or the in-app-browser way out ([card](components/sign-in-panel.md))                            |
| `CategoryCombobox`  | `components/CategoryCombobox`  | Category picker: a `Combobox` of categories and subcategories ([card](components/combobox.md))                          |
| `CurrencyCombobox`  | `components/CurrencyCombobox`  | Currency picker: a `Combobox` of codes with names ([card](components/combobox.md))                                      |
| `EmptyFeedNextStep` | `components/EmptyFeedNextStep` | The empty feed's next step by account state: Home card and Activity empty (DSH-032) ([card](components/empty-state.md)) |
| `Footer`            | `components/Footer`            | Public pages footer with logo and media links                                                                           |
| `GroupsCards`       | `components/GroupsCards`       | Group card list with debt FilterChips, search and settled toggle; `pane` variant for Home lg                            |
| `Header`            | `components/Header`            | Logo header of the pages without the app shell (signed out, join, not found)                                            |
| `LanguageSelector`  | `components/LanguageSelector`  | Language picker (compact or full)                                                                                       |
| `OfflineQRCode`     | `components/OfflineQRCode`     | QR code drawn locally on a canvas (works offline)                                                                       |
| `ViewModeSwitch`    | `components/ViewModeSwitch`    | Switch between group and solo mode                                                                                      |

## components: folders

| Name                                                                                                | Import path                                                                      | Purpose                                                                                                                      |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `BackendUnavailableGate`, `BackendUnavailablePage`                                                  | `components/backend-unavailable-page`                                            | Blocks the app with a full-screen notice while the backend is down                                                           |
| `DashboardOnboarding`                                                                               | `components/dashboard-onboarding`                                                | Home welcome: art, title, Get started 0 of 3, Create group pinned ([card](components/dashboard-onboarding.md))               |
| `DashboardSummary`                                                                                  | `components/dashboard-summary`                                                   | The total balance as a `BalanceSummaryCard` with per-currency details ([card](components/balance-summary-card.md))           |
| `EmptyStatePreset`                                                                                  | `components/empty-state-preset`                                                  | The named empty states (variant, scene or icon, keys; at most one action) ([card](components/empty-state.md))                |
| `GetStartedGuide`                                                                                   | `components/get-started-guide`                                                   | Get started stepper card, 3 steps and "N of 3" from groups, members, expenses ([card](components/get-started-guide.md))      |
| `HomeTopBar`                                                                                        | `components/home-top-bar`                                                        | The Home large TopBar: mode switch (admin), developer menu below `md`, Add expense from `sm` ([card](components/top-bar.md)) |
| `EarlySupporterHero`, `EarlySupporterTile`                                                          | `components/modals/early-supporter-promo-modal`                                  | The early supporter crown tile and hero of the promo and the Premium detail ([card](components/early-supporter.md))          |
| `GlobalErrorBoundary`                                                                               | `components/global-error-boundary`                                               | Top-level crash fallback (renders without the app CSS)                                                                       |
| `GroupCard`, `GroupNetRow`                                                                          | `components/group-card`                                                          | One group as a `Card` link with its net; `GroupNetRow`: the same net as a Home pane row                                      |
| `FriendPicker`                                                                                      | `components/friend-picker`                                                       | Friends to add to a group: avatar grid, search from 11, limit 50 ([card](components/friend-picker.md))                       |
| `GroupTypePicker`, `DefaultGroupCover`                                                              | `components/group-type-picker`                                                   | Group type chips (single select, icons) and the default cover of each type ([card](components/group-type-picker.md))         |
| `InstallAppCard`, `InstallAppRow`                                                                   | `components/install-app`                                                         | The install suggestion: Home card below `lg` and the Settings › App row; iOS steps sheet ([card](components/install-app.md)) |
| `InAppBrowserNotice`, `InAppBrowserActions`                                                         | `components/in-app-browser-notice/InAppBrowserNotice`, `.../InAppBrowserActions` | One-line in-app-browser notice and its way-out actions instead of Google ([card](components/in-app-browser-notice.md))       |
| `LandingNav`, `LandingMobileMenu`                                                                   | `components/header/LandingNav`, `components/header/LandingMobileMenu`            | Public header navigation, desktop and mobile                                                                                 |
| `GroupRow`, `MemberRow`, `FriendRow`, `ExpenseRow`, `SettlementRow`, `OwnDebtAmount`                | `components/list-rows`                                                           | Row recipes on `ListRow`; debt colours only for the viewer's own debts ([card](components/list-rows.md))                     |
| `InternalPageLayout`, `InternalPageColumns`, `InternalPageColumnsFromSm`, `SupportingPaneLayout`    | `components/internal-page-layout`                                                | Signed-in page shell (Sidebar, TabBar, their clearance); main + side columns; lg content + pane                              |
| `InviteSheet`                                                                                       | `components/invite`                                                              | The one invite sheet / 480 dialog: link + Copy, Share, QR in place, trust line ([card](components/invite-sheet.md))          |
| `InviteJoinConfirmation`                                                                            | `components/invite/InviteJoinConfirmation`                                       | Join a group or friend by invite; the group JoinScreen (#1289) has `GroupJoinCover` and the preview                          |
| `InviteOnboarding`                                                                                  | `components/invite-onboarding`                                                   | Friends first run on `OnboardingCard` `friends`: Invite friends opens the `InviteSheet`                                      |
| `EmptyScene`, `ErrorScene`                                                                          | `components/illustrations`                                                       | #763 Empty (3-cast) and Error (2-cast) scenes, svgr files on roles; `plain` picks the bar-less spot                          |
| `OnboardingCard`                                                                                    | `components/onboarding-card`                                                     | First-run card: art, eyebrow, title, body, tagline, note, pinned actions ([card](components/onboarding-card.md))             |
| `ModeLogotype`                                                                                      | `components/mode-logotype`                                                       | Logo lockup with the group/solo mode badge ([card](components/mode-logotype.md))                                             |
| `AppSidebar`, `AppTabBar`                                                                           | `components/nav-bars`                                                            | App navigation: the Sidebar from `md`, the TabBar with the FAB below `md` ([card](components/tab-bar.md))                    |
| `RefreshErrorRow`                                                                                   | `components/refresh-error-row`                                                   | A failed refresh with data shown: one line and a secondary sm Retry ([card](components/pull-to-refresh.md))                  |
| `OfflineBanner`                                                                                     | `components/offline-banner`                                                      | Inline offline warning `Banner` with Retry                                                                                   |
| `OfflineStatus`                                                                                     | `components/offline-status`                                                      | Compact offline status (warning role) above dialogs; no controls                                                             |
| `OnlineOnly`, `OnlineOnlyGroup`                                                                     | `components/online-only`                                                         | Disable an online-only button / group of controls offline, saying why                                                        |
| `OutboxBalanceCaption`                                                                              | `components/outbox-balance-caption`                                              | Caption that a balance excludes unsent operations                                                                            |
| `SignInPanel`                                                                                       | `components/sign-in-panel`                                                       | Sign-in content of the prompt and `/login`: scene, logo, value line, actions ([card](components/sign-in-panel.md))           |
| `ActivityFeedSkeleton`, `ActivityDateDividerSkeleton`, `FriendsPageSkeleton`, `GroupsCardsSkeleton` | `components/skeletons`                                                           | Loading placeholders of those screens ([card](components/skeletons.md))                                                      |
| `ActivityEventSkeleton`                                                                             | `components/skeletons/activity-event-skeleton`                                   | Loading placeholder of one activity event ([card](components/skeletons.md))                                                  |
| `UserProfileSummary`                                                                                | `components/user-profile-summary`                                                | Avatar, name and email of a user                                                                                             |

## components/modals

Import from `components/modals`. The overlays themselves are `basics/overlays`
([card](components/overlays.md)). Adapters: `BaseAlertDialog` (a `ConfirmSheet` with the older
props), `BaseModal` with `OverlayBody` and `OverlayFooter` (a `Dialog`; no caller since #1036 removed
`InviteQRModal`); `ModalRouter` (a multi-step `Sheet`). Ready modals:
`AuthModal`, `CreateUpdateGroupModal`, `EarlySupporterPromoModal`, `SettleUpModal`,
`UserAvatarModal`. `SignInEntry` (sign-in button that opens `AuthModal`) is imported from
`components/modals/auth-modal`. Ready confirmations: `KickGroupMemberAlertDialog`, `LeaveGroupAlertDialog`,
`RemoveFriendAlertDialog`, `RemoveGroupAlertDialog`, `RemoveLedgerEntryAlertDialog`.

## Not components, but reuse them

- `useSignOutConfirm` (`components/sign-out-confirm`): sign-out with a confirm dialog when unsent
  operations would be lost.
- `GroupNextStep` (`pages/group-page/components`, page-local): the one-member group's waiting
  state, the Get started guide at 1 of 3 and Share invite link (DSH-017, #1180,
  [card](components/group-next-step.md)); with `GroupInviteRail` (desktop Invite people card),
  `GroupFirstExpense` and `GroupFirstExpenseBar` (someone joined, 2 of 3) and `GroupDoneSheet`
  (You're all set).

Developer tools, not for product UI: `DevMenu` (shown to admins), `ThemeSwitcherDev` (`components/`).
