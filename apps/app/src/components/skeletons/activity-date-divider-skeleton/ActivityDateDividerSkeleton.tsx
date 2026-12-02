import { SkeletonBlock } from 'basics/skeleton';

import styles from './ActivityDateDividerSkeleton.module.css';

interface Props {
    isShowSummary: boolean;
}

/** The date divider of a feed while it loads (#1016): a date block, the rule, the day's sum. */
const ActivityDateDividerSkeleton = ({ isShowSummary }: Props) => (
    <span className={styles.root} aria-hidden="true" data-activity-date-divider-skeleton>
        <SkeletonBlock width="20%" />
        <span className={styles.rule} />
        {isShowSummary ? (
            <span className={styles.summary} data-activity-date-divider-summary-skeleton>
                <SkeletonBlock />
            </span>
        ) : null}
    </span>
);

export { ActivityDateDividerSkeleton };
