import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';

import { Amount } from '../numbers';

import styles from './BalanceText.module.css';

/** One currency's net, structurally the API `BalanceEntry` (basics may not import `api`). */
interface BalanceTextEntry {
    readonly currency: string;
    readonly netBalance: number;
}

type BalanceTextKind = 'owed' | 'owe' | 'settled';

interface BalanceTextProps {
    /** The viewer's nets owed to them, one per currency (a partition from `entities/balance`). */
    owed?: readonly BalanceTextEntry[];
    /** The viewer's nets they owe, one per currency; shown without a sign. */
    owe?: readonly BalanceTextEntry[];
    /** `caption` 12/16 (a row's secondary line), `body-sm` 14/20 or `body` 16/24. */
    size?: 'caption' | 'body-sm' | 'body';
    align?: 'start' | 'end';
    id?: string;
    className?: string;
}

const NO_ENTRIES: readonly BalanceTextEntry[] = [];
const SIZE_CLASS = { caption: styles.caption, 'body-sm': styles.bodySm, body: styles.body };

/**
 * The viewer's own balance in words (#1012): "You are owed 45 USD", "You owe 20 USD" or
 * "Settled up", in the debt colours, always with the currency code and never a minus sign.
 * Several currencies share one line per direction; the amounts go through `Amount`.
 */
const BalanceText = ({
    owed = NO_ENTRIES,
    owe = NO_ENTRIES,
    size = 'caption',
    align = 'start',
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
                {t(kind === 'owed' ? 'balances.youAreOwed' : 'balances.youOwe')}{' '}
                {entries.map((entry, index) => (
                    <Fragment key={entry.currency}>
                        <span className={styles.amount}>
                            <Amount
                                type="summary"
                                value={entry.netBalance}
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
