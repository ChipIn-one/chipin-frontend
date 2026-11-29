import { resolve } from 'node:path';

import { type Asset, defineConfig, type Preset } from '@vite-pwa/assets-generator/config';

/** The brand marks the icons are drawn from: they live in @chipin/tokens (spec 05 §6, #1037). */
const TOKENS_ASSETS = resolve(import.meta.dirname, '../../packages/tokens/assets');

/** The full-bleed green tile with the mark at 58%: the PWA icons and the Android maskable icon. */
export const PWA_ICON_SOURCE = resolve(TOKENS_ASSETS, 'app-icon.svg');
/** The same tile with the mark at 62%: the iOS apple-touch-icon. */
export const PWA_APPLE_ICON_SOURCE = resolve(TOKENS_ASSETS, 'app-icon-apple.svg');
/** The small (16/32 px) master: favicon.ico. */
export const PWA_FAVICON_SOURCE = resolve(TOKENS_ASSETS, 'favicon.svg');

/**
 * Where the generated PNG/ICO icons go: the app `public/` (served at `/pwa-*.png` etc.). The
 * `pwa-assets-generator` CLI would write them next to the source image, i.e. into the tokens
 * package, so `npm run icons:generate` runs `scripts/generate-pwa-icons.mjs` with this folder.
 */
export const PWA_ICONS_OUT_DIR = resolve(import.meta.dirname, 'public');

/** No generator padding or background: the sources are already full-bleed tiles (#1037). */
const FULL_BLEED = {
    padding: 0,
    resizeOptions: { fit: 'contain', background: 'transparent' },
} satisfies Omit<Asset, 'sizes'>;
const NONE: Asset = { sizes: [] };

/**
 * One generator run per source, each with the minimal-2023 sizes it owns: the app tile gives
 * pwa-64/192/512 and maskable-512, the apple tile apple-touch-180, the favicon favicon.ico (48).
 */
export const PWA_ICON_SETS: { image: string; preset: Preset }[] = [
    {
        image: PWA_ICON_SOURCE,
        preset: {
            transparent: { ...FULL_BLEED, sizes: [64, 192, 512] },
            maskable: { ...FULL_BLEED, sizes: [512] },
            apple: NONE,
        },
    },
    {
        image: PWA_APPLE_ICON_SOURCE,
        preset: { transparent: NONE, maskable: NONE, apple: { ...FULL_BLEED, sizes: [180] } },
    },
    {
        image: PWA_FAVICON_SOURCE,
        preset: {
            transparent: { ...FULL_BLEED, sizes: [], favicons: [[48, 'favicon.ico']] },
            maskable: NONE,
            apple: NONE,
        },
    },
];

export default defineConfig({
    headLinkOptions: {
        preset: '2023',
    },
    preset: PWA_ICON_SETS[0]?.preset,
    images: [PWA_ICON_SOURCE],
});
