// Tables adapted from syllik/Zero-Touch-DCA src/lib/format/round-decimal.test.ts,
// source-decimal.test.ts and display.test.ts (proprietary; owner-authorized cross-project reuse,
// 2026-11-02).
import { describe, expect, test } from 'vitest';

import {
    formatDecimalAmount,
    hasDecimalFraction,
    isRoundedZero,
    roundDecimalHalfUp,
    shortenDecimal,
    splitSourceDecimal,
} from './decimalDisplay';

describe('roundDecimalHalfUp', () => {
    test.each([
        ['9.995', '10', '00'],
        ['99.995', '100', '00'],
        ['0.995', '1', '00'],
    ])('carries %s across the decimal point', (raw, integer, fraction) => {
        expect(roundDecimalHalfUp(raw, 2)).toEqual({ negative: false, integer, fraction });
    });

    test.each([
        ['1.234', 2, false, '1', '23'],
        ['1.235', 2, false, '1', '24'],
        ['-1.235', 2, true, '1', '24'],
        ['5.5', 0, false, '6', ''],
        ['0.000000005', 8, false, '0', '00000001'],
    ] as const)(
        'rounds %s at %s half away from zero',
        (raw, places, negative, integer, fraction) => {
            expect(roundDecimalHalfUp(raw, places)).toEqual({ negative, integer, fraction });
        },
    );

    test.each(['-0.004', '-0', '-0.00000000'])('never returns a negative zero for %s', raw => {
        expect(roundDecimalHalfUp(raw, 2)).toEqual({
            negative: false,
            integer: '0',
            fraction: '00',
        });
    });

    test.each([
        ['5', 2, '5', '00'],
        ['007.5', 1, '7', '5'],
    ] as const)(
        'pads the fraction and drops leading zeros of %s',
        (raw, places, integer, fraction) => {
            expect(roundDecimalHalfUp(raw, places)).toEqual({ negative: false, integer, fraction });
        },
    );

    test('keeps every digit of very long integers', () => {
        expect(roundDecimalHalfUp('123456789012345678901234567890.5', 0)?.integer).toBe(
            '123456789012345678901234567891',
        );
    });

    test.each(['1.2E-7', '1,5', ' 1', '', '.5', '1.', '+1', 'abc'])('rejects %s', raw => {
        expect(roundDecimalHalfUp(raw, 2)).toBeNull();
    });

    test.each([-1, 1.5])('rejects the places %s', places => {
        expect(roundDecimalHalfUp('1.5', places)).toBeNull();
    });
});

describe('isRoundedZero', () => {
    test('is true only when every digit rounds to zero', () => {
        const below = roundDecimalHalfUp('0.001', 2);
        const half = roundDecimalHalfUp('0.005', 2);

        expect(below && isRoundedZero(below)).toBe(true);
        expect(half && isRoundedZero(half)).toBe(false);
    });
});

describe('splitSourceDecimal', () => {
    test.each([
        ['12.340000', '12.34', '0000'],
        ['1500.00', '1,500', '.00'],
        ['1500', '1,500', ''],
        ['0.0', '0', '.0'],
        ['0.00000012', '0.00000012', ''],
    ])('splits %s into %s and dimmed %s', (raw, significant, dimmed) => {
        expect(splitSourceDecimal(raw)).toEqual({ sign: '', significant, dimmed });
    });

    test('groups the integer part and keeps the sign', () => {
        expect(splitSourceDecimal('-1234567.5')).toEqual({
            sign: '-',
            significant: '1,234,567.5',
            dimmed: '',
        });
        expect(splitSourceDecimal('100000.123456789012345678')?.significant).toBe(
            '100,000.123456789012345678',
        );
    });

    test.each(['1.2E-7', '1,5', ' 1', '', '.5', '1.', '+1'])('rejects %s', raw => {
        expect(splitSourceDecimal(raw)).toBeNull();
    });

    test('keeps every source digit, in order', () => {
        const raw = '9223372036854775807.000100';
        const parts = splitSourceDecimal(raw);

        expect(`${parts?.sign}${parts?.significant}${parts?.dimmed}`.replace(/,/g, '')).toBe(raw);
    });
});

