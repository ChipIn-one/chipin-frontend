import { describe, expect, test } from 'vitest';

import { frontmatterUpdatedAt, legalLastmod } from './sitemapLastmod';

const LEGAL_DIR = new URL('../content/legal/', import.meta.url);

describe('frontmatterUpdatedAt', () => {
    test.each([
        ['---\ntitle: "x"\nupdatedAt: 2026-11-28\n---\nBody', '2026-11-28'],
        ['---\r\nupdatedAt: "2026-09-10"\r\n---\r\n', '2026-09-10'],
        ['---\ntitle: x\n---\nupdatedAt: 2026-11-28\n', undefined],
        ['updatedAt: 2026-11-28\n', undefined],
        ['---\nupdatedAt: soon\n---\n', undefined],
    ])('%j is %s', (source, expected) => {
        expect(frontmatterUpdatedAt(source)).toBe(expected);
    });
});

describe('legalLastmod (#499)', () => {
    test('has a content date for every legal page of every locale, and nothing else', () => {
        const dates = legalLastmod(LEGAL_DIR);

        expect([...dates.keys()].sort()).toEqual([
            '/privacy',
            '/ru/privacy',
            '/ru/terms',
            '/terms',
        ]);
        for (const date of dates.values()) {
            expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }
    });
});
