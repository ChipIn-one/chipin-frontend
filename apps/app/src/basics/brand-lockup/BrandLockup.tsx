import { PROJECT_NAME } from 'constants/chipin';
import { cx } from 'helpers/cx';

import styles from './BrandLockup.module.css';

/**
 * The brand words: a logo, not copy, so not translated (as the wordmark of `ModeLogotype`).
 * "Chip" + "p" + "In" are three grid columns so the tagline can start under the middle of "p".
 */
const WORDMARK = { lead: 'Chi', middle: 'p', accent: 'In' } as const;
const TAGLINE = 'win-win';

interface BrandLockupProps {
    className?: string;
    /** The mark alone at 36 (the side navigation rail, KB DSH-033); still one image "ChipIn". */
    isMarkOnly?: boolean;
}

/**
 * The wide brand lockup B (#1015, brand-Lockup board, align B at wordmark 32): the 3 Leaning mark
 * (the `logo.svg` master inline, so no asset loader is needed), the two-colour "ChipIn" wordmark
 * and the "win-win" tagline under the middle of the "p". Colours are the mark tokens. One image
 * named "ChipIn"; the words inside are hidden from assistive technology.
 */
const BrandLockup = ({ className, isMarkOnly = false }: BrandLockupProps) => (
    <span
        className={cx(styles.root, isMarkOnly && styles.markOnly, className)}
        role="img"
        aria-label={PROJECT_NAME}
    >
        <svg className={styles.mark} viewBox="0 0 100 100" aria-hidden focusable="false">
            <g transform="translate(8.4 0) skewX(-12)">
                <path className={styles.green} d="M41 19H75A9 9 0 0 1 75 37H41A9 9 0 0 1 41 19Z" />
                <path className={styles.gold} d="M25 41H53A9 9 0 0 1 53 59H25A9 9 0 0 1 25 41Z" />
                <path className={styles.green} d="M41 63H75A9 9 0 0 1 75 81H41A9 9 0 0 1 41 63Z" />
            </g>
        </svg>
        {isMarkOnly ? null : (
            <span className={styles.words} aria-hidden>
                <span className={styles.ink}>{WORDMARK.lead}</span>
                <span className={styles.ink}>{WORDMARK.middle}</span>
                <span className={styles.accent}>{WORDMARK.accent}</span>
                <span className={styles.tagline}>{TAGLINE}</span>
            </span>
        )}
    </span>
);

export { BrandLockup, type BrandLockupProps };
