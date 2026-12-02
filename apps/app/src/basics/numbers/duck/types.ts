import type { Money } from 'shared/money';

export interface BaseProps {
    value?: number;
    /** Exact money (ledger scale 4); displayed from its decimal text, never as a double. */
    money?: Money;
    symbol: string;
    precision?: Precisions;
    className?: string;
}
