# Modal Router — frontend architecture

Issue: ChipIn-one/chipin-frontend#314. Integration target: `dev`.

## Ownership

- The DS `Sheet` (`basics/overlays`, #1010; a Dialog from `sm`) owns one Radix Dialog.Root, the scrim, close and the optional Back control immediately before the title. `ModalRouter` renders it with `ownBody`: each step lays out its own `OverlayScroll` body and, when it has an action, a `StickyActionBar`.
- `ModalRouter` provides a typed, local route registry and `push`, `replace`, `back`, `close` navigation. It is not an app-global Zustand store and is independent of React Router URLs.
- Every step renders **content** within the one stable Sheet. A step never returns a second overlay or Dialog.Root.
- Feature components own domain selection and form drafts; the router only owns step identity and navigation history.

## Lifecycle and accessibility

- Back appears only if history is non-empty, and returns to the previous step without closing the dialog.
- Close, X, outside interaction (where permitted), Escape, and parent-driven controlled `isOpened=false` transitions close the complete flow and reset history.
- The active route supplies a translated title and accessible description; after a route change, focus moves synchronously to the new title before paint.
- No CSS hiding tricks, timers, multiple overlapping Dialog.Root instances, custom global z-index scales or global scroll-lock state.
- A single-step overlay uses `Sheet`, `FullScreenTask` or `Dialog` directly. Standalone Friend Settle Up is a `Sheet` (`ownBody`) wrapping SettlementFormContent.

## First adoption: group settlements

- Route `choose` renders the debt selection; `payment` renders the selected settlement form.
- Selecting a debt navigates forward without closing the Dialog.Root. Back returns to `choose` and leaves the dialog open.
- On successful settlement, the whole flow closes. API errors retain the payment step and its editable state, with a toast.
- If a debt disappears before submission, the payment form becomes unavailable; the stale debt cannot be submitted. The selected snapshot is kept temporarily only during an already-started settlement request to prevent a transient blank form as balances refresh. A new opening resets selection.
- URL-backed modal routing and browser history are intentionally **out of scope** for this PR. Follow-up: #412.

## Validation gate

- Run co-located ModalRouter tests, SettleUpModal group and friend tests, the `basics/overlays` tests (`npm run test:task`), then `npm run verify`; CI runs `npm run verify:full`.
- Visually verify DOM node identity, focus, Escape, overlay, scroll lock and mobile `100dvh` behavior in a real browser before merge.
- Domain contracts such as `SET-003` remain unchanged; this is a frontend navigation and presentation refactor.
