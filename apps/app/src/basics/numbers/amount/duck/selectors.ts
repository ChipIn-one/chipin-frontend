import { toDecimalText } from 'helpers/numbers';
import { abs, formatDecimalAmount, minorUnits, moneyLedgerText } from 'shared/money';

import type { AmountTypes, GetAmountDataParams, GetAmountDataReturn } from './types';

export const getAmountTypesBool = (type: AmountTypes) => ({
    isDefault: type === 'default',
    isInteger: type === 'integer',
    isInteractive: type === 'interactive',
    isSummary: type === 'summary',
    isFull: type === 'full',
});

/**
 * The fraction digits shown: the given `precision`, else on the `money` path the currency minor
 * units (JPY 0, USD 2, KWD 3; #1211), half-up like every money display. The `integer` and
 * `interactive` types and the legacy `value` path keep their automatic precision.
 */
const getPrecision = ({
    money,
    precision,
    isInteger,
    isInteractive,
}: Pick<GetAmountDataParams, 'money' | 'precision'> & {
    isInteger: boolean;
    isInteractive: boolean;
}): Precisions | undefined => {
    if (precision !== undefined || !money || isInteger || isInteractive) {
        return precision;
    }

    return minorUnits(money.currency);
};

const getDecimalText = ({
    value = 0,
    money,
    isAbsolute,
}: Pick<GetAmountDataParams, 'value' | 'money' | 'isAbsolute'>): string => {
    if (money) {
        return moneyLedgerText(isAbsolute ? abs(money) : money);
    }

    const text = toDecimalText(isAbsolute ? Math.abs(value) : value);

    if (text === null) {
        throw new RangeError(`Cannot display the amount ${String(value)}`);
    }

    return text;
};

// For equivalent or summary use, symbol params is required
export const getAmountData = ({
    value = 0,
    money,
    type = 'default',
    isAbsolute = true,
    tokenCode,
    symbol,
    precision,
    customPrefixTooSmall,
}: GetAmountDataParams): GetAmountDataReturn => {
    const { isDefault, isInteger, isSummary, isInteractive, isFull } = getAmountTypesBool(type);
    const decimalText = getDecimalText({ value, money, isAbsolute });
    const numberData = formatDecimalAmount(decimalText, {
        precision: getPrecision({ money, precision, isInteger, isInteractive }),
        isKMB: isSummary || isFull,
        isExternal: isSummary,
        isInteger,
        isInteractive,
    });

    if (!numberData) {
        throw new RangeError(`Cannot display the amount ${decimalText}`);
    }

    const {
        numberFormatted,
        numberString,
        numberPart,
        zerosPart,
        minPrecisionAmount,
        isValueTooSmall,
    } = numberData;

    const isSymbolHidden = tokenCode || isDefault || isInteger || isInteractive || isFull;
    const prefixLess = isValueTooSmall ? '< ' : customPrefixTooSmall || '';
    const prefixSymbol = isSymbolHidden ? '' : symbol;
    const prefix = isSymbolHidden ? `${prefixLess}` : `${prefixLess}${symbol}`;
    const amountFormatted =
        isValueTooSmall && !isInteger
            ? `${prefixLess}${prefixSymbol}${minPrecisionAmount}`
            : `${prefixSymbol}${numberFormatted}`;

    return {
        amountFormatted,
        amountPart: numberPart,
        amountString: numberString,
        bigAmount: money ? undefined : value,
        decimalText,
        postfix: tokenCode,
        prefix,
        prefixLess,
        prefixSymbol,
        zerosPart,
    };
};
