import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { SUPPORTED_LOCALES } from '../i18n/locales';

import { CONTACT_EMAILS } from './siteLinks';

// #1152: the Privacy Policy names the same privacy address as the footer (the built page's mailto
// link is checked in legalParity.test.ts).
describe('contact addresses', () => {
    test.each(SUPPORTED_LOCALES)(
        'SITE-051 the %s Privacy Policy sends data and deletion requests to the privacy address',
        locale => {
            const source = readFileSync(
                new URL(`../content/legal/${locale}/privacy.md`, import.meta.url),
                'utf8',
            );
            const emails = [...source.matchAll(/\]\(mailto:([^)\s]+)\)/g)].map(match => match[1]);

            expect(emails).toEqual([CONTACT_EMAILS.privacy]);
        },
    );

    test('every address is on chipin.one', () => {
        for (const email of Object.values(CONTACT_EMAILS)) {
            expect(email).toMatch(/^[a-z]+@chipin\.one$/);
        }
    });
});
