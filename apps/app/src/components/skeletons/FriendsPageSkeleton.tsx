import { useTranslation } from 'react-i18next';

import { CardSkeleton, RowSkeleton, SkeletonBlock, SkeletonGroup } from 'basics/skeleton';

import styles from './FriendsPageSkeleton.module.css';

const SKELETON_CARDS = [0, 1, 2] as const;
const SKELETON_ROWS = [0, 1] as const;

/** The Friends page while it loads (#1016): three currency cards of two friend rows each. */
const FriendsPageSkeleton = () => {
    const { t } = useTranslation('skeletons');

    return (
        <SkeletonGroup label={t('loading.friends')} className={styles.root}>
            {SKELETON_CARDS.map(card => (
                <CardSkeleton key={card}>
                    <span className={styles.header}>
                        <SkeletonBlock shape="title" width="35%" />
                        <SkeletonBlock width="20%" />
                    </span>
                    {SKELETON_ROWS.map(row => (
                        <RowSkeleton key={row} hasTrailing hasDescription={false} />
                    ))}
                </CardSkeleton>
            ))}
        </SkeletonGroup>
    );
};

export { FriendsPageSkeleton };
