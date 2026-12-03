import { expect, test } from 'vitest';

import { formatDecimalAmount } from 'shared/money';

import { parseAmountInput, toDecimalText } from './numbers';

test.each([
    [1.4210854715202004e-14, undefined, '0.0000001', true],
    [1.4210854715202004e-14, 2, '0.01', true],
    [-1.4210854715202004e-14, undefined, '0', false],
    [1e21, 0, '1,000,000,000,000,000,000,000', false],
] as const)(
    '#1190 expands the exponent form %s at precision %s',
    (value, precision, expected, isValueTooSmall) => {
        // The `Amount` value path: the decimal text of the number, then the decimal engine.
        const numberData = formatDecimalAmount(toDecimalText(value) ?? '', { precision });

        expect(numberData?.numberFormatted).toBe(expected);
        expect(numberData?.isValueTooSmall).toBe(isValueTooSmall);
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
