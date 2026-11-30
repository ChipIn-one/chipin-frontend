import type { DialogSize } from './overlayBehavior';
import { type OverlayBaseProps, OverlayShell } from './OverlayShell';

interface FullScreenTaskProps extends OverlayBaseProps {
    /** The Dialog width from `sm`: form-lg 560 (default), form 480. */
    size?: DialogSize;
}

/**
 * A form task (Comp-Overlays: FullScreenTask): full screen below `sm` on the page surface, close X
 * left (44 x 44), title-2 left, a scrolling body and the `StickyActionBar` as `footer`; pushes in
 * from the right. From `sm` it is a Dialog of `size` (560). `dirty` asks to discard on close.
 */
const FullScreenTask = ({ size = 'form-lg', ...props }: FullScreenTaskProps) => (
    <OverlayShell kind="task" size={size} {...props} />
);

export { FullScreenTask, type FullScreenTaskProps };
