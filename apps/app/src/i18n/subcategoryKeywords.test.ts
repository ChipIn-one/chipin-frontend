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

describe('EXP-077 subcategory keywords', () => {
    test.each([...SUPPORTED_LOCALES])(
        'EXP-077: %s has non-empty keywords for every subcategory and no others',
        lng => {
            expect(GROUP_FILES[`./locales/${lng}/group.json`], `${lng}/group.json`).toBeDefined();
            const keywords = keywordsOf(lng);
            expect(keywords, `${lng} subcategoryKeywords`).toBeDefined();

            for (const subcategory of SUBCATEGORIES) {
                const value = keywords?.[subcategory];
                const words = (typeof value === 'string' ? value : '')
                    .split(',')
                    .map(word => word.trim())
                    .filter(Boolean);
                expect(words, `${lng} ${subcategory}`).not.toHaveLength(0);
            }
            expect(Object.keys(keywords ?? {}).sort()).toEqual([...SUBCATEGORIES].sort());
        },
    );

    test('EXP-077: brand names exist for exactly the known subcategories', () => {
        expect(Object.keys(EXPENSE_SUBCATEGORY_KEYWORDS).sort()).toEqual([...SUBCATEGORIES].sort());
    });
});
