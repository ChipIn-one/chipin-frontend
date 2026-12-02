import { describe, expect, test } from 'vitest';

import { getKeywordMatchFunction, normalizeSearchText } from './text';

const matchOf = (query: string, keywords: readonly string[]) =>
    getKeywordMatchFunction(query)?.(keywords) ?? null;

const matches = (query: string, keywords: readonly string[]) => matchOf(query, keywords) !== null;

describe('EXP-077 keyword matcher', () => {
    test('EXP-077: normalizes case, accents and ё', () => {
        expect(normalizeSearchText('Café CRÈME')).toBe('cafe creme');
        expect(normalizeSearchText('Ёлка')).toBe('елка');
    });

    test('EXP-077: ignores case, accents and ё on both sides', () => {
        expect(matches('CAFÉ', ['cafe'])).toBe(true);
        expect(matches('cafe', ['Café'])).toBe(true);
        expect(matches('заем', ['заём'])).toBe(true);
        expect(matches('заём', ['заем'])).toBe(true);
    });

    test('EXP-077: a query word matches the start of a keyword word', () => {
        expect(matches('capp', ['coffee, latte', 'cappuccino'])).toBe(true);
        expect(matches('кофе', ['кофе', 'латте'])).toBe(true);
        expect(matches('king', ['burger king'])).toBe(true);
        expect(matches('дог', ['хот-дог'])).toBe(true);
    });

    test('EXP-077: no match in the middle of a word', () => {
        expect(matches('press', ['espresso'])).toBe(false);
        expect(matches('atte', ['latte'])).toBe(false);
    });

    test('EXP-077: every query word must match some keyword word', () => {
        expect(matches('burger king', ['burger king'])).toBe(true);
        expect(matches('king burg', ['burger king'])).toBe(true);
        expect(matches('burger queen', ['burger king'])).toBe(false);
    });

    test('EXP-077: a query without words matches nothing', () => {
        expect(getKeywordMatchFunction('  ')).toBeNull();
        expect(getKeywordMatchFunction('+')).toBeNull();
        expect(matches('latte', [])).toBe(false);
    });

    test('EXP-077: all query words must match within one keyword, not across keywords', () => {
        expect(matches('dog food', ['hot dog', 'fast food'])).toBe(false);
        expect(matches('dog food', ['dog food'])).toBe(true);
        expect(matches('h&m', ['h&m'])).toBe(true);
        expect(matches('h&m', ['hot dog', 'mortgage'])).toBe(false);
    });

    test('EXP-078: a keyword equal to the whole query is exact, a word start is prefix', () => {
        expect(matchOf('uber', ['uber', 'bolt'])).toBe('exact');
        expect(matchOf('Ubér', ['uber'])).toBe('exact');
        expect(matchOf('uber', ['uber eats'])).toBe('prefix');
        expect(matchOf('ube', ['uber'])).toBe('prefix');
        expect(matchOf('uber eats', ['uber eats'])).toBe('exact');
        expect(matchOf('bolt', ['uber eats'])).toBeNull();
    });
});
