// String-based decimal display engine: half-up rounding, grouping, trailing-zero split and
// K/M/B/T/Q shortening on decimal digit strings, never on JS doubles.
// Adapted from syllik/Zero-Touch-DCA src/lib/format/round-decimal.ts, source-decimal.ts and the
// `shorten` step of display.ts (proprietary; owner-authorized cross-project reuse, 2026-11-02).

export interface RoundedDecimal {
    negative: boolean;
    integer: string;
    fraction: string;
}

export interface SourceDecimalParts {
    sign: '' | '-';
    significant: string;
    dimmed: string;
}

export interface ShortDecimal {
    /** The shortened value with exactly two decimals ("1.24"). */
    digits: string;
    /** The tier letter: K, M, B, T or Q. */
    letter: string;
}

export interface DecimalAmountOptions {
    /** Fraction digits to round to; chosen from the value and the flags below when omitted. */
    precision?: number;
    /** Shorten a non-negative rounded value of 1,000 or more with K/M/B/T/Q. */
    isKMB?: boolean;
    isExternal?: boolean;
    isInteger?: boolean;
    isPrice?: boolean;
    isInteractive?: boolean;
    /** Keep trailing fraction zeros up to `precision` (they go to `zerosPart`). */
    isZeros?: boolean;
}

export interface DecimalAmount {
    /** The precision used, explicit or automatic. */
    precision: number;
    /** The shown value with exactly `precision` decimals (the step when too small). */
    numberString: string;
    numberFormatted: string;
    numberPart: string;
    zerosPart: string;
    /** The smallest step at `precision` ("0.01", "1"). */
    minPrecisionAmount: string;
    /** A positive value that rounds to zero at `precision`: the step is shown with "< ". */
    isValueTooSmall: boolean;
}

/** A plain decimal string: optional `-`, digits, optional `.` and digits. */
export const PLAIN_DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

const SHORT_LETTERS = ['', 'K', 'M', 'B', 'T', 'Q'] as const;
const LAST_SHORT_TIER = SHORT_LETTERS.length - 1;
const SHORT_PLACES = 2;
const TIER_DIGITS = 3;
const INTERACTIVE_PRECISION = 7;
const EXTERNAL_PRECISION = 2;
const HUNDREDS_PRECISION = 2;
const CENTS_PRECISION = 4;
const SMALL_PRECISION = 7;

/**
 * Rounds a plain decimal string half away from zero to `places` (≥ 0) fractional digits, working
 * on the digit string so no precision is lost and a carry can cross the point (`9.995` at 2 →
 * `10.00`). `fraction` always has exactly `places` digits, `integer` has no leading zeros (except
 * a single `0`), and a result whose digits are all zero is never negative. Returns `null` for
 * anything that is not a plain decimal (exponents, separators, whitespace, bare points, `+`) or
 * when `places` is not a non-negative integer.
 */
export const roundDecimalHalfUp = (raw: string, places: number): RoundedDecimal | null => {
    if (!Number.isInteger(places) || places < 0) {
        return null;
    }

    const match = PLAIN_DECIMAL.exec(raw);

    if (!match) {
        return null;
    }

    const [, sign, integer = '', fraction = ''] = match;
    const padded = fraction.padEnd(places + 1, '0');
    let digits = integer + padded.slice(0, places);

    if (padded.charAt(places) >= '5') {
        digits = incrementDigits(digits);
    }

    const cut = digits.length - places;
    const result: RoundedDecimal = {
        negative: false,
        integer: digits.slice(0, cut).replace(/^0+(?=\d)/, ''),
        fraction: digits.slice(cut),
    };

    result.negative = sign === '-' && !isRoundedZero(result);

    return result;
};

/** True when every digit of a rounded decimal is zero. */
export const isRoundedZero = (rounded: RoundedDecimal): boolean =>
    /^0+$/.test(rounded.integer + rounded.fraction);

/**
 * Splits a plain decimal string for display without parsing it into a number: `,` separators go
 * into the integer part, and trailing fractional zeros (with the point, when the whole fraction
 * is zeros) become `dimmed`. Every source digit is kept in order. Returns `null` for anything
 * that is not a plain decimal (exponents, separators, whitespace, bare points, `+`).
 */
export const splitSourceDecimal = (raw: string): SourceDecimalParts | null => {
    const match = PLAIN_DECIMAL.exec(raw);

    if (!match) {
        return null;
    }

    const [, sign = '', integer = '', fraction] = match;
    const grouped = integer.replace(/\B(?=(\d{3})+$)/g, ',');
    const signText = sign === '-' ? '-' : '';

    if (fraction === undefined) {
        return { sign: signText, significant: grouped, dimmed: '' };
    }

    const kept = fraction.replace(/0+$/, '');

    return {
        sign: signText,
        significant: kept ? `${grouped}.${kept}` : grouped,
        dimmed: kept ? fraction.slice(kept.length) : `.${fraction}`,
    };
};

/**
 * K/M/B/T/Q shortening of a non-negative decimal (`integer` without leading zeros): the tier comes
 * from the integer length, the point is shifted (no division), the result is rounded once to 2
 * decimals, and a result reaching 1,000 moves up one tier (Q is the last tier). Returns `null`
 * when the value is under 1,000.
 */
