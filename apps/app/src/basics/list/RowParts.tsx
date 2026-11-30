import { Skeleton } from '@radix-ui/themes';
import { ChevronRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './RowParts.module.css';

interface RowValueProps {
    children?: ReactNode;
    /** Adds the chevron of a row that opens something (a picker, a sub-screen). */
    hasChevron?: boolean;
    /** Danger text for an invalid picker value; the message goes under the list. */
    isInvalid?: boolean;
}

/** Trailing value in secondary text, with an optional chevron in muted text. */
const RowValue = ({ children, hasChevron = false, isInvalid = false }: RowValueProps) => (
    <span className={cx(styles.value, isInvalid && styles.invalid)}>
        {children !== undefined && children !== null ? (
            <span className={styles.valueText}>{children}</span>
        ) : null}
        {hasChevron ? (
            <ChevronRightIcon className={styles.chevron} size={16} aria-hidden="true" />
        ) : null}
    </span>
);

type RowAmountTone = 'owed' | 'owing' | 'settled' | 'neutral';

interface RowAmountProps {
    /** The amount: an `Amount` (money is never formatted here). */
    amount: ReactNode;
    /** The visible direction words ("You owe", "owes you", "payment"). */
    word?: ReactNode;
    /**
     * `owed`, `owing`, `settled` are the debt roles: only for the viewer's own debts. A debt
     * between other people, or a payment, is `neutral` (text colours).
     */
    tone?: RowAmountTone;
}

/** Trailing amount with its words under it, right-aligned, tabular numbers. */
const RowAmount = ({ amount, word, tone = 'neutral' }: RowAmountProps) => (
    <span className={cx(styles.amount, styles[tone])} data-tone={tone}>
        <span className={styles.amountValue}>{amount}</span>
        {word ? <span className={styles.amountWord}>{word}</span> : null}
    </span>
);

interface ListRowSkeletonProps {
    hasLeading?: boolean;
    hasDescription?: boolean;
}

/** Loading placeholder of one row; hidden from assistive technology (the screen says it loads). */
const ListRowSkeleton = ({ hasLeading = true, hasDescription = true }: ListRowSkeletonProps) => (
    <div
        className={cx(styles.skeleton, hasDescription && styles.skeletonDouble)}
        aria-hidden="true"
        data-skeleton=""
    >
        {hasLeading ? <Skeleton className={styles.skeletonLeading} /> : null}
        <span className={styles.skeletonMain}>
            <Skeleton className={styles.skeletonTitle} />
            {hasDescription ? <Skeleton className={styles.skeletonDescription} /> : null}
        </span>
    </div>
);

export { ListRowSkeleton, RowAmount, type RowAmountTone, RowValue };
