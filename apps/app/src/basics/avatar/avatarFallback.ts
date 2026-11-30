import { AVATAR_COLORS } from '@chipin/tokens/theme';

type AvatarColor = (typeof AVATAR_COLORS)[number];

/** The colour of the people and groups without a seed: the neutral pair. */
const UNSEEDED_COLOR: AvatarColor = 'olive';

/**
 * The initials colour of a seed (a user or group id, else the name): FNV-1a over the UTF-16 code
 * units, so one id always gets the same `--cp-avatar-<color>-*` pair on every screen and reload.
 */
const avatarColor = (seed: string): AvatarColor => {
    if (!seed) {
        return UNSEEDED_COLOR;
    }

    let hash = 0x811c9dc5;

    for (let index = 0; index < seed.length; index += 1) {
        hash ^= seed.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193);
    }

    return AVATAR_COLORS[(hash >>> 0) % AVATAR_COLORS.length] ?? UNSEEDED_COLOR;
};

/**
 * Two letters, as on the boards: the first letters of the first two words ("Lisbon trip" → "LT"),
 * else the first two letters of the one word ("Alex" → "AL"). Letters are whole code points, so an
 * emoji is never split.
 */
const avatarInitials = (name: string): string => {
    const words = name.trim().split(/\s+/u).filter(Boolean);
    const [first = '', second] = words;
    const letters =
        second === undefined
            ? Array.from(first).slice(0, 2)
            : [Array.from(first)[0], Array.from(second)[0]];

    return letters.join('').toLocaleUpperCase();
};

export { type AvatarColor, avatarColor, avatarInitials };
