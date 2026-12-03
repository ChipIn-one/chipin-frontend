import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { CONTACT_EMAILS } from './src/lib/siteLinks';

// #1152: /.well-known/security.txt (RFC 9116), served from public/ as a static file.
const SECURITY_TXT = fileURLToPath(new URL('./public/.well-known/security.txt', import.meta.url));
const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_MS = 366 * DAY_MS;
/** CI fails this long before `Expires`, so the file is renewed before it goes stale. */
const RENEWAL_LEAD_MS = 30 * DAY_MS;

const fields = (text: string): [string, string][] =>
    text
        .split('\n')
        .filter(line => line.trim() !== '' && !line.startsWith('#'))
        .map(line => {
            const index = line.indexOf(':');
            return [line.slice(0, index), line.slice(index + 1).trim()];
        });

describe('public/.well-known/security.txt', () => {
    const text = existsSync(SECURITY_TXT) ? readFileSync(SECURITY_TXT, 'utf8') : '';
    const values = (name: string) =>
        fields(text)
            .filter(([field]) => field === name)
            .map(([, value]) => value);

    test('SITE-052 names the security address as its only Contact', () => {
        expect(existsSync(SECURITY_TXT)).toBe(true);
        expect(values('Contact')).toEqual([`mailto:${CONTACT_EMAILS.security}`]);
    });

    test('SITE-052 has one Expires date in ISO 8601 UTC, at least 30 days and at most a year ahead', () => {
        const expires = values('Expires');

        expect(expires).toHaveLength(1);
        expect(expires[0]).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/);

        // Fails 30 days before the date: renew the file (RFC 9116 §2.5.5 recommends under a year).
        const remaining = Date.parse(expires[0] ?? '') - Date.now();
        expect(remaining).toBeGreaterThan(RENEWAL_LEAD_MS);
        expect(remaining).toBeLessThanOrEqual(YEAR_MS);
    });

    test('SITE-052 names its canonical URL and the site languages', () => {
        expect(values('Canonical')).toEqual(['https://chipin.one/.well-known/security.txt']);
        expect(values('Preferred-Languages')).toEqual(['en, ru']);
    });

    test('has only RFC 9116 fields', () => {
        const known = [
            'Acknowledgments',
            'Canonical',
            'Contact',
            'Encryption',
            'Expires',
            'Hiring',
            'Policy',
            'Preferred-Languages',
        ];
        expect(
            fields(text)
                .map(([field]) => field)
                .filter(field => !known.includes(field)),
        ).toEqual([]);
    });
});
