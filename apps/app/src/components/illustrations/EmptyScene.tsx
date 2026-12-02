// The #763 "Huddle cast, empty" scene (3-cast: Kit, Bo and Chip holding an empty
// receipt), drawn in
// #1059: `illus-cast-empty.svg` (on drifting bars) and `illus-cast-empty-spot.svg` (plain) in `@chipin/tokens`, rendered
// inline (svgr) so the `--cp-*` roles switch with the theme. `viewBox` 240 x 180: hero 280 x 210, spot 120 x 90.
// Decorative (`aria-hidden`): the title and the line of the empty state carry the meaning.
import EmptyArt from '@chipin/tokens/assets/illustrations/illus-cast-empty.svg?react';
import EmptySpotArt from '@chipin/tokens/assets/illustrations/illus-cast-empty-spot.svg?react';

interface Props {
    /** No drifting bars: spots under 160 px wide (illustrations.md §Backgrounds). */
    plain?: boolean;
    className?: string;
}

const EmptyScene = ({ plain = false, className }: Props) => {
    const Art = plain ? EmptySpotArt : EmptyArt;

    return (
        <Art
            className={className}
            aria-hidden="true"
            focusable="false"
            data-testid="empty-scene"
            data-scene-variant={plain ? 'spot' : 'hero'}
        />
    );
};

export { EmptyScene };
