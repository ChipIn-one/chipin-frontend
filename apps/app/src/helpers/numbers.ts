import { formatDecimalAmount } from 'shared/money';

interface GetNumberDataArgs {
    value?: number;
    precision?: Precisions;
    isKMB?: boolean;
    isExternal?: boolean;
    isInteger?: boolean;
    isPrice?: boolean;
    isInteractive?: boolean;
    isZeros?: boolean;
}

const API_MONEY_PRECISION = 4;

interface NumberData {
    numberValue: number;
    numberString: string;
    numberFormatted: string;
    numberPart: string;
    zerosPart: string;
    minPrecisionAmount: number;
    isValueTooSmall: boolean;
}

export const tryToNumber = (value?: NumericValue): number | null => {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value === 'string' && value.trim() === '') {
        return null;
    }

    const numberValue = typeof value === 'number' ? value : Number(value);

    return Number.isFinite(numberValue) ? numberValue : null;
};

const getExpandedDecimalParts = (value: number) => {
    const [coefficient = '0', exponentPart] = value.toString().split('e');
    const [integerPart = '0', fractionalPart = ''] = coefficient.split('.');
    const digits = integerPart + fractionalPart;
    const decimalPosition = integerPart.length + Number(exponentPart ?? 0);

    if (decimalPosition <= 0) {
        return { integerPart: '0', fractionalPart: '0'.repeat(-decimalPosition) + digits };
    }

    if (decimalPosition >= digits.length) {
        return {
            integerPart: digits + '0'.repeat(decimalPosition - digits.length),
            fractionalPart: '',
        };
    }

    return {
        integerPart: digits.slice(0, decimalPosition),
        fractionalPart: digits.slice(decimalPosition),
    };
};

const incrementDigits = (digits: string) => {
    const incrementedDigits = digits.split('');

    for (let index = incrementedDigits.length - 1; index >= 0; index--) {
        if (incrementedDigits[index] === '9') {
            incrementedDigits[index] = '0';
            continue;
        }

        incrementedDigits[index] = String(Number(incrementedDigits[index]) + 1);
        return incrementedDigits.join('');
    }

    return `1${incrementedDigits.join('')}`;
};

export const MONEY_INPUT_PRECISION = 2;

export const roundHalfUp = (value: number, precision: number): number => {
    const sign = value < 0 ? -1 : 1;
    const { integerPart, fractionalPart } = getExpandedDecimalParts(Math.abs(value));
    const roundedFractionalPart = fractionalPart.slice(0, precision).padEnd(precision, '0');
    const firstDiscardedDigit = fractionalPart[precision];
    const shouldRoundUp = firstDiscardedDigit !== undefined && firstDiscardedDigit >= '5';
    const roundedDigits = shouldRoundUp
        ? incrementDigits(integerPart + roundedFractionalPart)
        : integerPart + roundedFractionalPart;

    if (precision === 0) {
        return sign * Number(roundedDigits);
    }

    const integerDigitsLength = roundedDigits.length - precision;
    const roundedValue = Number(
        `${roundedDigits.slice(0, integerDigitsLength)}.${roundedDigits.slice(integerDigitsLength)}`,
    );

    return sign * roundedValue;
};

export const normalizeApiMoneyAmount = (value: number): number => {
    const normalizedValue = roundHalfUp(value, API_MONEY_PRECISION);
    return Object.is(normalizedValue, -0) ? 0 : normalizedValue;
};

/**
 * The plain decimal text of a finite number: its shortest round-trip `String(value)`, with an
 * exponent form (`1.4210854715202004e-14`, `1e+21`) expanded by moving the point in the digit
 * string, so no digit is added or lost. Returns `null` for a non-finite value.
 */
export const toDecimalText = (value: number): string | null => {
    if (!Number.isFinite(value)) {
        return null;
    }

    const text = String(value);
    const match = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(text);

    if (!match) {
        return text;
    }

    const [, sign = '', integer = '', fraction = '', exponent = '0'] = match;
    const digits = integer + fraction;
    const point = integer.length + Number.parseInt(exponent, 10);

    if (point <= 0) {
        return `${sign}0.${'0'.repeat(-point)}${digits}`;
    }

    if (point >= digits.length) {
        return `${sign}${digits}${'0'.repeat(point - digits.length)}`;
    }

    return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
};

/**
 * Legacy number entry of the `Amount` display engine (`formatDecimalAmount` in `shared/money`):
 * the number becomes a plain decimal string once, and every rounding, grouping and K/M/B step
 * runs on that string.
 */
export const getNumberData = ({ value = 0, ...options }: GetNumberDataArgs = {}): NumberData => {
    const text = toDecimalText(value);
    const data = text === null ? null : formatDecimalAmount(text, options);

    if (!data) {
        throw new RangeError(`Cannot display the amount ${String(value)}`);
    }

    return {
        numberValue: Number(data.numberString),
        numberString: data.numberString,
        numberFormatted: data.numberFormatted,
        numberPart: data.numberPart,
        zerosPart: data.zerosPart,
        minPrecisionAmount: Number(data.minPrecisionAmount),
        isValueTooSmall: data.isValueTooSmall,
    };
};

/**
 * Normalises a raw amount input string:
 * - Replaces ',' with '.' as the decimal separator.
 * - Rejects strings that exceed the configured precision or are otherwise invalid.
 * - With no fraction digits allowed, rejects a separator unless `previous` (the current field text)
 *   already has one, so a legacy value such as "100." after a switch to JPY stays editable (#706).
 * Returns the normalised string on success, or null when the input should be rejected.
 */
export const parseAmountInput = (
    raw: string,
    maxFractionDigits: number | null = 2,
    previous = '',
): string | null => {
    const normalised = raw.replace(',', '.');
    const [integerPart = '', fractionalPart] = normalised.split('.');
    const hasValidShape =
        /^\d*$/.test(integerPart) &&
        (fractionalPart === undefined || /^\d*$/.test(fractionalPart)) &&
        normalised.split('.').length <= 2;
    const isSeparatorAllowed = maxFractionDigits !== 0 || /[.,]/.test(previous);
    const hasValidPrecision =
        maxFractionDigits === null ||
        fractionalPart === undefined ||
        (isSeparatorAllowed && fractionalPart.length <= maxFractionDigits);

    if (!hasValidShape || !hasValidPrecision) {
        return null;
    }

    return normalised;
};
