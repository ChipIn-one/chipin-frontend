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
