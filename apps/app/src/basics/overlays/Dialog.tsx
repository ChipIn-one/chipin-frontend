import type { DialogSize } from './overlayBehavior';
import { type OverlayBaseProps, OverlayShell } from './OverlayShell';

interface DialogProps extends OverlayBaseProps {
    /** form-lg 560 (Create group, Add expense), form 480 (default, other forms), confirm 400. */
    size?: DialogSize;
}

/**
 * A centred dialog (Comp-Overlays: Dialog): title-2 left, close X right (no Cancel beside it),
 * radius 18, elevation 3 over the scrim; fades and scales in. The footer (a `StickyActionBar`) is
 * a right-aligned bar. For a confirm use `ConfirmSheet`, which is the 400 confirm Dialog from `sm`.
 */
const Dialog = ({ size = 'form', ...props }: DialogProps) => (
    <OverlayShell kind="dialog" size={size} {...props} />
);

export { Dialog, type DialogProps };
