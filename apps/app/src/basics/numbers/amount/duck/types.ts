import type { ReactNode } from 'react';

import type { Money } from 'shared/money';

export type AmountTypes = 'default' | 'integer' | 'interactive' | 'summary' | 'full';

export interface ClickFuncParams {
    amountString: string;
    /** The source number on the `value` path; absent on the `money` path (no double is made). */
    bigAmount?: number;
}

export interface GetAmountDataParams {
    value?: number;
    /** Exact money; takes the place of `value`. */
    money?: Money;
    type: AmountTypes;
    isAbsolute?: boolean;
    precision?: Precisions;
    tokenCode?: string | ReactNode; // ReactNode use only <span> with styles
    symbol?: string;
    customPrefixTooSmall?: string;
}

export interface GetAmountDataReturn {
    prefix: string;
    prefixLess: string;
    prefixSymbol: string | undefined;
    postfix: string | ReactNode;
    amountString: string;
    amountFormatted: string;
    amountPart: string;
    zerosPart: string;
    bigAmount?: number;
    /** The plain decimal text that was formatted (absolute when `isAbsolute`). */
    decimalText: string;
}
