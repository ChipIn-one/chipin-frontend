import { expect, test } from 'vitest';

import {
    getNumberData,
    MONEY_INPUT_PRECISION,
    parseAmountInput,
    roundHalfUp,
    toDecimalText,
} from './numbers';

test('formats zero as a valid number', () => {
    expect(getNumberData({ value: 0, precision: 2 }).numberFormatted).toBe('0');
});

test('formats a positive number', () => {
    expect(getNumberData({ value: 12.5, precision: 2 }).numberFormatted).toBe('12.5');
});

test('formats a negative number', () => {
    expect(getNumberData({ value: -12.5, precision: 2 }).numberFormatted).toBe('-12.5');
});

test.each([
    [1.5, 0, '2'],
    [-1.5, 0, '-2'],
    [1.005, 2, '1.01'],
    [-1.005, 2, '-1.01'],
    [2.675, 2, '2.68'],
    [-2.675, 2, '-2.68'],
] as const)(
    'uses symmetric HALF_UP display rounding for %s at precision %s',
    (value, precision, expected) => {
        const numberData = getNumberData({ value, precision });

        expect(numberData.numberFormatted).toBe(expected);
        expect(numberData.numberString).toBe(expected);
    },
);

test.each([
    [1_000_000_000_000_000.375, '1000000000000000'],
    [-1_000_000_000_000_000.375, '-1000000000000000'],
])('does not round a large non-tie value away from zero: %s', (value, expected) => {
    expect(getNumberData({ value, precision: 0 }).numberString).toBe(expected);
});

test.each([
    [1_000_000_000_000_000.5, '1000000000000001'],
    [-1_000_000_000_000_000.5, '-1000000000000001'],
])('rounds a representable large .5 tie away from zero: %s', (value, expected) => {
    expect(getNumberData({ value, precision: 0 }).numberString).toBe(expected);
});

test('uses explicit precision zero', () => {
    expect(getNumberData({ value: 123.456, precision: 0 }).numberString).toBe('123');
});

test('uses explicit precision two', () => {
    expect(getNumberData({ value: 123.456, precision: 2 }).numberString).toBe('123.46');
});

test('selects automatic precision for ordinary values', () => {
    expect(getNumberData({ value: 1.2345 }).numberFormatted).toBe('1.2345');
});

test('formats a too-small positive value at the minimum precision', () => {
    const numberData = getNumberData({ value: 0.0001, precision: 2 });

    expect(numberData.isValueTooSmall).toBe(true);
    expect(numberData.numberFormatted).toBe('0.01');
});

test('formats thousands with a K suffix', () => {
    expect(getNumberData({ value: 1234, precision: 2, isKMB: true }).numberFormatted).toBe('1.23K');
});

test('formats millions with an M suffix', () => {
    expect(getNumberData({ value: 1_234_567, precision: 2, isKMB: true }).numberFormatted).toBe(
        '1.23M',
    );
});

test('formats billions with a larger KMB suffix', () => {
    expect(getNumberData({ value: 1_234_567_890, precision: 2, isKMB: true }).numberFormatted).toBe(
        '1.23B',
    );
});

test.each([
    [1_000_000_000_000, '1.00T'],
    [1_000_000_000_000_000, '1.00Q'],
])('keeps large KMB suffixes stable at %s', (value, expected) => {
    expect(getNumberData({ value, precision: 0, isKMB: true }).numberFormatted).toBe(expected);
});

test('applies HALF_UP rounding after KMB scaling', () => {
    expect(getNumberData({ value: 2675, precision: 2, isKMB: true }).numberFormatted).toBe('2.68K');
});

test('uses thousands separators without a KMB suffix', () => {
    expect(getNumberData({ value: 1_234_567, precision: 0 }).numberFormatted).toBe('1,234,567');
});

test('preserves trailing zeros in zero-aware formatting', () => {
    const numberData = getNumberData({ value: 12.5, precision: 2, isZeros: true });

    expect(numberData.numberFormatted).toBe('12.50');
    expect(numberData.numberPart).toBe('12.5');
    expect(numberData.zerosPart).toBe('0');
});

test('rounds integer mode to zero decimal places', () => {
    expect(getNumberData({ value: 12.9, isInteger: true }).numberFormatted).toBe('13');
});

