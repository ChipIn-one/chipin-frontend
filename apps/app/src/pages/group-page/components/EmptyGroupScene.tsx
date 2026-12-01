// The #763 empty-group scene ("Huddle cast, empty group": Chip waves at the dashed place for the
// first friend) on drifting bars: docs/design-system/illustrations.md, board 3 a of #1069. The
// drawing is `illus-cast-invite.svg` in `@chipin/tokens`, rendered inline (svgr) so its `--cp-*`
// roles switch with the theme; one file for light and dark. Hero size 280 x 210 on `viewBox`
// 240 x 180. Decorative (the file is `aria-hidden`): the title and the reason carry the meaning.
import InviteArt from '@chipin/tokens/assets/illustrations/illus-cast-invite.svg?react';

const EMPTY_GROUP_SCENE_WIDTH = 280;
const EMPTY_GROUP_SCENE_HEIGHT = 210;

interface Props {
    className?: string;
}

const EmptyGroupScene = ({ className }: Props) => (
    <InviteArt
        className={className}
        width={EMPTY_GROUP_SCENE_WIDTH}
        height={EMPTY_GROUP_SCENE_HEIGHT}
        aria-hidden="true"
        focusable="false"
        data-testid="empty-group-scene"
    />
);

export { EmptyGroupScene };