describe('shortenDecimal', () => {
    test.each([
        ['999', ''],
        ['0', '99'],
    ])('does not shorten %s.%s', (integer, fraction) => {
        expect(shortenDecimal(integer, fraction)).toBeNull();
    });

    test.each([
        ['1000', '', '1.00', 'K'],
        ['1004', '995', '1.00', 'K'],
        ['128050', '', '128.05', 'K'],
        ['999995', '', '1.00', 'M'],
        ['999999', '995', '1.00', 'M'],
        ['3400000000', '', '3.40', 'B'],
        ['1000000000000', '', '1.00', 'T'],
        ['999999999999995', '', '1.00', 'Q'],
        ['1000000000000000', '', '1.00', 'Q'],
        ['1000000000000000000', '', '1000.00', 'Q'],
    ])('shortens %s.%s once to %s%s', (integer, fraction, digits, letter) => {
        expect(shortenDecimal(integer, fraction)).toEqual({ digits, letter });
    });
});

describe('hasDecimalFraction', () => {
    test.each([
        ['12', false],
        ['12.0000', false],
        ['12.5000', true],
        ['-0.0001', true],
        ['abc', false],
    ] as const)('%s has a fraction: %s', (raw, expected) => {
        expect(hasDecimalFraction(raw)).toBe(expected);
    });
});

