import type { DialogSize } from './overlayBehavior';
import { type OverlayBaseProps, OverlayShell } from './OverlayShell';

interface SheetProps extends OverlayBaseProps {
    /** The Dialog width from `sm`: form 480 (default), form-lg 560, confirm 400. */
    size?: DialogSize;
}

/**
 * A bottom sheet below `sm` (Comp-Overlays: Sheet): grabber 36 x 4, top radius 18, content height
 * up to 90 % of the viewport, header 56 with a centred title-3 and close right; slides up. Swipe
 * down on the grabber or header, a scrim tap, Escape or close dismiss it (`dirty` asks to discard
 * first). From `sm` it is a Dialog of `size`.
 */
const Sheet = ({ size = 'form', ...props }: SheetProps) => (
    <OverlayShell kind="sheet" size={size} {...props} />
);

export { Sheet, type SheetProps };
