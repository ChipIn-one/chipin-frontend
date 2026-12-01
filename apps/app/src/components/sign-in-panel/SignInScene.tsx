// The #763 sign-in scene ("Huddle cast, sign-in", 3-cast: Kit, Chip, Bo) on drifting bars:
// docs/design-system/illustrations.md. The drawing is `illus-cast-welcome.svg` in
// `@chipin/tokens`, rendered inline (svgr) so its `--cp-*` roles switch with the theme; one file
// for light and dark. Hero size 280 x 210 on `viewBox` 240 x 180. Decorative (the file is
// `aria-hidden`): the title and the value line carry the meaning.
import WelcomeArt from '@chipin/tokens/assets/illustrations/illus-cast-welcome.svg?react';

const SIGN_IN_SCENE_WIDTH = 280;
const SIGN_IN_SCENE_HEIGHT = 210;

interface Props {
    className?: string;
}

const SignInScene = ({ className }: Props) => (
    <WelcomeArt
        className={className}
        width={SIGN_IN_SCENE_WIDTH}
        height={SIGN_IN_SCENE_HEIGHT}
        aria-hidden="true"
        focusable="false"
    />
);

export { SignInScene };
