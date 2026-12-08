import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { getBalanceDirection } from 'helpers/currencies';
import { cx } from 'helpers/cx';
import type { Money } from 'shared/money';

import { Card } from '../card';
import { Amount } from '../numbers';
import { BalanceHeaderSkeleton, SkeletonGroup } from '../skeleton';

import styles from './BalanceSummaryCard.module.css';

interface BalanceSummaryAmount {
    /** The viewer's net: positive is owed to the viewer. */
    amount: Money;
    currency: string;
}

interface BalanceSummarySplit {
    /** What others owe the viewer, as a positive total. */
    owed: Money;
    /** What the viewer owes, as a positive total (a negative one is shown without the sign). */
    owing: Money;
    currency: string;
}

/** Which amounts an exchange rate contributed to: they start with `~` (#437). */
interface BalanceSummaryApprox {
    hero?: boolean;
    owed?: boolean;
    owing?: boolean;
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
    /** "You are owed X / You owe Y": amounts under secondary captions. */
    split?: BalanceSummarySplit;
    /**
     * `neutral` (default): split amounts in primary text. `debt` (#437, dashboard): a non-zero
     * split amount takes its debt colour, the same token as the hero; a zero one stays neutral.
     */
    splitTone?: 'neutral' | 'debt';
    /**
     * The `Amount` type of the hero and the split: `default` (full digits) or `summary` (#437,
     * dashboard: K/M/B, the same path as the dashboard GroupCard net).
     */
    amountType?: 'default' | 'summary';
    /**
     * Marks the amounts an exchange rate contributed to with a bare `~` (#437, dashboard; the
     * GroupCard rule), before the hero's `+`. Omitted (group, friend): no marker. Under 0.01 the
     * "< 0.01" prefix wins.
     */
    approx?: BalanceSummaryApprox;
    /**
     * `false` (#437, dashboard): no "+" before an owed hero; the colour and the words carry the
     * direction. Default `true` (group, friend).
     */
    hasOwedSign?: boolean;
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

/**
 * The balance summary (#1012): one hero amount (amount-hero 28/36, tabular) in the debt colour
 * with its words under it, never a minus sign; a positive hero shows "+" (not on the dashboard,
 * `hasOwedSign={false}`), and the split never shows a sign. Dashboard, group
 * (`card` in the rail, `header` on the phone) and friend; loading and settled states.
 */
const BalanceSummaryCard = ({
    layout = 'card',
    label,
    labelLeading,
    balance,
    caption,
    split,
    splitTone = 'neutral',
    amountType = 'default',
    approx,
    hasOwedSign = true,
    children,
    action,
    isLoading = false,
    'aria-label': ariaLabel,
    className,
}: BalanceSummaryCardProps) => {
    const { t } = useTranslation(['common', 'skeletons']);
    const isHeader = layout === 'header';
    /** `owed`/`owe` for a non-zero split amount in the `debt` tone, otherwise neutral. */
    const splitKind = (money: Money, kind: 'owed' | 'owe') =>
        splitTone === 'debt' && getBalanceDirection(money) !== 'settled' ? kind : 'neutral';
    const owedKind = split ? splitKind(split.owed, 'owed') : 'neutral';
    const owingKind = split ? splitKind(split.owing, 'owe') : 'neutral';

    // DSH-023: the balance header skeleton in a busy group named for what loads; no amounts yet.
    if (isLoading) {
        return (
            <SkeletonGroup label={t('skeletons:loading.balance')} className={className}>
                <BalanceHeaderSkeleton hasSplit={!isHeader} />
            </SkeletonGroup>
        );
    }

    const direction = balance ? getBalanceDirection(balance.amount) : 'settled';
    // `~` first, then `+`, inside the one non-wrapping `Amount` prefix ("~+8.97K USD").
    const heroPrefix =
        `${approx?.hero ? '~' : ''}${hasOwedSign && direction === 'owed' ? '+' : ''}` || undefined;
    const splitPrefix = (isApprox?: boolean) => (isApprox ? '~' : undefined);
    const hero = balance ? (
        <>
            <span className={cx(styles.hero, styles[direction])} data-hero="" data-kind={direction}>
                <Amount
                    className={styles.heroAmount}
                    money={balance.amount}
                    tokenCode={balance.currency}
                    customPrefix={heroPrefix}
                    type={amountType}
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
                        <span
                            className={cx(styles.splitAmount, owedKind === 'owed' && styles.owed)}
                            data-split="owed"
                            data-tone={owedKind}
                        >
                            <Amount
                                money={split.owed}
                                tokenCode={split.currency}
                                customPrefix={splitPrefix(approx?.owed)}
                                type={amountType}
                            />
                        </span>
                    </div>
                    <div className={styles.splitPart}>
                        <span className={styles.splitCaption}>{t('balances.youOwe')}</span>
                        <span
                            className={cx(styles.splitAmount, owingKind === 'owe' && styles.owe)}
                            data-split="owing"
                            data-tone={owingKind}
                        >
                            <Amount
                                money={split.owing}
                                tokenCode={split.currency}
                                customPrefix={splitPrefix(approx?.owing)}
                                type={amountType}
                            />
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