test.each([
    [0.5, 0, '1', false],
    [0.4, 0, '1', true],
    [0.005, 2, '0.01', false],
    [0.0049, 2, '0.01', true],
] as const)(
    '#1190 marks %s at precision %s too small only when it rounds to zero',
    (value, precision, expected, isValueTooSmall) => {
        const numberData = getNumberData({ value, precision });

        expect(numberData.numberFormatted).toBe(expected);
        expect(numberData.isValueTooSmall).toBe(isValueTooSmall);
    },
);

test('#1190 shortens 1234.5 at precision zero to 1.24K', () => {
    expect(getNumberData({ value: 1234.5, precision: 0, isKMB: true }).numberFormatted).toBe(
        '1.24K',
    );
});

test('#1190 shortens with one tier bump instead of 1000.00K', () => {
    expect(getNumberData({ value: 999_995, precision: 0, isKMB: true }).numberFormatted).toBe(
        '1.00M',
    );
});

test('#1190 formats float noise at automatic precision', () => {
    expect(getNumberData({ value: 0.1 + 0.2 }).numberFormatted).toBe('0.3');
});

test.each([
    [1.4210854715202004e-14, undefined, '0.0000001', true],
    [1.4210854715202004e-14, 2, '0.01', true],
    [-1.4210854715202004e-14, undefined, '0', false],
    [1e21, 0, '1,000,000,000,000,000,000,000', false],
] as const)(
    '#1190 expands the exponent form %s at precision %s',
    (value, precision, expected, isValueTooSmall) => {
        const numberData = getNumberData({ value, precision });

        expect(numberData.numberFormatted).toBe(expected);
        expect(numberData.isValueTooSmall).toBe(isValueTooSmall);
    },
);

test.each([
    [1.4210854715202004e-14, '0.000000000000014210854715202004'],
    [-1e-7, '-0.0000001'],
    [1.5e-7, '0.00000015'],
    [1e21, '1000000000000000000000'],
    [1.5e21, '1500000000000000000000'],
    [-0, '0'],
    [12.5, '12.5'],
    [Number.NaN, null],
    [Number.POSITIVE_INFINITY, null],
] as const)('#1190 turns %s into the decimal text %s', (value, expected) => {
    expect(toDecimalText(value)).toBe(expected);
});

test.each([
    [1.005, 1.01],
    [-1.005, -1.01],
    [2.675, 2.68],
    [-2.675, -2.68],
    [3.015, 3.02],
    [0.125, 0.13],
    [1.004, 1],
    [0, 0],
] as const)('rounds money input %s half-up away from zero to %s', (value, expected) => {
    expect(roundHalfUp(value, MONEY_INPUT_PRECISION)).toBe(expected);
});

test('differs from Math.round only on half-way float values', () => {
    const legacyRoundMoney = (value: number) => Math.round(value * 100) / 100;

    expect(legacyRoundMoney(1.005)).toBe(1);
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(legacyRoundMoney(-1.005)).toBe(-1);
    expect(roundHalfUp(-1.005, 2)).toBe(-1.01);

    for (const value of [12.34, 33.333333, 66.666667, 0.1 + 0.2, 99.994, -7.126]) {
        expect(roundHalfUp(value, MONEY_INPUT_PRECISION)).toBe(legacyRoundMoney(value));
    }
});

test.each(['12.', '12,', '12.5', '12,5', '.', ','])(
    '#706 refuses the decimal separator in %s for a currency without fraction digits',
    raw => {
        expect(parseAmountInput(raw, 0)).toBeNull();
    },
);

test.each([
    ['12', 0, '12'],
    ['12.', 2, '12.'],
    ['12,', 2, '12.'],
    ['12.5', 2, '12.5'],
    ['12,5', 2, '12.5'],
    ['12.', null, '12.'],
] as const)('#706 keeps %s with %s fraction digits as %s', (raw, maxFractionDigits, expected) => {
    expect(parseAmountInput(raw, maxFractionDigits)).toBe(expected);
});

test.each([
    ['10.', '100.', '10.'],
    ['10.5', '100.', null],
    ['12.', '12', null],
    ['12,', '100.', '12.'],
    ['10.', '100,', '10.'],
    ['10', '100.', '10'],
] as const)(
    '#706 with no fraction digits, %s after the field held %s gives %s',
    (raw, previous, expected) => {
        expect(parseAmountInput(raw, 0, previous)).toBe(expected);
    },
);
