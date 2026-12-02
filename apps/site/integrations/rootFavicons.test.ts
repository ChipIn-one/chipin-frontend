import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test, vi } from 'vitest';

import {
    APPLE_TOUCH_ICON_SOURCE,
    emitRootFavicons,
    FAVICON_ICO_SOURCE,
    FAVICON_SVG_SOURCE,
    LOGO_PNG_SOURCE,
    ROOT_FAVICONS,
    rootFaviconsMiddleware,
} from './rootFavicons';

describe('rootFavicons (issue 859)', () => {
    const dirs: string[] = [];

    afterEach(() => {
        for (const dir of dirs.splice(0)) {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('the sources are the tokens SVG and the app ICO, and they exist', () => {
        expect(FAVICON_SVG_SOURCE).toMatch(/packages[/\\]tokens[/\\]assets[/\\]favicon\.svg$/);
        expect(FAVICON_ICO_SOURCE).toMatch(/apps[/\\]app[/\\]public[/\\]favicon\.ico$/);
        expect(existsSync(FAVICON_SVG_SOURCE)).toBe(true);
        expect(existsSync(FAVICON_ICO_SOURCE)).toBe(true);
    });

    // Issue 1150: BaseLayout declares `sizes="16x16 32x32 48x48"` for `/favicon.ico`.
    test('the ICO source has 16, 32 and 48 px entries', () => {
        const ico = readFileSync(FAVICON_ICO_SOURCE);
        const count = ico.readUInt16LE(4);
        // ICONDIR: reserved 0, type 1, count; then 16-byte entries from offset 6 (width byte 0 = 256).
        const sizes = Array.from({ length: count }, (_, index) => {
            const entry = 6 + index * 16;
            const width = ico.readUInt8(entry) || 256;
            const height = ico.readUInt8(entry + 1) || 256;

            return `${width}x${height}`;
        });

        expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
        expect(sizes).toEqual(expect.arrayContaining(['16x16', '32x32', '48x48']));
    });

    // Issue 1150: the apple touch icon is the app's 180x180 PNG.
    test('the apple touch icon source is the app 180x180 PNG', () => {
        const png = readFileSync(APPLE_TOUCH_ICON_SOURCE);

        expect(APPLE_TOUCH_ICON_SOURCE).toMatch(
            /apps[/\\]app[/\\]public[/\\]apple-touch-icon-180x180\.png$/,
        );
        expect(png.subarray(0, 8)).toEqual(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        );
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
    });

    // #499: the JSON-LD Organization logo needs a raster image of at least 112x112 px.
    test('the logo source is the app 512x512 PWA icon, a PNG', () => {
        const png = readFileSync(LOGO_PNG_SOURCE);

        expect(LOGO_PNG_SOURCE).toMatch(/apps[/\\]app[/\\]public[/\\]pwa-512x512\.png$/);
        expect(png.subarray(0, 8)).toEqual(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        );
        expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR');
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 512]);
    });

    test('emitRootFavicons writes byte copies of every source', () => {
        const dir = mkdtempSync(join(tmpdir(), 'root-favicons-'));

        dirs.push(dir);
        emitRootFavicons(dir);
        expect(ROOT_FAVICONS.map(({ file }) => file)).toEqual([
            'favicon.svg',
            'favicon.ico',
            'apple-touch-icon-180x180.png',
            'logo.png',
        ]);
        for (const { file, source } of ROOT_FAVICONS) {
            expect([file, readFileSync(join(dir, file)).equals(readFileSync(source))]).toEqual([
                file,
                true,
            ]);
        }
    });

    const serve = (url: string) => {
        const headers: Record<string, string> = {};
        let body: Buffer | undefined;
        const response = {
            setHeader: (name: string, value: string) => {
                headers[name] = value;
            },
            end: (chunk: Buffer) => {
                body = chunk;
            },
        } as unknown as ServerResponse;
        const next = vi.fn();

        rootFaviconsMiddleware({ url } as IncomingMessage, response, next);
        return { headers, body, next };
    };

    test.each([
        ['/favicon.svg', 'image/svg+xml'],
        ['/favicon.svg?v=1', 'image/svg+xml'],
        ['/favicon.ico', 'image/x-icon'],
        ['/apple-touch-icon-180x180.png', 'image/png'],
        ['/logo.png', 'image/png'],
    ])('the dev middleware serves %s as %s', (url, contentType) => {
        const { headers, body, next } = serve(url);
        const path = url.split('?')[0];
        const favicon = ROOT_FAVICONS.find(({ file }) => `/${file}` === path);

        expect(next).not.toHaveBeenCalled();
        expect(headers['Content-Type']).toBe(contentType);
        expect(favicon && body?.equals(readFileSync(favicon.source))).toBe(true);
    });

    test.each([
        '/',
        '/favicon.png',
        '/_astro/favicon.Ab12Cd34.svg',
        '/ru/favicon.svg',
        '/ru/logo.png',
        '/apple-touch-icon.png',
    ])('the dev middleware passes %s on', url => {
        const { headers, body, next } = serve(url);

        expect(next).toHaveBeenCalledOnce();
        expect(headers).toEqual({});
        expect(body).toBeUndefined();
    });
});
