// Spec 04 §2.11 (04-2d): the table of the VitePWA options and the common options.
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { BRAND_COLORS } from '@chipin/tokens/theme';
import { describe, expect, test } from 'vitest';

import { APP_SHELL, buildPwaOptions, PWA_ICON_VERSION, versionedIconUrl } from './pwa.config.ts';
import { PWA_FAVICON_SIZES } from './pwa-assets.config.ts';
import { PRIVATE_SPA_NAVIGATION_ALLOWLIST } from './scripts/private-spa-navigation.ts';

const options = buildPwaOptions({ appName: 'ChipIn' });
const { manifest, workbox } = options;
const indexHtml = readFileSync(path.join(import.meta.dirname, 'index.html'), 'utf8');
const manifestIconSources = ((manifest && manifest.icons) || []).map(icon => icon.src);

describe('buildPwaOptions: the table of spec 04 §2.11', () => {
    test('the worker is dist/sw.js at /sw.js with scope /', () => {
        expect(options.outDir).toBe('dist');
        expect(options.buildBase).toBe('/');
        expect(options.scope).toBe('/');
        expect(options.filename).toBe('sw.js');
        expect(options.strategies).toBeUndefined();
        expect(options.srcDir).toBeUndefined();
    });

    test('the manifest is /manifest.webmanifest with start_url, scope and id /', () => {
        expect(options.manifestFilename).toBe('manifest.webmanifest');
        expect(manifest).toMatchObject({ start_url: '/', scope: '/', id: '/' });
    });

    test('the manifest colors are BRAND_COLORS of @chipin/tokens (D23/D31)', () => {
        expect(manifest).toMatchObject({
            theme_color: BRAND_COLORS.pwaThemeColor,
            background_color: BRAND_COLORS.pwaBackgroundColor,
        });
    });

    test('the manifest colors keep the values shipped before 05-2b (owner decision 2026-11-20)', () => {
        // A token edit must be deliberate: the design system sets the PWA colours later.
        expect(BRAND_COLORS.pwaThemeColor).toBe('#3e9b4f');
        expect(BRAND_COLORS.pwaBackgroundColor).toBe('#ffffff');
    });

    test('the manifest keeps its name and icons', () => {
        expect(manifest).toMatchObject({
            name: 'ChipIn',
            short_name: 'ChipIn',
            description: 'Chip in, win-win.',
            display: 'standalone',
        });
        expect(buildPwaOptions({ appName: 'ChipIn DEV' }).manifest).toMatchObject({
            name: 'ChipIn DEV',
            short_name: 'ChipIn DEV',
        });
        expect(manifest && manifest.icons?.map(icon => icon.src)).toEqual([
            '/pwa-64x64.png?v=2',
            '/apple-touch-icon-180x180.png?v=2',
            '/pwa-192x192.png?v=2',
            '/pwa-512x512.png?v=2',
            '/maskable-icon-512x512.png?v=2',
            '/favicon.ico?v=2',
            '/favicon.svg?v=2',
        ]);
        // #1040: vite-plugin-pwa cannot find a versioned `src` in publicDir; globPatterns precache.
        expect(options.includeManifestIcons).toBe(false);
    });

    test('favicon.ico declares the sizes it holds, in the manifest and in index.html', () => {
        const sizes = PWA_FAVICON_SIZES.map(size => `${size}x${size}`).join(' ');

        expect(
            manifest &&
                manifest.icons?.find(icon => icon.src === versionedIconUrl('/favicon.ico'))?.sizes,
        ).toBe(sizes);
        expect(indexHtml).toContain(
            `<link rel="icon" href="${versionedIconUrl('/favicon.ico')}" sizes="${sizes}" />`,
        );
    });

    test('precache patterns, the app shell fallback and its private allowlist', () => {
        expect(APP_SHELL).toBe('index.html');
        expect(workbox?.globPatterns).toEqual(['**/*.{js,css,html,svg,png,webp,ico}']);
        expect(workbox?.navigateFallback).toBe(APP_SHELL);
        expect(workbox?.navigateFallbackAllowlist).toBe(PRIVATE_SPA_NAVIGATION_ALLOWLIST);
    });
});

// #1040: the icons keep their file names, so only a new URL makes browsers and the Android WebAPK
// minter fetch a new icon set.
describe('every PWA icon URL carries the version suffix (#1040)', () => {
    const suffix = `?v=${PWA_ICON_VERSION}`;
    const iconLinks = [...indexHtml.matchAll(/<link\b[^>]*>/g)]
        .map(([tag]) => ({
            rel: /\brel="([^"]*)"/.exec(tag)?.[1],
            href: /\bhref="([^"]*)"/.exec(tag)?.[1],
        }))
        .filter(({ rel }) => rel === 'icon' || rel === 'apple-touch-icon');

    test('the version is 2, the icon set of #1037', () => {
        expect(PWA_ICON_VERSION).toBe('2');
        expect(versionedIconUrl('/pwa-192x192.png')).toBe('/pwa-192x192.png?v=2');
    });

    test('every manifest icon src ends with the version suffix', () => {
        expect(manifestIconSources).toHaveLength(7);
        for (const src of manifestIconSources) {
            expect(src).toMatch(/^\/[^?]+\?v=\d+$/);
            expect(src.endsWith(suffix)).toBe(true);
        }
    });

    test('every icon and apple-touch-icon link in index.html ends with the version suffix', () => {
        expect(iconLinks.map(({ rel }) => rel)).toEqual(['icon', 'icon', 'apple-touch-icon']);
        for (const { href } of iconLinks) {
            expect(href?.endsWith(suffix)).toBe(true);
        }
    });

    test('index.html links the same icon files as the manifest', () => {
        for (const { href } of iconLinks) {
            expect(manifestIconSources).toContain(href);
        }
    });

    test('the versioned icon files stay precached by the Workbox glob patterns', () => {
        expect(workbox?.globPatterns).toEqual(['**/*.{js,css,html,svg,png,webp,ico}']);
    });

    test('a versioned icon request is answered from the precache: `v` is an ignored parameter', () => {
        const ignored = workbox?.ignoreURLParametersMatching ?? [];
        expect(ignored.map(String)).toEqual(expect.arrayContaining(['/^utm_/', '/^fbclid$/']));
        expect(ignored.some(pattern => pattern.test('v'))).toBe(true);
    });
});

describe('buildPwaOptions: the common options', () => {
    test('the user applies an update: prompt, no injected registration, no skipWaiting', () => {
        expect(options.registerType).toBe('prompt');
        expect(options.injectRegister).toBe(false);
        expect(workbox?.skipWaiting).toBe(false);
        expect(workbox?.clientsClaim).toBe(true);
        expect(workbox?.cleanupOutdatedCaches).toBe(true);
    });

    test('the Workbox runtime is inlined and there is no runtime caching', () => {
        expect(workbox?.inlineWorkboxRuntime).toBe(true);
        expect(workbox?.runtimeCaching).toBeUndefined();
        expect(workbox?.sourcemap).toBe(false);
    });

    test('no prerender step and no precache manifest transform (04-5a)', () => {
        expect(options.integration).toBeUndefined();
        expect(workbox?.manifestTransforms).toBeUndefined();
    });

    test('the dev worker stays disabled', () => {
        expect(options.devOptions?.enabled).toBe(false);
    });
});
