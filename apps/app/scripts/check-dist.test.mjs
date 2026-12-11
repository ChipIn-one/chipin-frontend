import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { ASSET_LINK_SITES, checkDist } from './check-dist.mjs';

const HANDLE_ALL_URLS = 'delegate_permission/common.handle_all_urls';
const ICONS = ['pwa-192x192.png', 'favicon.svg'];

const validManifest = () => ({
    name: 'ChipIn',
    short_name: 'ChipIn',
    start_url: '/',
    scope: '/',
    id: '/',
    display: 'standalone',
    icons: ICONS.map(file => ({ src: `/${file}?v=2`, sizes: 'any' })),
});

const assetLinks = sites =>
    sites.map(site => ({ relation: [HANDLE_ALL_URLS], target: { namespace: 'web', site } }));

let dir = '';

const write = (file, content) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(
        path.join(dir, file),
        typeof content === 'string' ? content : JSON.stringify(content),
    );
};

// A fixture dist as `vite build` writes it.
beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'chipin-dist-'));
    write('index.html', '<!doctype html>');
    write('sw.js', '');
    write('manifest.webmanifest', validManifest());
    write('.well-known/assetlinks.json', assetLinks([...ASSET_LINK_SITES].reverse()));
    ICONS.forEach(file => write(file, ''));
});

afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
});

test('passes a complete dist (#1336)', () => {
    expect(checkDist(dir)).toEqual([]);
});

describe('the files the build must and must not write (04-5b)', () => {
    test.each(['sw.js', 'index.html', 'manifest.webmanifest', '.well-known/assetlinks.json'])(
        'fails a dist without %s',
        file => {
            rmSync(path.join(dir, file));
            expect(checkDist(dir)).toEqual([expect.stringContaining(file)]);
        },
    );

    test.each(['robots.txt', 'sitemap.xml'])('fails a dist with %s (the site serves it)', file => {
        write(file, '');
        expect(checkDist(dir)).toEqual([expect.stringContaining(file)]);
    });
});

describe('manifest.webmanifest (#1336)', () => {
    test('fails a manifest that is not JSON', () => {
        write('manifest.webmanifest', '{"name": "ChipIn",');
        expect(checkDist(dir)).toEqual([
            expect.stringMatching(/manifest\.webmanifest.*valid JSON/),
        ]);
    });

    test('fails a manifest that is not an object', () => {
        write('manifest.webmanifest', []);
        expect(checkDist(dir)).toEqual(['manifest.webmanifest is not a JSON object.']);
    });

    test.each(['name', 'short_name', 'start_url', 'scope', 'id', 'display'])(
        'fails a manifest without %s',
        key => {
            write('manifest.webmanifest', { ...validManifest(), [key]: '' });
            expect(checkDist(dir)).toEqual([`manifest.webmanifest has no "${key}".`]);
        },
    );

    test.each([[undefined], [[]]])('fails a manifest with icons %j', icons => {
        write('manifest.webmanifest', { ...validManifest(), icons });
        expect(checkDist(dir)).toEqual(['manifest.webmanifest has no icons.']);
    });

    test('fails an icon without src', () => {
        write('manifest.webmanifest', { ...validManifest(), icons: [{ sizes: 'any' }] });
        expect(checkDist(dir)).toEqual(['manifest.webmanifest has an icon without "src".']);
    });

    test('fails an icon whose file is not in dist (the ?v= suffix is not part of the file)', () => {
        rmSync(path.join(dir, 'pwa-192x192.png'));
        expect(checkDist(dir)).toEqual([
            'manifest.webmanifest icon /pwa-192x192.png?v=2 has no file pwa-192x192.png in dist.',
        ]);
    });
});

describe('.well-known/assetlinks.json (04-4a2, #1336)', () => {
    test('fails an assetlinks file that is not JSON', () => {
        write('.well-known/assetlinks.json', '[{');
        expect(checkDist(dir)).toEqual([expect.stringMatching(/assetlinks\.json.*valid JSON/)]);
    });

    test('fails an assetlinks file that is not an array', () => {
        write('.well-known/assetlinks.json', {});
        expect(checkDist(dir)).toEqual(['.well-known/assetlinks.json is not a JSON array.']);
    });

    test('fails an entry without the handle_all_urls relation', () => {
        const links = assetLinks(ASSET_LINK_SITES);
        links[0].relation = [];
        write('.well-known/assetlinks.json', links);
        expect(checkDist(dir)).toEqual([expect.stringContaining(HANDLE_ALL_URLS)]);
    });

    // The TWA statement of android/twa/README.md step 7; scripts/assetlinks.test.mjs checks it.
    test('passes an extra android_app statement', () => {
        write('.well-known/assetlinks.json', [
            ...assetLinks(ASSET_LINK_SITES),
            {
                relation: [HANDLE_ALL_URLS],
                target: {
                    namespace: 'android_app',
                    package_name: 'one.chipin.app',
                    sha256_cert_fingerprints: ['AA:BB'],
                },
            },
        ]);
        expect(checkDist(dir)).toEqual([]);
    });

    test('fails an android_app statement without the handle_all_urls relation', () => {
        write('.well-known/assetlinks.json', [
            ...assetLinks(ASSET_LINK_SITES),
            { relation: [], target: { namespace: 'android_app', package_name: 'one.chipin.app' } },
        ]);
        expect(checkDist(dir)).toEqual([expect.stringContaining(HANDLE_ALL_URLS)]);
    });

    test.each([
        ['no target', { relation: [HANDLE_ALL_URLS] }],
        ['an ios_app target', { relation: [HANDLE_ALL_URLS], target: { namespace: 'ios_app' } }],
        [
            'a web target without a site',
            { relation: [HANDLE_ALL_URLS], target: { namespace: 'web' } },
        ],
    ])('fails an entry with %s', (_name, entry) => {
        write('.well-known/assetlinks.json', [...assetLinks(ASSET_LINK_SITES), entry]);
        expect(checkDist(dir)).toEqual([expect.stringContaining('web/android_app target')]);
    });

    test('fails a missing host', () => {
        write('.well-known/assetlinks.json', assetLinks(ASSET_LINK_SITES.slice(1)));
        expect(checkDist(dir)).toEqual([
            expect.stringMatching(/assetlinks\.json lists .*expected/),
        ]);
    });

    test('fails an extra host', () => {
        write('.well-known/assetlinks.json', assetLinks([...ASSET_LINK_SITES, 'https://x.test']));
        expect(checkDist(dir)).toEqual([
            expect.stringMatching(/assetlinks\.json lists .*expected/),
        ]);
    });
});
