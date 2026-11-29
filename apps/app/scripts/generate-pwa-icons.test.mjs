// @vitest-environment node
// sharp and sharp-ico need Node's Buffer/Uint8Array (jsdom's realm fails their type checks).
// Spec 05 §6 (05-2b, #1037): the PWA icons are drawn from the @chipin/tokens brand assets and land
// in the app public/, not next to the source images (where the pwa-assets-generator CLI would
// write them). Each source owns its icons: the green tile (58%) the PWA and maskable icons, the
// apple tile (62%) the apple-touch-icon, the small-master favicon favicon.ico (16, 32 and 48 px).
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { generateAssets } from '@vite-pwa/assets-generator/api/generate-assets';
import { decode } from 'sharp-ico';
import { expect, test, vi } from 'vitest';

import {
    PWA_APPLE_ICON_SOURCE,
    PWA_FAVICON_SIZES,
    PWA_FAVICON_SOURCE,
    PWA_ICON_SETS,
    PWA_ICON_SOURCE,
    PWA_ICONS_OUT_DIR,
} from '../pwa-assets.config.ts';

import { generatePwaIcons, renderFaviconIco } from './generate-pwa-icons.mjs';

vi.mock('@vite-pwa/assets-generator/api/generate-assets', () => ({ generateAssets: vi.fn() }));
// The run writes favicon.ico; keep the committed file untouched (sharp output differs by platform).
vi.mock('node:fs/promises', async importOriginal => ({
    ...(await importOriginal()),
    writeFile: vi.fn(),
}));

const APP_DIR = path.resolve(import.meta.dirname, '..');
const TOKENS_ASSETS = path.resolve(APP_DIR, '../../packages/tokens/assets');

const names = icons =>
    Object.values(icons ?? {})
        .map(icon => icon.name)
        .filter(name => !name.endsWith('.svg'))
        .sort();

test('the icon sources are the app tiles and the favicon of packages/tokens/assets', () => {
    expect(PWA_ICON_SOURCE).toBe(path.join(TOKENS_ASSETS, 'app-icon.svg'));
    expect(PWA_APPLE_ICON_SOURCE).toBe(path.join(TOKENS_ASSETS, 'app-icon-apple.svg'));
    expect(PWA_FAVICON_SOURCE).toBe(path.join(TOKENS_ASSETS, 'favicon.svg'));
    expect(PWA_ICON_SETS.map(({ image }) => image)).toEqual([
        PWA_ICON_SOURCE,
        PWA_APPLE_ICON_SOURCE,
    ]);
});

test('every source is drawn full bleed: no generator padding', () => {
    for (const { preset } of PWA_ICON_SETS) {
        for (const type of ['transparent', 'maskable', 'apple']) {
            if (preset[type].sizes.length > 0 || preset[type].favicons) {
                expect(preset[type].padding, type).toBe(0);
            }
        }
    }
});

test('the icons are written to apps/app/public by default, each from its own source', async () => {
    expect(PWA_ICONS_OUT_DIR).toBe(path.join(APP_DIR, 'public'));

    await expect(generatePwaIcons()).resolves.toBe(PWA_ICONS_OUT_DIR);

    expect(generateAssets).toHaveBeenCalledTimes(2);
    const calls = vi.mocked(generateAssets).mock.calls;
    for (const [, override, folder] of calls) {
        expect(folder).toBe(PWA_ICONS_OUT_DIR);
        expect(override).toBe(true);
    }
    const byImage = Object.fromEntries(
        calls.map(([instruction]) => [
            instruction.image,
            [
                ...names(instruction.transparent),
                ...names(instruction.maskable),
                ...names(instruction.apple),
                ...names(instruction.favicon),
            ].sort(),
        ]),
    );
    expect(byImage).toEqual({
        [PWA_ICON_SOURCE]: [
            'maskable-icon-512x512.png',
            'pwa-192x192.png',
            'pwa-512x512.png',
            'pwa-64x64.png',
        ],
        [PWA_APPLE_ICON_SOURCE]: ['apple-touch-icon-180x180.png'],
    });
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(vi.mocked(writeFile).mock.calls[0]?.[0]).toBe(
        path.join(PWA_ICONS_OUT_DIR, 'favicon.ico'),
    );
});

test('favicon.ico holds the small-master favicon at 16, 32 and 48 px', async () => {
    expect(PWA_FAVICON_SIZES).toEqual([16, 32, 48]);

    const icons = decode(await renderFaviconIco());

    expect(icons.map(({ width, height }) => [width, height])).toEqual([
        [16, 16],
        [32, 32],
        [48, 48],
    ]);
});
