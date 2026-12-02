// EXP-077: every supported locale has translated search keywords for every subcategory, and no
// keyword entry names an unknown subcategory. The JSON files are read directly, not through i18next.
import { describe, expect, test } from 'vitest';

import { EXPENSE_CATEGORIES, EXPENSE_SUBCATEGORY_KEYWORDS } from 'constants/category';
import { SUPPORTED_LOCALES } from 'constants/locales';

// Keys `./locales/<lng>/group.json`.
const GROUP_FILES = import.meta.glob<unknown>('./locales/*/group.json', {
    eager: true,
    import: 'default',
});

const SUBCATEGORIES: string[] = Object.values(EXPENSE_CATEGORIES).flatMap(category => [
    ...category.subcategories,
]);

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** `expenses.modal.subcategoryKeywords` of a locale's `group.json`, or `undefined`. */
const keywordsOf = (lng: string): Record<string, unknown> | undefined => {
    let node: unknown = GROUP_FILES[`./locales/${lng}/group.json`];

    for (const key of ['expenses', 'modal', 'subcategoryKeywords']) {
        node = isObject(node) ? node[key] : undefined;
    }
    return isObject(node) ? node : undefined;
};

const MIN_KEYWORDS = 8;

/**
 * A keyword as the search sees it (`normalizeSearchText` in `helpers/text`, which this layer may not
 * import): lower case, `ё` as `е`, no accents, words joined by one space ("Wi-Fi" → "wi fi").
 */
const normalizeKeyword = (keyword: string): string =>
    keyword
        .toLowerCase()
        .replace(/ё/g, 'е')
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
        .join(' ');

const splitKeywords = (value: unknown): string[] =>
    (typeof value === 'string' ? value : '')
        .split(',')
        .map(word => word.trim())
        .filter(Boolean);

/** Normalized keyword → the subcategories that list it. */
const ownersOf = (lists: Iterable<[string, readonly string[]]>): Map<string, Set<string>> => {
    const owners = new Map<string, Set<string>>();

    for (const [subcategory, keywords] of lists) {
        for (const keyword of keywords) {
            const key = normalizeKeyword(keyword);
            owners.set(key, (owners.get(key) ?? new Set()).add(subcategory));
        }
    }
    return owners;
};

/** `keyword: a, b` for every keyword more than one subcategory lists. */
const shared = (owners: Map<string, Set<string>>): string[] =>
    [...owners]
        .filter(([, subcategories]) => subcategories.size > 1)
        .map(([keyword, subcategories]) => `${keyword}: ${[...subcategories].join(', ')}`);

const BRAND_LISTS: [string, readonly string[]][] = Object.entries(EXPENSE_SUBCATEGORY_KEYWORDS);

describe('EXP-077 subcategory keywords', () => {
    test.each([...SUPPORTED_LOCALES])(
        'EXP-077: %s has non-empty keywords for every subcategory and no others',
        lng => {
            expect(GROUP_FILES[`./locales/${lng}/group.json`], `${lng}/group.json`).toBeDefined();
            const keywords = keywordsOf(lng);
            expect(keywords, `${lng} subcategoryKeywords`).toBeDefined();

            for (const subcategory of SUBCATEGORIES) {
                expect(
                    splitKeywords(keywords?.[subcategory]).length,
                    `${lng} ${subcategory}`,
                ).toBeGreaterThanOrEqual(MIN_KEYWORDS);
            }
            expect(Object.keys(keywords ?? {}).sort()).toEqual([...SUBCATEGORIES].sort());
        },
    );

    test.each([...SUPPORTED_LOCALES])(
        "EXP-077: %s lists no keyword under two subcategories, nor another one's brand",
        lng => {
            const keywords = keywordsOf(lng) ?? {};
            const localeLists: [string, string[]][] = SUBCATEGORIES.map(subcategory => [
                subcategory,
                splitKeywords(keywords[subcategory]),
            ]);

            expect(shared(ownersOf(localeLists))).toEqual([]);
            expect(shared(ownersOf([...localeLists, ...BRAND_LISTS]))).toEqual([]);
        },
    );

    test('EXP-077: brand names exist for exactly the known subcategories, each under one', () => {
        expect(Object.keys(EXPENSE_SUBCATEGORY_KEYWORDS).sort()).toEqual([...SUBCATEGORIES].sort());
        expect(shared(ownersOf(BRAND_LISTS))).toEqual([]);
    });
});
