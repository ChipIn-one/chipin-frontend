import { useTranslation } from 'react-i18next';

import { CardSkeleton, RowSkeleton, SkeletonBlock, SkeletonGroup } from 'basics/skeleton';

import styles from './GroupsCardsSkeleton.module.css';

const SKELETON_CHIPS = [0, 1, 2] as const;
const SKELETON_ROWS = [0, 1, 2] as const;

/**
 * The groups section while it loads (#1016): the header (title, search and add), three filter
 * chips and three group rows with the tile and the balance. Below `lg` the header follows the
 * #450 header (a taller title, a 36 search circle and a 36 Create button).
 */
const GroupsCardsSkeleton = () => {
    const { t } = useTranslation('skeletons');

    return (
        <SkeletonGroup label={t('loading.groups')}>
            <span className={styles.header}>
                <SkeletonBlock shape="title" width="35%" className={styles.title} />
                <span className={styles.icons}>
                    <SkeletonBlock shape="icon" className={styles.search} />
                    <SkeletonBlock shape="icon" className={styles.create} />
                </span>
            </span>
            <span className={styles.chips}>
                {SKELETON_CHIPS.map(chip => (
                    <SkeletonBlock key={chip} shape="chip" />
                ))}
            </span>
            <CardSkeleton>
                {SKELETON_ROWS.map(row => (
                    <RowSkeleton key={row} leading="tile" hasTrailing />
                ))}
            </CardSkeleton>
        </SkeletonGroup>
    );
};

export { GroupsCardsSkeleton };
