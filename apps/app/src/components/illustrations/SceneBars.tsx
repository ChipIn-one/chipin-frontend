// The drifting bars behind a #763 scene: three pills of the ChipIn mark scattered off the edges,
// one of them pale gold (docs/design-system/illustrations.md §Backgrounds). Spots under 160 px
// wide are plain and render no bars. Drawn in the scene's `viewBox` 240 x 180.

const PILL_TOP = 'M41 19H75A9 9 0 0 1 75 37H41A9 9 0 0 1 41 19Z';
const PILL_MIDDLE = 'M25 41H53A9 9 0 0 1 53 59H25A9 9 0 0 1 25 41Z';
const PILL_BOTTOM = 'M41 63H75A9 9 0 0 1 75 81H41A9 9 0 0 1 41 63Z';
/** The lean of the ChipIn mark's pills. */
const PILL_LEAN = 'translate(8.4 0) skewX(-12)';

const SceneBars = () => (
    <g data-scene-bars="">
        <g transform="translate(-50 10) scale(1.6)">
            <path transform={PILL_LEAN} d={PILL_TOP} fill="var(--cp-accent-surface)" />
        </g>
        <g transform="translate(150 -30) scale(1.5)">
            <path transform={PILL_LEAN} d={PILL_MIDDLE} fill="var(--cp-avatar-amber-surface)" />
        </g>
        <g transform="translate(-40 -80) scale(1.3)">
            <path transform={PILL_LEAN} d={PILL_BOTTOM} fill="var(--cp-accent-surface)" />
        </g>
    </g>
);

export { SceneBars };