describe('formatDecimalAmount', () => {
    const format = (text: string, options: Parameters<typeof formatDecimalAmount>[1] = {}) =>
        formatDecimalAmount(text, options);

    test.each([
        ['0', 2, '0', '0.00'],
        ['12.5', 2, '12.5', '12.50'],
        ['-12.5', 2, '-12.5', '-12.50'],
        ['9.995', 2, '10', '10.00'],
        ['-2.675', 2, '-2.68', '-2.68'],
        ['1234567', 0, '1,234,567', '1234567'],
        ['-1234567.5', 0, '-1,234,568', '-1234568'],
        ['85.5000', 2, '85.5', '85.50'],
    ] as const)('formats %s at %s as %s', (text, precision, formatted, numberString) => {
        const data = format(text, { precision });

        expect(data?.numberFormatted).toBe(formatted);
        expect(data?.numberString).toBe(numberString);
        expect(data?.isValueTooSmall).toBe(false);
    });

    test('keeps every digit of a huge decimal string', () => {
        const data = format('123456789012345678901234567890.5', { precision: 0 });

        expect(data?.numberString).toBe('123456789012345678901234567891');
        expect(data?.numberFormatted).toBe('123,456,789,012,345,678,901,234,567,891');
    });

    test.each([
        ['12.5', 2, '12.5', '0'],
        ['12', 2, '12.', '00'],
        ['0', 2, '0.', '00'],
        ['1234.5', 2, '1,234.5', '0'],
        ['12.345', 3, '12.345', ''],
        ['12', 0, '12', ''],
    ] as const)('splits trailing zeros of %s at %s', (text, precision, numberPart, zerosPart) => {
        const data = format(text, { precision, isZeros: true });

        expect(data?.numberPart).toBe(numberPart);
        expect(data?.zerosPart).toBe(zerosPart);
        expect(data?.numberFormatted).toBe(`${numberPart}${zerosPart}`);
    });

    test.each([
        ['0', {}, 0, '0'],
        ['0', { isExternal: true }, 2, '0'],
        ['1234.5', {}, 0, '1,235'],
        ['-1234.5', {}, 0, '-1,235'],
        ['100', {}, 2, '100'],
        ['123.456', {}, 2, '123.46'],
        ['99.99999', {}, 4, '100'],
        ['1.2345', {}, 4, '1.2345'],
        ['0.01', {}, 4, '0.01'],
        ['0.009', {}, 7, '0.009'],
        ['-0.009', {}, 7, '-0.009'],
        ['5', { isInteractive: true }, 7, '5'],
        ['5', { isExternal: true }, 2, '5'],
        ['5.12345', { isExternal: true, isPrice: true }, 4, '5.1235'],
        ['0', { isExternal: true, isPrice: true }, 2, '0'],
        ['12.9', { isInteger: true }, 0, '13'],
        ['5000', { isInteractive: true }, 0, '5,000'],
    ] as const)(
        'picks the precision of %s %o on the exact value',
        (text, options, precision, formatted) => {
            const data = format(text, options);

            expect(data?.precision).toBe(precision);
            expect(data?.numberFormatted).toBe(formatted);
        },
    );

    test('lets an explicit precision win', () => {
        expect(format('1234.5678', { precision: 2 })?.numberFormatted).toBe('1,234.57');
    });

    test.each([
        ['0.5', 0, '1', false],
        ['0.4', 0, '1', true],
        ['0.005', 2, '0.01', false],
        ['0.0049', 2, '0.01', true],
        ['0.0001', 2, '0.01', true],
        ['0.00000005', 7, '0.0000001', false],
        ['0.00000004', 7, '0.0000001', true],
    ] as const)(
        'marks %s at %s too small only when it rounds to zero',
        (text, precision, formatted, isValueTooSmall) => {
            const data = format(text, { precision });

            expect(data?.numberFormatted).toBe(formatted);
            expect(data?.isValueTooSmall).toBe(isValueTooSmall);
        },
    );

    test('shows the step for a too-small value', () => {
        expect(format('0.4', { precision: 0 })).toMatchObject({
            numberString: '1',
            minPrecisionAmount: '1',
        });
        expect(format('0.0049', { precision: 2 })).toMatchObject({
            numberString: '0.01',
            minPrecisionAmount: '0.01',
        });
        expect(format('0.00000001', {})).toMatchObject({
            precision: 7,
            numberFormatted: '0.0000001',
            minPrecisionAmount: '0.0000001',
            isValueTooSmall: true,
        });
    });

    test.each([
        ['-0.004', 2],
        ['-0.4', 0],
    ] as const)('never marks the negative %s at %s too small: it reads 0', (text, precision) => {
        const data = format(text, { precision });

        expect(data?.isValueTooSmall).toBe(false);
        expect(data?.numberFormatted).toBe('0');
        expect(data?.numberString).toBe(precision ? '0.00' : '0');
    });

    test.each([
        ['999.99', 2, '999.99'],
        ['500', 2, '500'],
        ['999.995', 2, '1.00K'],
        ['1000', 2, '1.00K'],
        ['1004.995', 2, '1.01K'],
        ['1234', 2, '1.23K'],
        ['1234.5', 0, '1.24K'],
        ['2675', 2, '2.68K'],
        ['128050', 2, '128.05K'],
        ['1260000', 2, '1.26M'],
        ['999995', 0, '1.00M'],
        ['999999.995', 2, '1.00M'],
        ['3400000000', 2, '3.40B'],
        ['1000000000000', 0, '1.00T'],
        ['1000000000000000', 0, '1.00Q'],
        ['999999999999995', 0, '1.00Q'],
        ['1000000000000000000', 0, '1000.00Q'],
        ['0001000', 2, '1.00K'],
        ['1260000.00000000', 2, '1.26M'],
        ['0.00000000', 2, '0'],
        ['-1260000', 2, '-1,260,000'],
    ] as const)('shortens %s at %s with a single rounding to %s', (text, precision, formatted) => {
        const data = format(text, { precision, isKMB: true });

        expect(data?.numberFormatted).toBe(formatted);
        expect(data?.numberPart).toBe(formatted);
        expect(data?.zerosPart).toBe('');
    });

    test('keeps the rounded value in numberString when shortened', () => {
        expect(format('1234.5', { precision: 0, isKMB: true })?.numberString).toBe('1235');
    });

    test.each(['1.2E-7', '1,5', ' 1', '', '.5', '1.', '+1', 'abc', 'NaN'])('rejects %s', text => {
        expect(format(text)).toBeNull();
    });

    test.each([-1, 1.5])('rejects the precision %s', precision => {
        expect(format('1.5', { precision })).toBeNull();
    });
});
