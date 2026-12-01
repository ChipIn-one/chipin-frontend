import { ICON_SIZE } from '@chipin/tokens/theme';
import { CrownIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cx } from 'helpers/cx';

import { OverlayTitle } from 'basics/overlays';

import styles from './EarlySupporter.module.css';

/** The warning tile with the crown: 40 in a list row, 64 in a hero. */
const EarlySupporterTile = ({ isHero = false }: { isHero?: boolean }) => (
    <span className={cx(styles.tile, isHero && styles.tileHero)} aria-hidden>
        <CrownIcon size={isHero ? ICON_SIZE.tile : ICON_SIZE.md} />
    </span>
);

interface EarlySupporterHeroProps {
    title: string;
    /** The title names the overlay (`titleInBody`); otherwise a plain heading. */
    isOverlayTitle?: boolean;
    /** Above the title: the "Early supporter" badge. */
    badge?: ReactNode;
    /** Lines of secondary text under the title, one per line. */
    lines: string[];
    /** Under the text: the "Free until" pill. */
    footer?: ReactNode;
}

/** The centred hero of the promo sheet and the Premium detail: tile 64, title-2, body-sm. */
const EarlySupporterHero = ({
    title,
    isOverlayTitle = false,
    badge,
    lines,
    footer,
}: EarlySupporterHeroProps) => (
    <div className={styles.hero}>
        <EarlySupporterTile isHero />
        {badge}
        {isOverlayTitle ? (
            <OverlayTitle className={styles.title}>{title}</OverlayTitle>
        ) : (
            <h2 className={styles.title}>{title}</h2>
        )}
        <p className={styles.text}>
            {lines.map(line => (
                <span key={line} className={styles.line}>
                    {line}
                </span>
            ))}
        </p>
        {footer}
    </div>
);

export { EarlySupporterHero, EarlySupporterTile };
