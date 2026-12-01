// The VitePWA options of the app (spec 04 §2.11, 04-2d): one pure function, so the table of §2.11 is
// checked by `pwa.config.test.ts` without a build. Checked against `vite-plugin-pwa@1.3.0`
// (`swDest = outDir/filename`, `globDirectory = outDir`, the registration path and the
// `<link rel="manifest">` are `buildBase` + `filename`/`manifestFilename`) and `workbox-build@7`.
import { BRAND_COLORS } from '@chipin/tokens/theme';
import type { VitePWAOptions } from 'vite-plugin-pwa';

import { PRIVATE_SPA_NAVIGATION_ALLOWLIST } from './scripts/private-spa-navigation.ts';

/** The SW navigation fallback: the noindex SPA shell. */
export const APP_SHELL = 'index.html';

/**
 * The version suffix of every icon URL in the manifest and in `index.html` (#1040). The icons keep
 * their file names, so a new icon set only reaches browsers and installed PWAs (Android re-mints
 * the WebAPK on its next manifest check) when the URL changes: bump it with every new icon set,
 * here and in the `?v=` of the icon links in `index.html` (`pwa.config.test.ts` checks both).
 */
export const PWA_ICON_VERSION = '2';

/** `/pwa-192x192.png` -> `/pwa-192x192.png?v=2`. */
export const versionedIconUrl = (path: string) => `${path}?v=${PWA_ICON_VERSION}`;

interface PwaOptionsInput {
    /** `ChipIn DEV` on the dev environment, `ChipIn` elsewhere. */
    appName: string;
}

export const buildPwaOptions = ({ appName }: PwaOptionsInput): Partial<VitePWAOptions> => ({
    // `src/app/pwa/ServiceWorkerManager.tsx` registers the worker (`useRegisterSW`) and asks the
    // user before an update: nothing is injected into the HTML.
    registerType: 'prompt',
    injectRegister: false,
    // Where `sw.js` is written (also the Workbox `globDirectory`).
    outDir: 'dist',
    // The registration path and `<link rel="manifest">`: `/sw.js`, `/manifest.webmanifest`. The
    // worker is written to `dist/sw.js` and served at `/sw.js` from the filesystem.
    buildBase: '/',
    scope: '/',
    filename: 'sw.js',
    manifestFilename: 'manifest.webmanifest',

    manifest: {
        name: appName,
        short_name: appName,
        description: 'Chip in, win-win',
        // #1132 (owner 2026-12-02): no theme_color, so Chrome leaves the Android nav bar to the
        // system theme (it reuses theme_color for the bar and has no dark variant; see
        // docs/design-system/tokens.md). The own `undefined` overrides the vite-plugin-pwa default
        // `#42b883`; the plugin's "theme_color is missing" build warning is expected.
        theme_color: undefined,
        // `BRAND_COLORS` of @chipin/tokens (D23/D31): the splash, the light page, olive-3 (#1092).
        background_color: BRAND_COLORS.pwaBackgroundColor,
        display: 'standalone',
        // DEEP LINKING PARAMS
        start_url: '/',
        scope: '/',
        id: '/',

        icons: [
            {
                src: versionedIconUrl('/pwa-64x64.png'),
                sizes: '64x64',
                type: 'image/png',
            },
            {
                src: versionedIconUrl('/apple-touch-icon-180x180.png'),
                sizes: '180x180',
                type: 'image/png',
            },
            {
                src: versionedIconUrl('/pwa-192x192.png'),
                sizes: '192x192',
                type: 'image/png',
            },
            {
                src: versionedIconUrl('/pwa-512x512.png'),
                sizes: '512x512',
                type: 'image/png',
            },
            {
                src: versionedIconUrl('/maskable-icon-512x512.png'),
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable',
            },
            {
                src: versionedIconUrl('/favicon.ico'),
                sizes: '16x16 32x32 48x48',
                type: 'image/x-icon',
            },
            {
                src: versionedIconUrl('/favicon.svg'),
                sizes: 'any',
                type: 'image/svg+xml',
            },
        ],
    },
    // #1040: off, because vite-plugin-pwa@1.3.0 globs each icon `src` (minus the leading `/`) in
    // `publicDir`, and `pwa-64x64.png?v=2` matches no file (`?` is a glob wildcard): the option
    // would add nothing. The icon files are precached by `workbox.globPatterns` (png, ico, svg in
    // `dist`, where `public/` and favicon.svg land) under their plain URLs.
    includeManifestIcons: false,

    workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico}'],
        // The icon URLs carry `?v=<PWA_ICON_VERSION>` (#1040) while the precache holds the plain
        // file URLs: ignore `v` (next to the Workbox defaults) so a versioned icon request is still
        // answered from the precache offline.
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
        // Serve the noindex SPA shell for service-worker navigation fallback.
        navigateFallback: APP_SHELL,
        // Only explicitly listed SPA paths may use the offline shell; unknown URLs retain 404.
        navigateFallbackAllowlist: PRIVATE_SPA_NAVIGATION_ALLOWLIST,
        sourcemap: false,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // The user (or the forced-update rule) applies a waiting worker: `SKIP_WAITING` message.
        skipWaiting: false,
        // No `workbox-*.js` next to the worker: the runtime is inside `sw.js`.
        inlineWorkboxRuntime: true,
        // No `runtimeCaching`: there is no API cache in the SW (that is the TanStack persister).
    },

    devOptions: {
        enabled: false,
        navigateFallback: 'index.html',
        suppressWarnings: true,
        type: 'module',
    },
});
