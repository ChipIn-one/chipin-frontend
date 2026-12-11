# InviteSheet

`import { InviteSheet } from 'components/invite';` (named export). Group pages use the page-local
wrapper `GroupInviteSheet` (`pages/group-page/components`), which calls `useGroupInvite(group)`
and sets the title.

## Purpose

The one invite surface (#1036, KB DSH-025): every invite entry point, for a group or a friend,
opens it instead of sharing at once. It holds the invite link with Copy, Share and the QR code,
with the trust line "Share the link only with people you trust." Built on the DS
[Sheet](overlays.md) (`size="form"`): a bottom sheet below `sm`, a 480 Dialog from `sm`.

## When to use

- Group: the one-member group's Invite people (`GroupNextStep`), the only-member notice
  (DSH-019), the phone member row invite button, the `sm` header invite button, the `lg` group
  actions menu, the Settings › Invite people row and the Balances no-members line.
- Friend: the Friends first-run card (`InviteOnboarding`, owner option A of #1036), title
  "Invite a friend".
- Not yet: Friends › Add friend (`FriendsTopBar`), `DashboardOnboarding` and the Add expense
  no-friend state still share at once (outside #1036).

## Props

| Prop           | Type                      | Default  | Description                                                                        |
| -------------- | ------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `invite`       | `UseInviteResult`         | required | `useGroupInvite(group)` or `useFriendInvite(token)` (`hooks/pwaHooks`)             |
| `title`        | `string`                  | required | "Invite to {group}" or "Invite a friend"                                           |
| `open`         | `boolean`                 | required | Controlled open state                                                              |
| `onOpenChange` | `(open: boolean) => void` | required | Close, scrim, Escape, swipe and system Back                                        |
| `onSkip`       | `() => void`              | none     | #1180: the new group's sheet; Skip for now, Share invite link as the phone primary |

Source: [`components/invite/InviteSheet.tsx`](../../../apps/app/src/components/invite/InviteSheet.tsx)
and `InviteSheet.module.css`. The QR is `components/OfflineQRCode`.

## States

- Phone (below `sm`, `useIsMobile`, the signal the overlays use): the read-only link `Field`
  labelled "Invite link" with an sm secondary Copy inside its box (#1289, o1180 board d), then one
  grouped `List` on the page surface. Share (chevron): the system share sheet
  (`navigator.share`), else Copy; not in the new group's sheet, whose bar has it. Show QR code
  (`aria-expanded`, down chevron) expands the QR in place inside the same list, with "Scan with a
  phone camera to join" (friend: "… to add me"); the row then reads Hide QR code and the chevron
  turns up. Under the list the trust line with a shield (caption, secondary). Closing collapses
  the QR.
- From `sm` (480 Dialog, no footer): the read-only link `Field` labelled "Invite link" with Copy as
  the one primary beside it and the trust line with a shield as its hint; one row "Share via email" (a `mailto:`
  with the share title as the subject and the share text plus the link as the body); then the QR
  inline under the label "QR code" with its caption.
- Copied: after a copy Copy reads Copied with a check for 2 s (`isCopied` of the hook) and the hook
  shows one toast ("Group invite link copied" / "Friend invite link copied"). A failed copy shows
  the hook's error toast with Copy link.
- No expiry line: group invite links do not expire, so the trust line has no date (#1289 Q2).

## Accessibility and i18n

- The sheet's title names the dialog. Nothing takes the focus on open (AGENTS.md 22): the
  overlay leaves it on Close; the read-only field is never focused by itself.
- Copied is announced once by a polite status line inside the sheet (`role="status"`, visually
  hidden); after a failed copy the same line reads the copy error toast's text (`copyError`). The toast region is outside the modal, which Radix hides from assistive technology
  while the sheet is open, so the toast is the visual confirmation only.
- The QR is `role="img"` named "QR code for the invite link"; its caption is text.
- Touch targets: rows 48 (`--cp-row-height`), Copy sm 36 in a 44 hit area, Close 44, the dialog
  Copy 48.
- Keys: `group:inviteSheet.*` (`title`, `linkLabel`, `copy`, `copied`, `share`, `showQr`,
  `hideQr`, `qrLabel`, `qrAria`, `qrCaption`, `trust`, `email`), `friends:invite.sheetTitle`,
  `friends:invite.qrCaption`, `common:buttons.invitePeople` (the Settings row).

## Platform mapping

| Part                    | Material 3                                        | iOS HIG                  | Flutter                |
| ----------------------- | ------------------------------------------------- | ------------------------ | ---------------------- |
| InviteSheet (phone)     | Modal bottom sheet                                | Sheet, medium detent     | `showModalBottomSheet` |
| Invite Dialog (from sm) | Basic dialog                                      | Form sheet               | `showDialog`           |
| Share                   | Android Sharesheet (`navigator.share` in the PWA) | UIActivityViewController | `share_plus`           |
| Copy feedback           | Snackbar                                          | Custom toast             | `SnackBar`             |

## Example

```tsx
const [isInviteOpen, setIsInviteOpen] = useState(false);
const invite = useFriendInvite(inviteToken);

<Button variant="primary" onClick={() => setIsInviteOpen(true)}>
    {t('group:page.expenses.inviteAction')}
</Button>
<InviteSheet
    invite={invite}
    title={t('friends:invite.sheetTitle')}
    open={isInviteOpen}
    onOpenChange={setIsInviteOpen}
/>
```
