// The #763 sign-in scene ("Huddle cast, sign-in", 3-cast: Kit, Chip, Bo) on drifting bars:
// docs/design-system/illustrations.md. Inline so the `--cp-*` roles switch with the theme; one
// file for light and dark. Hero size 280 x 210 on `viewBox` 240 x 180. Decorative: the title and
// the value line carry the meaning. The pills of the ChipIn mark that the board left unfilled are
// dropped (they draw nothing).

const PILL_TOP = 'M41 19H75A9 9 0 0 1 75 37H41A9 9 0 0 1 41 19Z';
const PILL_MIDDLE = 'M25 41H53A9 9 0 0 1 53 59H25A9 9 0 0 1 25 41Z';
const PILL_BOTTOM = 'M41 63H75A9 9 0 0 1 75 81H41A9 9 0 0 1 41 63Z';
/** The lean of the ChipIn mark's pills. */
const PILL_LEAN = 'translate(8.4 0) skewX(-12)';

const LINE = 'var(--cp-accent-text)';
const FRIEND = 'var(--cp-surface-card)';

const KIT_BODY =
    'M38 164 C35 133.3 53 119.7 53 95.8 C53 69.5 89 69.5 89 95.8 C89 119.7 93 133.3 90 164';
const KIT_ARM = 'M52 126 Q38 106 46 84';
const BO_BODY =
    'M154 164 C151 123.9 159 106.1 159 74.9 C159 53 189 53 189 74.9 C189 106.1 201 123.9 198 164';
const BO_ARM = 'M190 124 Q204 104 194 82';
const CHIP_BODY =
    'M80 164 C77 133.5 92 120 92 96.2 C92 55.4 148 55.4 148 96.2 C148 120 163 133.5 160 164';

const SIGN_IN_SCENE_WIDTH = 280;
const SIGN_IN_SCENE_HEIGHT = 210;

interface Props {
    className?: string;
}

const SignInScene = ({ className }: Props) => (
    <svg
        className={className}
        viewBox="0 0 240 180"
        width={SIGN_IN_SCENE_WIDTH}
        height={SIGN_IN_SCENE_HEIGHT}
        aria-hidden="true"
        focusable="false"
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

        {/* Kit: short, leaning in from the left, ":3". */}
        <path d={`${KIT_BODY} Z`} fill={FRIEND} />
        <path
            d={KIT_BODY}
            fill="none"
            stroke={LINE}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <circle cx="68.9" cy="101.5" r="2.8" fill={LINE} />
        <circle cx="82.9" cy="101.5" r="2.8" fill={LINE} />
        <path
            d="M69.4 106.5 Q72.7 112 75.9 107.7 Q79.1 112 82.4 106.5"
            fill="none"
            stroke={LINE}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path d={KIT_ARM} fill="none" stroke={LINE} strokeWidth="11" strokeLinecap="round" />
        <path d={KIT_ARM} fill="none" stroke={FRIEND} strokeWidth="5" strokeLinecap="round" />

        {/* Bo: tall and thin on the right, open smile. */}
        <path d={`${BO_BODY} Z`} fill={FRIEND} />
        <path
            d={BO_BODY}
            fill="none"
            stroke={LINE}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <circle cx="166.3" cy="84.8" r="2.7" fill={LINE} />
        <circle cx="179.7" cy="84.8" r="2.7" fill={LINE} />
        <path
            d="M166.3 89.5 C166.3 98.6 179.7 98.6 179.7 89.5 Z"
            fill={LINE}
            stroke={LINE}
            strokeWidth="1.1"
            strokeLinejoin="round"
        />
        <path d={BO_ARM} fill="none" stroke={LINE} strokeWidth="11" strokeLinecap="round" />
        <path d={BO_ARM} fill="none" stroke={FRIEND} strokeWidth="5" strokeLinecap="round" />

        {/* Chip: the green lead in the middle, big laugh, shine on the right. */}
        <path d={`${CHIP_BODY} Z`} fill="var(--cp-brand-primary)" />
        <path
            d={CHIP_BODY}
            fill="none"
            stroke={LINE}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M151 112.7 Q153 126.5 151 138.4"
            fill="none"
            stroke="var(--cp-media-on)"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.75"
        />
        <g opacity="0.72">
            <circle cx="113" cy="97" r="2.8" fill="var(--cp-media-scrim)" />
            <circle cx="127" cy="97" r="2.8" fill="var(--cp-media-scrim)" />
            <path
                d="M112.5 102 C112.5 113 127.5 113 127.5 102 Z"
                fill="var(--cp-media-scrim)"
                stroke="var(--cp-media-scrim)"
                strokeWidth="1.2"
                strokeLinejoin="round"
            />
            <path
                d="M116.4 108.6 Q120 105.2 123.6 108.6 Q120 110.6 116.4 108.6 Z"
                fill="var(--cp-avatar-red-surface)"
            />
        </g>
        {/* The three cheer lines over Chip. */}
        <path
            d="M107.5 50 L102 41 M120 46 L120 37 M132.5 50 L138 41"
            fill="none"
            stroke={LINE}
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

export { SignInScene };
