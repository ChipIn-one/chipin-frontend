import type { CSSProperties, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './Skeleton.module.css';

/** The bar width as a local custom property (`.block` reads `--_width`). */
type WidthStyle = CSSProperties & Record<'--_width', string>;

type SkeletonShape = 'line' | 'title' | 'hero' | 'avatar' | 'tile' | 'chip' | 'icon';

interface SkeletonBlockProps {
    /**
     * `line` 12 tall, `title` 14, `hero` 32 (radius 6 / 9 from the radius roles); `avatar` a 40
     * circle, `tile` a 40 rounded square, `chip` a 36 pill, `icon` a 44 circle.
     */
    shape?: SkeletonShape;
    /** The width of a bar, as a share of its row (`'60%'`). */
    width?: `${number}%`;
    className?: string;
}

/**
 * One loading block (#1016, DSH-023): olive-a3 pulsing to olive-a4 (`--cp-fill-pressed` /
 * `--cp-fill-secondary`), static under `prefers-reduced-motion: reduce`. Always `aria-hidden`: the
 * `SkeletonGroup` around it says what loads.
 */
const SkeletonBlock = ({ shape = 'line', width, className }: SkeletonBlockProps) => {
    const widthStyle: WidthStyle | undefined = width ? { '--_width': width } : undefined;

    return (
        <span
            className={cx(styles.block, className)}
            data-shape={shape}
            style={widthStyle}
            aria-hidden="true"
            data-skeleton-block=""
        />
    );
};

interface SkeletonGroupProps {
    /** What loads, already translated ("Loading activity"). */
    label: string;
    children: ReactNode;
    className?: string;
}

/** The busy container of a skeleton: `aria-busy="true"` and a label; its blocks are hidden. */
const SkeletonGroup = ({ label, children, className }: SkeletonGroupProps) => (
    <div
        className={cx(styles.group, className)}
        role="status"
        aria-busy="true"
        aria-label={label}
        data-skeleton-group=""
    >
        {children}
    </div>
);

interface RowSkeletonProps {
    leading?: 'avatar' | 'tile' | 'none';
    /** The 56 block of an amount at the trailing edge. */
    hasTrailing?: boolean;
    /** The second (meta) line. */
    hasDescription?: boolean;
}

/** A 64 row: avatar or tile 40, a 60 % title and a 40 % meta line, an optional amount. */
const RowSkeleton = ({
    leading = 'avatar',
    hasTrailing = false,
    hasDescription = true,
}: RowSkeletonProps) => (
    <span className={styles.row} aria-hidden="true" data-row-skeleton="">
        {leading === 'none' ? null : <SkeletonBlock shape={leading} />}
        <span className={styles.rowMain}>
            <SkeletonBlock shape="title" width="60%" />
            {hasDescription ? <SkeletonBlock width="40%" /> : null}
        </span>
        {hasTrailing ? <SkeletonBlock className={styles.trailing} /> : null}
    </span>
);

interface CardSkeletonProps {
    /** Rows or blocks of the card; without them, a 50 % title and lines of 85 % and 70 %. */
    children?: ReactNode;
}

/** A card surface: a 50 % title and two lines, or the blocks passed in. */
const CardSkeleton = ({ children }: CardSkeletonProps) => (
    <span className={styles.card} aria-hidden="true" data-card-skeleton="">
        {children ?? (
            <span className={styles.cardBody}>
                <SkeletonBlock shape="title" width="50%" />
                <SkeletonBlock width="85%" />
                <SkeletonBlock width="70%" />
            </span>
        )}
    </span>
);

interface BalanceHeaderSkeletonProps {
    /** The split row; the phone group header (`BalanceSummaryCard` `header`) has none. */
    hasSplit?: boolean;
}

/** The balance header: a 35 % label, a 60 % hero and the split row of two 70 % lines. */
const BalanceHeaderSkeleton = ({ hasSplit = true }: BalanceHeaderSkeletonProps) => (
    <span className={styles.card} aria-hidden="true" data-balance-header-skeleton="">
        <span className={styles.cardBody}>
            <SkeletonBlock width="35%" />
            <SkeletonBlock shape="hero" width="60%" />
            {hasSplit ? (
                <span className={styles.split}>
                    <span className={styles.splitCell}>
                        <SkeletonBlock width="70%" />
                    </span>
                    <span className={styles.splitCell}>
                        <SkeletonBlock width="70%" />
                    </span>
                </span>
            ) : null}
        </span>
    </span>
);

export {
    BalanceHeaderSkeleton,
    CardSkeleton,
    RowSkeleton,
    SkeletonBlock,
    SkeletonGroup,
    type SkeletonShape,
};
