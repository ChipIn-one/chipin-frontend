// #1038: app.chipin.one unfurls with the brand og card. The tags are static in index.html
// (crawlers do not run the SPA), EN for every reader, and match the site's home preview.
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

const read = (file: string): string => readFileSync(path.join(import.meta.dirname, file), 'utf8');
const head = new DOMParser().parseFromString(read('index.html'), 'text/html').head;
const siteMeta = JSON.parse(read('../site/src/i18n/locales/en/meta.json')) as {
    ogImageAlt: string;
    home: { title: string; description: string };
};

const IMAGE = 'https://chipin.one/og-image.png?v=2';

const meta = (key: 'property' | 'name', value: string): string[] =>
    [...head.querySelectorAll(`meta[${key}="${value}"]`)].map(
        element => element.getAttribute('content') ?? '',
    );

describe('index.html link preview', () => {
    test.each<[key: 'property' | 'name', value: string, content: string]>([
        ['property', 'og:type', 'website'],
        ['property', 'og:site_name', 'ChipIn'],
        ['property', 'og:title', siteMeta.home.title],
        ['property', 'og:description', siteMeta.home.description],
        ['property', 'og:image', IMAGE],
        ['property', 'og:image:width', '1200'],
        ['property', 'og:image:height', '630'],
        ['property', 'og:image:type', 'image/png'],
        ['property', 'og:image:alt', siteMeta.ogImageAlt],
        ['name', 'twitter:card', 'summary_large_image'],
        ['name', 'twitter:title', siteMeta.home.title],
        ['name', 'twitter:description', siteMeta.home.description],
        ['name', 'twitter:image', IMAGE],
        ['name', 'twitter:image:alt', siteMeta.ogImageAlt],
    ])('%s="%s" is "%s", exactly once', (key, value, content) => {
        expect(meta(key, value)).toEqual([content]);
    });

    test('the image is the og card the site serves (absolute https, 1200x630)', () => {
        const png = readFileSync(path.join(import.meta.dirname, '../site/public/og-image.png'));

        expect(new URL(IMAGE).protocol).toBe('https:');
        expect(png.readUInt32BE(16)).toBe(1200);
        expect(png.readUInt32BE(20)).toBe(630);
    });
});
