import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';
import type { Money } from 'shared/money';

import { Amount } from '../numbers';

import styles from './BalanceText.module.css';

/** One currency's exact net. */
type BalanceTextEntry = Money;

type BalanceTextKind = 'owed' | 'owe' | 'settled';

/** The words before the amounts of each line. */
interface BalanceTextLabels {
    owed: string;
    owe: string;
}

interface BalanceTextProps {
    /** The viewer's nets owed to them, one per currency (a partition from `entities/balance`). */
    owed?: readonly BalanceTextEntry[];
    /** The viewer's nets they owe, one per currency; shown without a sign. */
    owe?: readonly BalanceTextEntry[];
    /** `caption` 12/16 (a row's secondary line), `body-sm` 14/20 or `body` 16/24. */
    size?: 'caption' | 'body-sm' | 'body';
    align?: 'start' | 'end';
    /**
     * Replaces the balance words of the two lines (default "You are owed" / "You owe") for a
     * caller whose nets are not a balance, e.g. a day's expenses in the activity feed. The
     * "Settled up" line is not relabelled: a caller passing `labels` must not render this
     * component with both `owed` and `owe` empty.
     */
    labels?: BalanceTextLabels;
    id?: string;
    className?: string;
}

const NO_ENTRIES: readonly BalanceTextEntry[] = [];
const SIZE_CLASS = { caption: styles.caption, 'body-sm': styles.bodySm, body: styles.body };

/**
 * The viewer's own balance in words (#1012): "You are owed 45 USD", "You owe 20 USD" or
 * "Settled up", in the debt colours, always with the currency code and never a minus sign.
 * Several currencies share one line per direction; the amounts go through `Amount`.
 * `labels` swaps the words of the owed and owe lines and keeps their colours and amounts.
 */
const BalanceText = ({
    owed = NO_ENTRIES,
    owe = NO_ENTRIES,
    size = 'caption',
    align = 'start',
    labels,
    id,
    className,
}: BalanceTextProps) => {
    const { t } = useTranslation('common');
    const rootClassName = cx(
        styles.root,
        SIZE_CLASS[size],
        align === 'end' && styles.end,
        className,
    );

    if (owed.length === 0 && owe.length === 0) {
        return (
            <span id={id} className={rootClassName}>
                <span className={cx(styles.line, styles.settled)} data-kind="settled">
                    {t('balances.settledUp')}
                </span>
            </span>
        );
    }

    const renderLine = (kind: BalanceTextKind, entries: readonly BalanceTextEntry[]) =>
        entries.length === 0 ? null : (
            <span className={cx(styles.line, styles[kind])} data-kind={kind}>
                {kind === 'owed'
                    ? (labels?.owed ?? t('balances.youAreOwed'))
                    : (labels?.owe ?? t('balances.youOwe'))}{' '}
                {entries.map((entry, index) => (
                    <Fragment key={entry.currency}>
                        <span className={styles.amount}>
                            <Amount
                                type="summary"
                                money={entry}
                                tokenCode={entry.currency}
                                precision={2}
                            />
                            {index < entries.length - 1 && ','}
                        </span>
                        {index < entries.length - 1 && ' '}
                    </Fragment>
                ))}
            </span>
        );

    return (
        <span id={id} className={rootClassName}>
            {renderLine('owed', owed)}
            {renderLine('owe', owe)}
        </span>
    );
};

export { BalanceText, type BalanceTextEntry, type BalanceTextKind, type BalanceTextProps };
