// The #763 error scene (2-cast "duo": Chip worried over an unplugged cable, Kit
// beside him), drawn in
// #1059: `illus-duo-error.svg` (on drifting bars) and `illus-duo-error-spot.svg` (plain) in `@chipin/tokens`, rendered
// inline (svgr) so the `--cp-*` roles switch with the theme. `viewBox` 240 x 180: spots are 120 x 90 and plain.
// Decorative (`aria-hidden`): the title and the line of the empty state carry the meaning.
import ErrorArt from '@chipin/tokens/assets/illustrations/illus-duo-error.svg?react';
import ErrorSpotArt from '@chipin/tokens/assets/illustrations/illus-duo-error-spot.svg?react';

interface Props {
    /** No drifting bars: spots under 160 px wide (illustrations.md §Backgrounds). */
    plain?: boolean;
    className?: string;
}

const ErrorScene = ({ plain = false, className }: Props) => {
    const Art = plain ? ErrorSpotArt : ErrorArt;

    return (
        <Art
            className={className}
            aria-hidden="true"
            focusable="false"
            data-testid="error-scene"
            data-scene-variant={plain ? 'spot' : 'hero'}
        />
    );
};

export { ErrorScene };
