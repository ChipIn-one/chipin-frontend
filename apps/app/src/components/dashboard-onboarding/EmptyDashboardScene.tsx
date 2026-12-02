// The #763 empty-dashboard scene ("Huddle cast, empty dashboard", 3-cast: Kit, Bo and Chip with a
// phone) on drifting bars: docs/design-system/illustrations.md, board 2 a of #1069. The drawing is
// `illus-cast-dashboard.svg` in `@chipin/tokens`, rendered inline (svgr) so its `--cp-*` roles
// switch with the theme; one file for light and dark. Hero size 280 x 210 on `viewBox` 240 x 180.
// Decorative (the file is `aria-hidden`): the title and the description carry the meaning.
import DashboardArt from '@chipin/tokens/assets/illustrations/illus-cast-dashboard.svg?react';

const EMPTY_DASHBOARD_SCENE_WIDTH = 280;
const EMPTY_DASHBOARD_SCENE_HEIGHT = 210;

interface Props {
    className?: string;
}

const EmptyDashboardScene = ({ className }: Props) => (
    <DashboardArt
        className={className}
        width={EMPTY_DASHBOARD_SCENE_WIDTH}
        height={EMPTY_DASHBOARD_SCENE_HEIGHT}
        aria-hidden="true"
        focusable="false"
        data-testid="empty-dashboard-scene"
    />
);

export { EmptyDashboardScene };
