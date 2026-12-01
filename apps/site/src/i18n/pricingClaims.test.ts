import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { SUPPORTED_LOCALES } from './locales';

// #499 (owner decision 2026-11-29): no "free forever" pricing claim on any public surface. Where a
// pricing word is needed the copy says plain "Free" / «Бесплатно».
const FOREVER =
    /forever|for life|lifetime|always free|permanently free|completely free|навсегда|всегда бесплатн|бесплатно всегда/i;

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

const SOURCES = [
    '../../public/llms.txt',
    '../lib/structuredData.ts',
    ...SUPPORTED_LOCALES.flatMap(locale =>
        ['landing', 'meta', 'shared', 'compare', 'useCases'].map(
            file => `./locales/${locale}/${file}.json`,
        ),
    ),
    ...SUPPORTED_LOCALES.map(locale => `../../../app/src/i18n/locales/${locale}/landing.json`),
];

describe('pricing claims (#499)', () => {
    test.each(SOURCES)('%s makes no "free forever" claim', path => {
        expect(read(path)).not.toMatch(FOREVER);
    });
});
