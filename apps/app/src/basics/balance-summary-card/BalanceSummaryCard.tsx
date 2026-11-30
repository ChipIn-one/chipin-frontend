import { Skeleton } from '@radix-ui/themes';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { getBalanceDirection } from 'helpers/currencies';
import { cx } from 'helpers/cx';

import { Card } from '../card';
import { Amount } from '../numbers';

import styles from './BalanceSummaryCard.module.css';

interface BalanceSummaryAmount {
    /** The viewer's net: positive is owed to the viewer. */
    amount: number;
    currency: string;
}

interface BalanceSummarySplit {
    /** What others owe the viewer, as a positive total. */
    owed: number;
    /** What the viewer owes, as a positive total (a negative one is shown without the sign). */
    owing: number;
    currency: string;
}

interface BalanceSummaryCardProps {
    /**
     * `card`: label, hero, caption, the split and the lines (dashboard, group rail, friend).
     * `header`: the phone group header row, hero and caption beside the action.
     */
    layout?: 'card' | 'header';
    /** Secondary caption above the hero: "Total balance", "In Lisbon trip", a friend's name. */
    label?: ReactNode;
    /** Before the label: a friend's 24 avatar. */
    labelLeading?: ReactNode;
    /** The one hero amount of the screen; omit to show only the split (a zero dashboard net). */
    balance?: BalanceSummaryAmount;
    /** Replaces the caption under the hero ("you owe, across both groups"). */
    caption?: ReactNode;
    /** "You are owed X / You owe Y": neutral amounts under secondary captions. */
    split?: BalanceSummarySplit;
    /**
     * Lines under the hero or the split: a friend's per-group lines, per-currency details. In
     * `header` they sit in the column under the hero (or instead of it).
     */
    children?: ReactNode;
    /** One secondary sm action, such as Settle up. */
    action?: ReactNode;
    isLoading?: boolean;
    /** Names the card region (the group rail: "Your balance in Lisbon trip"). */
    'aria-label'?: string;
    className?: string;
}

const HERO_CAPTION_KEYS = {
    owed: 'balances.owedOverall',
    owe: 'balances.oweOverall',
    settled: 'balances.settledOverall',
} as const;

const SummarySkeleton = ({ hasSplit }: { hasSplit: boolean }) => (
    <>
        <Skeleton className={styles.skeletonLabel} />
        <Skeleton className={styles.skeletonHero} />
        {hasSplit ? (
            <div className={styles.split}>
                <div className={styles.splitPart}>
                    <Skeleton className={styles.skeletonSplit} />
                </div>
                <div className={styles.splitPart}>
                    <Skeleton className={styles.skeletonSplit} />
                </div>
            </div>
        ) : null}
    </>
);

/**
 * The balance summary (#1012): one hero amount (amount-hero 28/36, tabular) in the debt colour
 * with its words under it, never a minus sign; a positive hero shows "+". Dashboard, group
 * (`card` in the rail, `header` on the phone) and friend; loading and settled states.
 */
const BalanceSummaryCard = ({
    layout = 'card',
    label,
    labelLeading,
    balance,
    caption,
    split,
    children,
    action,
    isLoading = false,
    'aria-label': ariaLabel,
    className,
}: BalanceSummaryCardProps) => {
    const { t } = useTranslation('common');
    const isHeader = layout === 'header';

    if (isLoading) {
        return (
            <Card
                as="section"
                aria-label={ariaLabel}
                aria-busy="true"
                className={cx(styles.root, isHeader && styles.header, className)}
            >
                <span className={styles.column} aria-hidden="true" data-skeleton="">
                    <SummarySkeleton hasSplit={!isHeader} />
                </span>
            </Card>
        );
    }

    const direction = balance ? getBalanceDirection(balance.amount) : 'settled';
    const hero = balance ? (
        <>
            <span className={cx(styles.hero, styles[direction])} data-hero="" data-kind={direction}>
                <Amount
                    className={styles.heroAmount}
                    value={balance.amount}
                    tokenCode={balance.currency}
                    precision={2}
                    customPrefix={direction === 'owed' ? '+' : undefined}
                />
            </span>
            <span className={cx(styles.caption, styles[direction])}>
                {caption ?? t(HERO_CAPTION_KEYS[direction])}
            </span>
        </>
    ) : null;

    if (isHeader) {
        return (
            <Card
                as="section"
                aria-label={ariaLabel}
                className={cx(styles.root, styles.header, className)}
            >
                <span className={styles.column}>
                    {hero}
                    {children}
                </span>
                {action}
            </Card>
        );
    }

    return (
        <Card as="section" aria-label={ariaLabel} className={cx(styles.root, className)}>
            {label ? (
                <span className={styles.label}>
                    {labelLeading}
                    {label}
                </span>
            ) : null}
            {hero}
            {split ? (
                <div className={styles.split}>
                    <div className={styles.splitPart}>
                        <span className={styles.splitCaption}>{t('balances.youAreOwed')}</span>
                        <span className={styles.splitAmount}>
                            <Amount value={split.owed} tokenCode={split.currency} precision={2} />
                        </span>
                    </div>
                    <div className={styles.splitPart}>
                        <span className={styles.splitCaption}>{t('balances.youOwe')}</span>
                        <span className={styles.splitAmount}>
                            <Amount value={split.owing} tokenCode={split.currency} precision={2} />
                        </span>
                    </div>
                </div>
            ) : null}
            {children ? <div className={styles.lines}>{children}</div> : null}
            {action ? <div className={styles.action}>{action}</div> : null}
        </Card>
    );
};

export {
    type BalanceSummaryAmount,
    BalanceSummaryCard,
    type BalanceSummaryCardProps,
    type BalanceSummarySplit,
};
