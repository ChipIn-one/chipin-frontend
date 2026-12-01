// The #763 empty-dashboard scene ("Huddle cast, empty dashboard", 3-cast: Kit, Bo and Chip with a
// phone) on drifting bars: docs/design-system/illustrations.md, board 2 a of #1069. Inline so the
// `--cp-*` roles switch with the theme; one file for light and dark. Hero size 280 x 210 on
// `viewBox` 240 x 180. Decorative: the title and the description carry the meaning. The pills of
// the ChipIn mark that the board left unfilled are dropped (they draw nothing).

const PILL_TOP = 'M41 19H75A9 9 0 0 1 75 37H41A9 9 0 0 1 41 19Z';
const PILL_MIDDLE = 'M25 41H53A9 9 0 0 1 53 59H25A9 9 0 0 1 25 41Z';
const PILL_BOTTOM = 'M41 63H75A9 9 0 0 1 75 81H41A9 9 0 0 1 41 63Z';
/** The lean of the ChipIn mark's pills. */
const PILL_LEAN = 'translate(8.4 0) skewX(-12)';

const LINE = 'var(--cp-accent-text)';
const FRIEND = 'var(--cp-surface-card)';
const CHIP = 'var(--cp-brand-primary)';

const KIT_BODY =
    'M40 164 C37 133.3 55 119.7 55 95.8 C55 69.5 91 69.5 91 95.8 C91 119.7 95 133.3 92 164';
const BO_BODY =
    'M152 164 C149 121.9 157 103.2 157 70.5 C157 48.6 187 48.6 187 70.5 C187 103.2 199 121.9 196 164';
const CHIP_BODY =
    'M80 164 C77 131.1 92 116.5 92 91 C92 50.1 148 50.1 148 91 C148 116.5 163 131.1 160 164';
const CHIP_RIGHT_ARM = 'M138 116 Q140 130 128 128';
const CHIP_LEFT_ARM = 'M82 126 Q96 116 106 124';

const EMPTY_DASHBOARD_SCENE_WIDTH = 280;
const EMPTY_DASHBOARD_SCENE_HEIGHT = 210;

interface Props {
    className?: string;
}

const EmptyDashboardScene = ({ className }: Props) => (
    <svg
        className={className}
        viewBox="0 0 240 180"
        width={EMPTY_DASHBOARD_SCENE_WIDTH}
        height={EMPTY_DASHBOARD_SCENE_HEIGHT}
        aria-hidden="true"
        focusable="false"
        data-testid="empty-dashboard-scene"
    >
        {/* Background: three drifting pills of the mark, one of them pale gold. */}
        <g transform="translate(-50 10) scale(1.6)">
            <path transform={PILL_LEAN} d={PILL_TOP} fill="var(--cp-accent-surface)" />
        </g>
        <g transform="translate(150 -30) scale(1.5)">
            <path transform={PILL_LEAN} d={PILL_MIDDLE} fill="var(--cp-avatar-amber-surface)" />
        </g>
        <g transform="translate(-40 -80) scale(1.3)">
            <path transform={PILL_LEAN} d={PILL_BOTTOM} fill="var(--cp-accent-surface)" />
        </g>

        {/* Kit: short, on the left, ":3". */}
        <path d={`${KIT_BODY} Z`} fill={FRIEND} />
        <path
            d={KIT_BODY}
            fill="none"
            stroke={LINE}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <circle cx="70.9" cy="101.5" r="2.8" fill={LINE} />
        <circle cx="84.9" cy="101.5" r="2.8" fill={LINE} />
        <path
            d="M71.4 106.5 Q74.7 112 77.9 107.7 Q81.1 112 84.4 106.5"
            fill="none"
            stroke={LINE}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
        />

        {/* Bo: tall and thin on the right, open smile, arm down. */}
        <path d={`${BO_BODY} Z`} fill={FRIEND} />
        <path
            d={BO_BODY}
            fill="none"
            stroke={LINE}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <circle cx="164.3" cy="81.5" r="2.7" fill={LINE} />
        <circle cx="177.7" cy="81.5" r="2.7" fill={LINE} />
        <path
            d="M164.3 86.2 C164.3 95.3 177.7 95.3 177.7 86.2 Z"
            fill={LINE}
            stroke={LINE}
            strokeWidth="1.1"
            strokeLinejoin="round"
        />
        <path
            d="M186 126 Q182 146 192 154"
            fill="none"
            stroke={LINE}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />

        {/* Chip: the green lead in the middle, big laugh, holding a phone. */}
        <path d={`${CHIP_BODY} Z`} fill={CHIP} />
        <path
            d={CHIP_BODY}
            fill="none"
            stroke={LINE}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M151 110 Q153 124.5 151 137"
            fill="none"
            stroke="var(--cp-media-on)"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.75"
        />
        <g opacity="0.72">
            <circle cx="113" cy="93.4" r="2.8" fill="var(--cp-media-scrim)" />
            <circle cx="127" cy="93.4" r="2.8" fill="var(--cp-media-scrim)" />
            <path
                d="M112.5 98.4 C112.5 109.4 127.5 109.4 127.5 98.4 Z"
                fill="var(--cp-media-scrim)"
                stroke="var(--cp-media-scrim)"
                strokeWidth="1.2"
                strokeLinejoin="round"
            />
            <path
                d="M116.4 105 Q120 101.6 123.6 105 Q120 107 116.4 105 Z"
                fill="var(--cp-avatar-red-surface)"
            />
        </g>
        {/* The phone in Chip's hands. */}
        <rect
            x="110"
            y="104"
            width="16"
            height="26"
            rx="3.5"
            fill={FRIEND}
            stroke={LINE}
            strokeWidth="2.6"
        />
        <circle cx="114.5" cy="108.5" r="1.6" fill="none" stroke={LINE} strokeWidth="1.4" />
        <path d={CHIP_RIGHT_ARM} fill="none" stroke={LINE} strokeWidth="11" strokeLinecap="round" />
        <path d={CHIP_RIGHT_ARM} fill="none" stroke={CHIP} strokeWidth="5" strokeLinecap="round" />
        <path d={CHIP_LEFT_ARM} fill="none" stroke={LINE} strokeWidth="11" strokeLinecap="round" />
        <path d={CHIP_LEFT_ARM} fill="none" stroke={FRIEND} strokeWidth="5" strokeLinecap="round" />

        {/* The three cheer lines over Chip and the two beside Kit. */}
        <path
            d="M107.5 48 L102 39 M120 44 L120 35 M132.5 48 L138 39"
            fill="none"
            stroke={LINE}
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M44 92 l-7 -5 M43 102 l-9 1"
            fill="none"
            stroke={LINE}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

export { EmptyDashboardScene };
