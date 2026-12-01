// The #763 empty-group scene ("Huddle cast, empty group": Chip waves at the dashed place for the
// first friend) on drifting bars: docs/design-system/illustrations.md, board 3 a of #1069. Inline
// so the `--cp-*` roles switch with the theme; one file for light and dark. Hero size 280 x 210 on
// `viewBox` 240 x 180. Decorative: the title and the reason carry the meaning. The pills of the
// ChipIn mark that the board left unfilled are dropped (they draw nothing).

const PILL_TOP = 'M41 19H75A9 9 0 0 1 75 37H41A9 9 0 0 1 41 19Z';
const PILL_MIDDLE = 'M25 41H53A9 9 0 0 1 53 59H25A9 9 0 0 1 25 41Z';
const PILL_BOTTOM = 'M41 63H75A9 9 0 0 1 75 81H41A9 9 0 0 1 41 63Z';
/** The lean of the ChipIn mark's pills. */
const PILL_LEAN = 'translate(8.4 0) skewX(-12)';

const LINE = 'var(--cp-accent-text)';
const CHIP = 'var(--cp-brand-primary)';
const PLACEHOLDER = 'var(--cp-border-control)';

const PLACE_BODY =
    'M132 164 C129 130.6 140 115.8 140 89.8 C140 63.5 176 63.5 176 89.8 C176 115.8 187 130.6 184 164';
const CHIP_BODY =
    'M60 164 C57 131.1 72 116.5 72 91 C72 50.1 128 50.1 128 91 C128 116.5 143 131.1 140 164';
const CHIP_WAVING_ARM = 'M82 106 Q68 92 74 70';
const CHIP_POINTING_ARM = 'M120 110 Q134 108 140 102';

const EMPTY_GROUP_SCENE_WIDTH = 280;
const EMPTY_GROUP_SCENE_HEIGHT = 210;

interface Props {
    className?: string;
}

const EmptyGroupScene = ({ className }: Props) => (
    <svg
        className={className}
        viewBox="0 0 240 180"
        width={EMPTY_GROUP_SCENE_WIDTH}
        height={EMPTY_GROUP_SCENE_HEIGHT}
        aria-hidden="true"
        focusable="false"
        data-testid="empty-group-scene"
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

        {/* The dashed place of the first friend, with a plus. */}
        <path
            d={PLACE_BODY}
            fill="none"
            stroke={PLACEHOLDER}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="6 7"
        />
        <path
            d="M158 108 v16 M150 116 h16"
            fill="none"
            stroke={PLACEHOLDER}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />

        {/* Chip: the green lead, big laugh, waving and pointing at the place. */}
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
            d="M131 110 Q133 124.5 131 137"
            fill="none"
            stroke="var(--cp-media-on)"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.75"
        />
        <g opacity="0.72">
            <circle cx="93" cy="93.4" r="2.8" fill="var(--cp-media-scrim)" />
            <circle cx="107" cy="93.4" r="2.8" fill="var(--cp-media-scrim)" />
            <path
                d="M92.5 98.4 C92.5 109.4 107.5 109.4 107.5 98.4 Z"
                fill="var(--cp-media-scrim)"
                stroke="var(--cp-media-scrim)"
                strokeWidth="1.2"
                strokeLinejoin="round"
            />
            <path
                d="M96.4 105 Q100 101.6 103.6 105 Q100 107 96.4 105 Z"
                fill="var(--cp-avatar-red-surface)"
            />
        </g>
        <path
            d={CHIP_WAVING_ARM}
            fill="none"
            stroke={LINE}
            strokeWidth="11"
            strokeLinecap="round"
        />
        <path d={CHIP_WAVING_ARM} fill="none" stroke={CHIP} strokeWidth="5" strokeLinecap="round" />
        <path
            d={CHIP_POINTING_ARM}
            fill="none"
            stroke={LINE}
            strokeWidth="11"
            strokeLinecap="round"
        />
        <path
            d={CHIP_POINTING_ARM}
            fill="none"
            stroke={CHIP}
            strokeWidth="5"
            strokeLinecap="round"
        />
        {/* The two wave lines beside the raised hand. */}
        <path
            d="M68 58 l-7 -5 M67 68 l-9 1"
            fill="none"
            stroke={LINE}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

export { EmptyGroupScene };
