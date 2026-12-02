// Percent display formatting on the string-based decimal engine of `shared/money`.
// Adapted from syllik/Zero-Touch-DCA src/lib/format/display.ts
// (proprietary; owner-authorized cross-project reuse, 2026-11-02).

import { PLAIN_DECIMAL, roundDecimalHalfUp, type RoundedDecimal } from 'shared/money';

export type { RoundedDecimal } from 'shared/money';
export { roundDecimalHalfUp } from 'shared/money';

const PERCENT_DISPLAY_PLACES = 2;
const PERCENT_ESCALATED_PLACES = 4;
const BELOW_DISPLAY_STEP = '< 0.01';

/**
 * Converts a finite number to a plain decimal string. Exponent forms (float
 * noise such as `1.4210854715202004e-14` or values ≥ 1e21) are expanded through
 * `toFixed(20)` so the result always matches `-?\d+(\.\d+)?`.
 */
export const toPlainDecimal = (value: number): string | null => {
    if (!Number.isFinite(value)) {
        return null;
    }

    const plain = String(value);

    if (!/[eE]/.test(plain)) {
        return PLAIN_DECIMAL.test(plain) ? plain : null;
    }

    // eslint-disable-next-line no-restricted-syntax -- not money: percent display
    const fixed = value.toFixed(20);

    if (!/[eE]/.test(fixed)) {
        return trimFractionZeros(fixed);
    }

    return expandExponent(fixed);
};

/**
 * Percent total for display: 2 decimals with trailing zeros trimmed. When the
 * 2-decimal display would read `100` while the raw value is not exactly 100, the
 * 4-decimal value is shown instead so the text never claims 100% that the
 * strictly validated total does not have. If even 4 decimals round to `100`
 * (e.g. 99.99999), show `< 100` or `> 100` to avoid contradicting the strict
 * validation gate.
 */
export const formatPercentTotal = (value: number): string => {
    const plain = toPlainDecimal(value);
    const rounded = plain === null ? null : roundDecimalHalfUp(plain, PERCENT_DISPLAY_PLACES);

    if (plain === null || !rounded) {
        return '0';
    }

    const display = formatRounded(rounded);

    if (display !== '100' || plain === '100') {
        return display;
    }

    const escalated = roundDecimalHalfUp(plain, PERCENT_ESCALATED_PLACES);

    if (!escalated) {
        return display;
    }

    const escalatedDisplay = formatRounded(escalated);

    if (escalatedDisplay !== '100' || plain === '100') {
        return escalatedDisplay;
    }

    const numeric = Number(plain);

    if (Number.isFinite(numeric)) {
        return numeric < 100 ? '< 100' : '> 100';
    }

    return escalatedDisplay;
};

/**
 * Percent difference for display: 2 decimals with trailing zeros trimmed. A
 * non-zero difference below the smallest display step reads `< 0.01` instead of
 * `0`, so the message never hides a difference the submit gate still sees.
 */
export const formatPercentDifference = (value: number): string => {
    const plain = toPlainDecimal(value);
    const rounded = plain === null ? null : roundDecimalHalfUp(plain, PERCENT_DISPLAY_PLACES);

    if (plain === null || !rounded) {
        return '0';
    }

    const display = formatRounded(rounded);

    return display === '0' && plain !== '0' ? BELOW_DISPLAY_STEP : display;
};

const trimFractionZeros = (fixed: string): string => {
    const [integer = '0', fraction = ''] = fixed.split('.');
    const trimmed = fraction.replace(/0+$/, '');

    if (trimmed) {
        return `${integer}.${trimmed}`;
    }

    return integer === '-0' ? '0' : integer;
};

const expandExponent = (text: string): string | null => {
    const match = /^(-?)(\d+)(?:\.(\d+))?e\+?(\d+)$/.exec(text);

    if (!match) {
        return null;
    }

    const [, sign = '', integer = '', fraction = '', exponent = ''] = match;
    const zeros = Number(exponent) - fraction.length;

    return zeros < 0 ? null : `${sign}${integer}${fraction}${'0'.repeat(zeros)}`;
};

const formatRounded = ({ negative, integer, fraction }: RoundedDecimal): string => {
    const trimmed = fraction.replace(/0+$/, '');
    const unsigned = trimmed ? `${integer}.${trimmed}` : integer;

    return negative ? `-${unsigned}` : unsigned;
};
