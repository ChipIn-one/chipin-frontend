import { SceneBars } from './SceneBars';

// The #763 error scene (2-cast "duo": Chip worried over an unplugged cable, Kit beside him),
// ported from the #1016 Art board (e1016-Art, scene "error"), not redrawn (#1059 redraws the
// mascots). Inline so the `--cp-*` roles switch with the theme. `viewBox` 240 x 180: spots are
// 120 x 90 and plain. Decorative: the title and the line of the empty state carry the meaning.

const LINE = 'var(--cp-accent-text)';
const FRIEND = 'var(--cp-surface-card)';
const CHIP = 'var(--cp-brand-primary)';
const FACE = 'var(--cp-media-scrim)';

const KIT_BODY =
    'M144 164 C141 132.4 145 118.4 145 93.8 C145 67.5 181 67.5 181 93.8 C181 118.4 199 132.4 196 164';
const CHIP_BODY =
    'M58 164 C55 133.5 70 120 70 96.2 C70 55.4 126 55.4 126 96.2 C126 120 141 133.5 138 164';
const KIT_ARM = 'M156 116 Q142 100 126 100';
const CHIP_ARM = 'M80 132 Q76 132 76 124';

const OUTLINE = {
    fill: 'none',
    stroke: LINE,
    strokeWidth: 3,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
} as const;

interface Props {
    /** No drifting bars: spots under 160 px wide (illustrations.md §Backgrounds). */
    plain?: boolean;
    className?: string;
}

const ErrorScene = ({ plain = false, className }: Props) => (
    <svg
        className={className}
        viewBox="0 0 240 180"
        aria-hidden="true"
        focusable="false"
        data-testid="error-scene"
    >
        {plain ? null : <SceneBars />}

        {/* Kit: on the right, reaching over to help. */}
        <path d={`${KIT_BODY} Z`} fill={FRIEND} />
        <path d={KIT_BODY} {...OUTLINE} />
        <circle cx="151.1" cy="100.1" r="2.8" fill={LINE} />
        <circle cx="165.1" cy="100.1" r="2.8" fill={LINE} />
        <path
            d="M151.6 105.1 Q154.9 110.6 158.1 106.3 Q161.3 110.6 164.6 105.1"
            {...OUTLINE}
            strokeWidth="2.4"
        />

        {/* Chip: worried, holding the unplugged cable. */}
        <path d={`${CHIP_BODY} Z`} fill={CHIP} />
        <path d={CHIP_BODY} {...OUTLINE} />
        <path
            d="M129 112.7 Q131 126.5 129 138.4"
            fill="none"
            stroke="var(--cp-media-on)"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.75"
        />
        <g opacity="0.72">
            <circle cx="91" cy="97" r="2.8" fill={FACE} />
            <circle cx="105" cy="97" r="2.8" fill={FACE} />
            <path
                d="M88 91.5 L93.5 89.5 M108 91.5 L102.5 89.5"
                fill="none"
                stroke={FACE}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <path
                d="M92 105 q2 -2.5 4 0 t4 0 t4 0"
                fill="none"
                stroke={FACE}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </g>
        <path d={KIT_ARM} fill="none" stroke={LINE} strokeWidth="11" strokeLinecap="round" />
        <path d={KIT_ARM} fill="none" stroke={FRIEND} strokeWidth="5" strokeLinecap="round" />

        {/* The cable, its plug and the socket it came out of. */}
        <path d="M24 150 Q40 128 58 132" {...OUTLINE} />
        <rect
            x="56"
            y="126"
            width="12"
            height="12"
            rx="3"
            fill={FRIEND}
            stroke={LINE}
            strokeWidth="2.6"
        />
        <path d="M68 129 h5 M68 135 h5" {...OUTLINE} strokeWidth="2.4" />
        <rect
            x="80"
            y="122"
            width="12"
            height="16"
            rx="3"
            fill={FRIEND}
            stroke={LINE}
            strokeWidth="2.6"
        />
        <path d={CHIP_ARM} fill="none" stroke={LINE} strokeWidth="11" strokeLinecap="round" />
        <path d={CHIP_ARM} fill="none" stroke={CHIP} strokeWidth="5" strokeLinecap="round" />
        <path d="M72 112 l-4 -6 M80 108 v-7 M88 112 l4 -6" {...OUTLINE} strokeWidth="2.6" />
    </svg>
);

export { ErrorScene };