export const shortenDecimal = (integer: string, fraction: string): ShortDecimal | null => {
    if (integer.length <= TIER_DIGITS) {
        return null;
    }

    let tier = Math.min(Math.ceil(integer.length / TIER_DIGITS) - 1, LAST_SHORT_TIER);

    for (;;) {
        const shift = tier * TIER_DIGITS;
        const padded = integer.padStart(shift + 1, '0');
        const cut = padded.length - shift;
        const rounded = roundDecimalHalfUp(
            `${padded.slice(0, cut)}.${padded.slice(cut)}${fraction}`,
            SHORT_PLACES,
        );

        if (!rounded) {
            return null;
        }

        if (rounded.integer.length > TIER_DIGITS && tier < LAST_SHORT_TIER) {
            tier += 1;
            continue;
        }

        return {
            digits: `${rounded.integer}.${rounded.fraction}`,
            letter: SHORT_LETTERS[tier] ?? '',
        };
    }
};

/** True when a plain decimal string has a non-zero fraction digit. */
export const hasDecimalFraction = (raw: string): boolean => {
    const match = PLAIN_DECIMAL.exec(raw);

    return match !== null && /[1-9]/.test(match[3] ?? '');
};

/**
 * The `Amount` display of a plain decimal string (`"-1234.5"`, `"0.0040"`): automatic precision
 * on the exact value unless `precision` is given, half-up rounding, `,` grouping, trailing-zero
 * split and K/M/B/T/Q shortening, all on digit strings. A positive value that rounds to zero is
 * too small and shows the step (`0.01`); a negative one shows its rounded zero. Returns `null`
 * for anything that is not a plain decimal or for an invalid precision.
 */
export const formatDecimalAmount = (
    text: string,
    options: DecimalAmountOptions = {},
): DecimalAmount | null => {
    const match = PLAIN_DECIMAL.exec(text);

    if (!match) {
        return null;
    }

    const [, sign, rawInteger = '', fraction = ''] = match;
    const integer = rawInteger.replace(/^0+(?=\d)/, '');
    const isZeroValue = /^0+$/.test(integer + fraction);
    const precision = options.precision ?? autoPrecision(integer, fraction, isZeroValue, options);
    const rounded = roundDecimalHalfUp(text, precision);

    if (!rounded) {
        return null;
    }

    const minPrecisionAmount = stepText(precision);
    const isValueTooSmall = sign !== '-' && !isZeroValue && isRoundedZero(rounded);
    const shown = isValueTooSmall ? roundDecimalHalfUp(minPrecisionAmount, precision) : rounded;

    if (!shown) {
        return null;
    }

    const signText = shown.negative ? '-' : '';
    const numberString = `${signText}${joinDecimal(shown.integer, shown.fraction)}`;
    const short =
        options.isKMB && !shown.negative ? shortenDecimal(shown.integer, shown.fraction) : null;

    if (short) {
        const numberFormatted = `${short.digits}${short.letter}`;

        return {
            precision,
            numberString,
            numberFormatted,
            numberPart: numberFormatted,
            zerosPart: '',
            minPrecisionAmount,
            isValueTooSmall,
        };
    }

    const fractionShown = options.isZeros ? shown.fraction : shown.fraction.replace(/0+$/, '');
    const parts = splitSourceDecimal(`${signText}${joinDecimal(shown.integer, fractionShown)}`);

    if (!parts) {
        return null;
    }

    const isPointDimmed = parts.dimmed.startsWith('.');
    const numberPart = `${parts.sign}${parts.significant}${isPointDimmed ? '.' : ''}`;
    const zerosPart = isPointDimmed ? parts.dimmed.slice(1) : parts.dimmed;

    return {
        precision,
        numberString,
        numberFormatted: `${numberPart}${zerosPart}`,
        numberPart,
        zerosPart,
        minPrecisionAmount,
        isValueTooSmall,
    };
};

/**
 * `Amount` automatic precision, decided on the exact absolute value: integers, zero (unless
 * external) and ≥ 1,000 → 0; interactive → 7; external (non-price or zero) and ≥ 100 → 2;
 * [0.01, 100) → 4; otherwise 7.
 */
const autoPrecision = (
    integer: string,
    fraction: string,
    isZeroValue: boolean,
    {
        isExternal = false,
        isInteger = false,
        isPrice = false,
        isInteractive = false,
    }: DecimalAmountOptions,
): number => {
    if (isInteger || (isZeroValue && !isExternal) || integer.length > TIER_DIGITS) {
        return 0;
    }

    if (isInteractive) {
        return INTERACTIVE_PRECISION;
    }

    if (isExternal && (!isPrice || isZeroValue)) {
        return EXTERNAL_PRECISION;
    }

    if (integer.length === TIER_DIGITS) {
        return HUNDREDS_PRECISION;
    }

    if (integer !== '0' || /[1-9]/.test(fraction.slice(0, 2))) {
        return CENTS_PRECISION;
    }

    return SMALL_PRECISION;
};

const stepText = (precision: number): string =>
    precision === 0 ? '1' : `0.${'1'.padStart(precision, '0')}`;

const joinDecimal = (integer: string, fraction: string): string =>
    fraction ? `${integer}.${fraction}` : integer;

const incrementDigits = (digits: string): string => {
    let index = digits.length - 1;

    while (index >= 0 && digits[index] === '9') {
        index -= 1;
    }

    const incremented =
        index < 0
            ? '1'
            : digits.slice(0, index) + String.fromCharCode(digits.charCodeAt(index) + 1);

    return incremented + '0'.repeat(digits.length - 1 - index);
};
