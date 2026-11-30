import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

// #940: the social preview BaseLayout links on every page (og:image, twitter:image). Social
// networks expect 1200x630 and reject or crop large files; the limit here is 300 KB.
const PNG = readFileSync(new URL('../../public/og-image.png', import.meta.url));
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const SVG = read('./og-image.svg');
const BANNERS = '../../../../packages/tokens/assets/banners/';
const LOGO = read('../../../../packages/tokens/assets/logo.svg');

const skews = (source: string): string[] =>
    [...source.matchAll(/transform="([^"]*skewX[^"]*)"/g)].map(match => match[1] ?? '');
// The pill paths of the marks: the skewed groups only, not the outlined text.
const markPaths = (source: string): string[] =>
    [...source.matchAll(/<g transform="[^"]*skewX[^"]*"[^>]*>([\s\S]*?)<\/g>/g)].flatMap(group =>
        [...(group[1] ?? '').matchAll(/<path[^>]*\sd="([^"]+)"/g)].map(match => match[1] ?? ''),
    );
const pathData = (source: string, id: string): string =>
    new RegExp(`<path id="${id}" [^>]*\\sd="([^"]+)"`).exec(source)?.[1] ?? '';

describe('og-image.png', () => {
    test('is a 1200x630 PNG under 300 KB', () => {
        expect(PNG.subarray(0, 8)).toEqual(SIGNATURE);
        // The first chunk is IHDR: length (4), type (4), then width and height, big-endian.
        expect(PNG.subarray(12, 16).toString('ascii')).toBe('IHDR');
        expect(PNG.readUInt32BE(16)).toBe(1200);
        expect(PNG.readUInt32BE(20)).toBe(630);
        expect(PNG.length).toBeLessThan(300 * 1024);
    });

    // #1037: one source of geometry: the lockup mark and the watermark redraw logo.svg.
    test('the source SVG draws the marks with the paths and the skew of logo.svg', () => {
        expect(markPaths(LOGO)).toHaveLength(3);
        expect(skews(LOGO)).toHaveLength(1);
        expect(skews(SVG)).toEqual([...skews(LOGO), ...skews(LOGO)]);
        expect(markPaths(SVG)).toEqual([...markPaths(LOGO), ...markPaths(LOGO)]);
    });

    // #1043, #1085: lockup B, outlined so every OS renders it the same; the image shows only
    // "win-win" (no trailing dot), never "Chip in".
    test('#1043: the text is outlined paths, without "Chip in"', () => {
        expect(SVG).not.toMatch(/<text|<tspan|font-family/);
        expect(SVG).not.toMatch(/chip in/i);
        expect(SVG).not.toMatch(/win-win\./);
        expect(SVG).toMatch(/"win-win" Inter SemiBold/);
        for (const id of ['chip', 'in', 'tagline']) {
            expect(pathData(SVG, id), id).toMatch(/^M/);
        }
    });

    // The colour roles and the tagline position (#1085) are checked for every banner in tokens.test.ts.
    test('#1043: the source is the og-light banner of @chipin/tokens, byte for byte', () => {
        expect(SVG).toBe(read(`${BANNERS}og-light.svg`));
        expect(PNG.equals(readFileSync(new URL(`${BANNERS}og-light.png`, import.meta.url)))).toBe(
            true,
        );
    });
});
