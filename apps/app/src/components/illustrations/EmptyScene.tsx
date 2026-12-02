import { SceneBars } from './SceneBars';

// The #763 "Huddle cast, empty" scene (3-cast: Kit, Bo and Chip holding an empty receipt), ported
// from the #1016 Art board (e1016-Art, scene "empty"), not redrawn (#1059 redraws the mascots).
// Inline so the `--cp-*` roles switch with the theme. `viewBox` 240 x 180: hero 280 x 210, spot
// 120 x 90 (plain). Decorative: the title and the line of the empty state carry the meaning.

const LINE = 'var(--cp-accent-text)';
const FRIEND = 'var(--cp-surface-card)';
const CHIP = 'var(--cp-brand-primary)';
const FACE = 'var(--cp-media-scrim)';

const KIT_BODY =
    'M38 164 C35 134.2 53 121 53 97.8 C53 71.5 89 71.5 89 97.8 C89 121 93 134.2 90 164';
const BO_BODY =
    'M156 164 C153 122.9 161 104.7 161 72.7 C161 50.8 191 50.8 191 72.7 C191 104.7 203 122.9 200 164';
const CHIP_BODY =
    'M80 164 C77 132.7 92 118.8 92 94.5 C92 53.6 148 53.6 148 94.5 C148 118.8 163 132.7 160 164';
const RECEIPT =
    'M102 98 H138 V142 l-3 3 l-3 -3 l-3 3 l-3 -3 l-3 3 l-3 -3 l-3 3 l-3 -3 l-3 3 l-3 -3 l-3 3 l-3 -3 Z';
const CHIP_LEFT_ARM = 'M100 128 Q96 118 104 112';
const CHIP_RIGHT_ARM = 'M140 128 Q144 118 136 112';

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

const EmptyScene = ({ plain = false, className }: Props) => (
    <svg
        className={className}
        viewBox="0 0 240 180"
        aria-hidden="true"
        focusable="false"
        data-testid="empty-scene"
    >
        {plain ? null : <SceneBars />}

        {/* Kit: short, on the left, ":3". */}
        <path d={`${KIT_BODY} Z`} fill={FRIEND} />
        <path d={KIT_BODY} {...OUTLINE} />
        <circle cx="71.9" cy="102.9" r="2.8" fill={LINE} />
        <circle cx="85.9" cy="102.9" r="2.8" fill={LINE} />
        <path
            d="M69.4 107.9 Q72.7 113.4 75.9 109.1 Q79.1 113.4 82.4 107.9"
            {...OUTLINE}
            strokeWidth="2.4"
        />

        {/* Bo: tall and thin on the right, a small "o". */}
        <path d={`${BO_BODY} Z`} fill={FRIEND} />
        <path d={BO_BODY} {...OUTLINE} />
        <circle cx="166.3" cy="83.1" r="2.7" fill={LINE} />
        <circle cx="179.7" cy="83.1" r="2.7" fill={LINE} />
        <ellipse cx="175" cy="90.7" rx="2.8" ry="3.4" fill={LINE} />

        {/* Chip: the green lead in the middle, calm, holding the empty receipt. */}
        <path d={`${CHIP_BODY} Z`} fill={CHIP} />
        <path d={CHIP_BODY} {...OUTLINE} />
        <path
            d="M151 111.8 Q153 125.9 151 137.9"
            fill="none"
            stroke="var(--cp-media-on)"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.75"
        />
        <g opacity="0.72">
            <circle cx="113" cy="95.8" r="2.8" fill={FACE} />
            <circle cx="127" cy="95.8" r="2.8" fill={FACE} />
            <path
                d="M113 100.8 C113 110.3 127 110.3 127 100.8 Z"
                fill={FACE}
                stroke={FACE}
                strokeWidth="1.2"
                strokeLinejoin="round"
            />
        </g>
        <path d={RECEIPT} fill={FRIEND} stroke={LINE} strokeWidth="2.6" strokeLinejoin="round" />
        <path
            d="M110 112 H130 M110 122 H124"
            fill="none"
            stroke="var(--cp-accent-border)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="2 5"
        />
        <path d={CHIP_LEFT_ARM} fill="none" stroke={LINE} strokeWidth="11" strokeLinecap="round" />
        <path d={CHIP_LEFT_ARM} fill="none" stroke={CHIP} strokeWidth="5" strokeLinecap="round" />
        <path d={CHIP_RIGHT_ARM} fill="none" stroke={LINE} strokeWidth="11" strokeLinecap="round" />
        <path d={CHIP_RIGHT_ARM} fill="none" stroke={CHIP} strokeWidth="5" strokeLinecap="round" />

        {/* The three dots of "nothing yet" over Chip. */}
        <circle cx="108" cy="40" r="3.2" fill={LINE} />
        <circle cx="120" cy="40" r="3.2" fill={LINE} />
        <circle cx="132" cy="40" r="3.2" fill={LINE} />
    </svg>
);

export { EmptyScene };
