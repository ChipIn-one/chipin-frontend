import { describe, expect, test } from 'vitest';

import { messages } from '../i18n/ui';

import {
    COMPARISON_CHECKED,
    COMPARISON_ROWS,
    COMPARISON_SOURCES,
    comparisonRows,
    formatCheckedDate,
} from './comparison';

// SITE-002, SITE-013 (#1048): the comparison rows, their sources and the check date.
describe('comparison', () => {
    test('SITE-013 the compact rows are price, ads, where it runs, currencies and settling up', () => {
        expect(comparisonRows(true)).toEqual([
            'price',
            'ads',
            'platforms',
            'currencies',
            'settling',
        ]);
        expect(comparisonRows(false)).toEqual(COMPARISON_ROWS.map(row => row.key));
        expect(comparisonRows(false)).toHaveLength(8);
    });

    test('SITE-002 the check date is one ISO day, written per language', () => {
        expect(COMPARISON_CHECKED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(formatCheckedDate('en')).toBe('1 December 2026');
        expect(formatCheckedDate('ru')).toMatch(/^1 декабря 2026/);
    });

    test('SITE-002 the sources are official https pages of ChipIn, Splitwise and Tricount', () => {
        expect(new Set(COMPARISON_SOURCES).size).toBe(COMPARISON_SOURCES.length);
        for (const source of COMPARISON_SOURCES) {
            const { protocol, hostname } = new URL(source);

            expect(protocol).toBe('https:');
            expect(hostname).toMatch(
                /^(?:chipin\.one|(?:www\.|kb\.)?splitwise\.com|(?:help\.)?tricount\.com|apps\.apple\.com)$/,
            );
        }
        // Only pages the fact check could read and quote (not the Tricount comparison or
        // multi-currency pages).
        expect(
            COMPARISON_SOURCES.filter(source => /comparisons|multi-currency/.test(source)),
        ).toEqual([]);
        const sourcesLine = messages('en').compare.sources;

        for (const host of ['chipin.one', 'splitwise.com', 'tricount.com']) {
            expect(sourcesLine).toContain(host);
        }
    });

    test('SITE-002 a cell without an official source is left out, never guessed', () => {
        // Splitwise's sign-up requirement has no official statement: shown as "Not stated".
        for (const locale of ['en', 'ru'] as const) {
            const { rows } = messages(locale).compare;

            expect('splitwise' in rows.signup).toBe(false);
            expect(Object.keys(rows)).toEqual(comparisonRows(false));
        }
    });
});
