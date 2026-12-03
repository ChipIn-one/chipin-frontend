// The #763 success scene ("Huddle cast, success"): docs/design-system/illustrations.md. The drawing
// is `illus-cast-success.svg` in `@chipin/tokens`, rendered inline (svgr) so its `--cp-*` roles
// switch with the theme. Decorative (`aria-hidden`): the title next to it carries the meaning.
import SuccessArt from '@chipin/tokens/assets/illustrations/illus-cast-success.svg?react';

/** #1180 board g: the Done sheet's art at 200 x 150. */
const SUCCESS_SCENE_WIDTH = 200;
const SUCCESS_SCENE_HEIGHT = 150;

interface Props {
    className?: string;
}

const SuccessScene = ({ className }: Props) => (
    <SuccessArt
        className={className}
        width={SUCCESS_SCENE_WIDTH}
        height={SUCCESS_SCENE_HEIGHT}
        aria-hidden="true"
        focusable="false"
        data-testid="success-scene"
    />
);

export { SuccessScene };
