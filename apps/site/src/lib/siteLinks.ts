import type { IconName } from './icons';

// The site's public profile links: the footer and the home page JSON-LD (`sameAs`) share them.

/** The ChipIn Telegram channel: the only real public profile. */
const TELEGRAM_URL = 'https://t.me/chipin_one';

/**
 * The footer social buttons (#217 footer 6A). The design also shows X, Instagram and YouTube; they
 * are added here (with a `shared.footer` label) once those profiles exist.
 */
const SOCIAL_LINKS: readonly { href: string; label: 'telegram'; icon: IconName }[] = [
    { href: TELEGRAM_URL, label: 'telegram', icon: 'send' },
];

export { SOCIAL_LINKS, TELEGRAM_URL };
